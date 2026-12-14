import asyncio
import logging
from pathlib import Path
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel

from app.core.security_guard import require_owner_auth
from app.integrations.telephony.asterisk import AsteriskTelephonyProvider
from app.integrations.telephony.asterisk_ari_listener import ari_event_manager
from app.integrations.telephony.rtp_bridge import _RECORDINGS_DIR, rtp_echo_server
from app.services.rag.call_memory_rag import call_memory_rag
from app.services.security.vault_crypto import decrypt_file_bytes
from app.services.speech.call_history_store import call_history_store

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/karigar-voice",
    tags=["KarigarKhata Voice"],
)


class KarigarLocalCallRequest(BaseModel):
    extension: str = "1002"
    mode: str = "ai_voice"
    contact_name: Optional[str] = None
    karigar_phone: Optional[str] = None
    context: Optional[str] = None
    language: str = "English"
    order_id: Optional[str] = None
    item: Optional[str] = None
    gold_weight_grams: Optional[float] = None
    due_date: Optional[str] = None
    wedding_date: Optional[str] = None
    current_stage: Optional[str] = None
    active_orders: Optional[List[Dict[str, Any]]] = None


class CallLogUpsertRequest(BaseModel):
    call_id: str
    contact_name: str
    extension: str = "1002"
    context: str = ""
    language: str = "English"
    started_at: str
    ended_at: Optional[str] = None
    duration_seconds: int = 0
    turns: List[Dict[str, Any]] = []
    turns_completed: int = 0
    lyzr_calls_made: int = 0
    summary: str = ""
    confirmed_deadline: str = ""
    audio_url: str = ""
    status: str = "Completed"


@router.post("/local-call")
async def trigger_karigar_local_call(payload: KarigarLocalCallRequest) -> dict:
    """
    Strictly sandboxed local-only AI voice call for KarigarKhata UI -> Asterisk ARI ('1001' or '1002').
    External numbers are rejected by AsteriskTelephonyProvider.originate_local_extension.
    """
    if payload.mode == "ai_voice":
        order_record = None
        if any(
            v is not None
            for v in (
                payload.order_id,
                payload.item,
                payload.gold_weight_grams,
                payload.due_date,
                payload.wedding_date,
                payload.current_stage,
                payload.active_orders,
            )
        ):
            order_record = {
                "order_id": payload.order_id,
                "item": payload.item,
                "gold_weight_grams": payload.gold_weight_grams,
                "due_date": payload.due_date,
                "wedding_date": payload.wedding_date,
                "current_stage": payload.current_stage,
                "active_orders": payload.active_orders,
            }
        rag_memory = call_memory_rag.get_precall_memory_brief(
            karigar_name=payload.contact_name,
            karigar_phone=payload.karigar_phone,
            order_id=payload.order_id,
            item=payload.item,
            weight_grams=payload.gold_weight_grams,
            top_k=5,
        )
        logger.info(
            "[CALL_RAG] karigar=%s order=%s indexed_total=%s retrieved=%s delay_count=%s latency_ms=%.2f",
            payload.contact_name or "-",
            payload.order_id or "-",
            rag_memory.get("total_indexed_calls", 0),
            rag_memory.get("matched_calls_count", 0),
            rag_memory.get("delay_count", 0),
            float(rag_memory.get("latency_ms", 0.0)),
        )
        rtp_echo_server.configure_session(
            mode=payload.mode,
            contact_name=payload.contact_name,
            context=payload.context,
            extension=payload.extension,
            language=payload.language,
            order_record=order_record,
            rag_memory=rag_memory,
        )
        if payload.mode == "ai_voice":
            asyncio.create_task(rtp_echo_server.prewarm_greeting())
    try:
        result = await AsteriskTelephonyProvider().originate_local_extension(
            payload.extension,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not result["initiated"] and result["status_code"] == 400:
        raise HTTPException(status_code=400, detail=result["detail"])
    return result


@router.get("/rtp-stats")
def get_karigar_voice_stats() -> dict:
    """Return live Asterisk ARI & RTP AI voice session stats for KarigarKhata UI."""
    return {
        "ari_ws_connected": ari_event_manager.connected,
        "active_bridges": len(ari_event_manager.active_bridges),
        "rtp": rtp_echo_server.stats(),
    }


@router.get("/call-logs")
def list_karigar_call_logs(contact_name: Optional[str] = None) -> dict:
    """Return persisted full-transcript call logs newest-first, optionally filtered by contact_name."""
    return {"calls": call_history_store.list_call_logs(contact_name=contact_name)}


@router.post("/call-logs")
def save_karigar_call_log(payload: CallLogUpsertRequest) -> dict:
    """Persist or update a call log (deduplicated by call_id)."""
    data = payload.model_dump()
    if not data.get("audio_url") and rtp_echo_server.call_id == payload.call_id:
        data["audio_url"] = rtp_echo_server.flush_recording(payload.call_id)
    saved = call_history_store.upsert_call_log(data)
    return {"call": saved}


@router.get("/call-logs/{call_id}/audio")
def get_karigar_call_audio(call_id: str) -> Response:
    """Stream the decrypted 8kHz mono WAV call audio for playback in Call History."""
    safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", call_id.strip())
    wav_path = (_RECORDINGS_DIR / f"{safe_id}.wav").resolve()
    if not safe_id or not str(wav_path).startswith(str(_RECORDINGS_DIR.resolve())):
        raise HTTPException(status_code=404, detail="Call audio recording not found")
    try:
        raw = decrypt_file_bytes(wav_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Call audio recording not found") from exc
    return Response(
        content=raw,
        media_type="audio/wav",
        headers={"Content-Disposition": f'inline; filename="{safe_id}.wav"', "Cache-Control": "no-store"},
    )


@router.get("/rag-memory")
def get_karigar_rag_memory(
    karigar_name: Optional[str] = None,
    karigar_phone: Optional[str] = None,
    order_id: Optional[str] = None,
    item: Optional[str] = None,
    weight_grams: Optional[float] = None,
    top_k: int = 5,
) -> dict:
    """Inspect hybrid RAG call memory, delay tracking, and unresolved gaps for a Karigar."""
    return call_memory_rag.get_precall_memory_brief(
        karigar_name=karigar_name,
        karigar_phone=karigar_phone,
        order_id=order_id,
        item=item,
        weight_grams=weight_grams,
        top_k=top_k,
    )


@router.post("/rag-reindex")
def reindex_karigar_rag_memory() -> dict:
    """Trigger safe idempotent backfill of call_logs.json into call_rag_index.json."""
    return call_memory_rag.backfill_from_call_logs(prune_missing=True)


class TranslateSpeakRequest(BaseModel):
    text: str
    source_language: str = "Telugu"
    target_language: Optional[str] = None
    speak_on_call: bool = True
    return_audio: bool = True


@router.post("/translate-speak")
async def translate_and_speak_on_call(payload: TranslateSpeakRequest) -> dict:
    """
    Immediately translate owner speech/text (e.g. Telugu) into the Karigar's call language
    (e.g. Bengali, Hindi, Tamil) and speak it into the live SIP/RTP call + return MP3 audio.
    """
    if not payload.text or not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text is required for translation.")
    return await rtp_echo_server.speak_translated_owner_message(
        source_text=payload.text.strip(),
        source_language=payload.source_language,
        target_language=payload.target_language,
        speak_on_call=payload.speak_on_call,
        return_audio=payload.return_audio,
    )
