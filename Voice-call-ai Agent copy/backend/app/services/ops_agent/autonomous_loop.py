from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

import httpx

from app.services.ops_agent.audit_store import AtomicJsonStore, ops_audit_store
from app.services.ops_agent.call_analyzer import analyze_karigar_call
from app.services.ops_agent.task_tools import _dispatch_channel

logger = logging.getLogger(__name__)

_BACKEND_DIR = Path(__file__).resolve().parents[3]
_DATA_DIR = _BACKEND_DIR / "data"
AUTOPILOT_STATE_FILE = _DATA_DIR / "ops_autopilot_state.json"
CALL_LOGS_FILE = _DATA_DIR / "call_logs.json"

_state_store = AtomicJsonStore()
_watcher_task: Optional[asyncio.Task] = None

_FINISHED_STATUSES = {"completed", "ended", "finished", "hangup"}
_ACTIVE_STATUSES = {"in_progress", "ringing", "dialing", "active"}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read_all_states() -> Dict[str, Any]:
    data = _state_store.read_json(AUTOPILOT_STATE_FILE, {})
    return data if isinstance(data, dict) else {}


def get_autopilot_state(order_id: str) -> Dict[str, Any]:
    states = _read_all_states()
    return states.get(
        order_id,
        {
            "order_id": order_id,
            "stage_status": "idle",
            "latest_stage": None,
            "latest_analysis": None,
            "owner_private_summary": None,
            "customer_whatsapp_message": None,
            "delivery": None,
            "last_dispatch_error": None,
            "call_id": None,
            "transcript_source": None,
            "auto_dispatched": False,
            "sent_at": None,
            "updated_at": None,
        },
    )


def _save_autopilot_state(order_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    states = _read_all_states()
    current = get_autopilot_state(order_id)
    updated = {**current, **patch, "order_id": order_id, "updated_at": _utc_now_iso()}
    states[order_id] = updated
    _state_store.write_json(AUTOPILOT_STATE_FILE, states)
    return updated


def _format_turns_to_transcript(turns: Any) -> str:
    if isinstance(turns, str):
        return turns.strip()
    if not isinstance(turns, list):
        return ""
    lines: List[str] = []
    for t in turns:
        if isinstance(t, str):
            if t.strip():
                lines.append(t.strip())
            continue
        if not isinstance(t, dict):
            continue
        role = str(t.get("role") or t.get("speaker") or "speaker").lower()
        text = str(t.get("text") or "").strip()
        if text:
            label = "Karigar" if role in ("caller", "karigar", "user") else "Coordinator"
            lines.append(f"{label}: {text}")
    return "\n".join(lines)


def _extract_transcript(call: Dict[str, Any]) -> str:
    raw_tr = call.get("transcript")
    if isinstance(raw_tr, str) and raw_tr.strip():
        return raw_tr.strip()
    if isinstance(raw_tr, list) and raw_tr:
        formatted = _format_turns_to_transcript(raw_tr)
        if formatted:
            return formatted
    turns = call.get("turns")
    formatted = _format_turns_to_transcript(turns)
    if formatted:
        return formatted
    return str(call.get("summary") or "").strip()


def _call_timestamp(call: Dict[str, Any]) -> str:
    return str(call.get("ended_at") or call.get("started_at") or call.get("timestamp") or "")


def _sorted_calls_desc(calls: List[Any]) -> List[Dict[str, Any]]:
    valid = [c for c in calls if isinstance(c, dict)]
    return sorted(valid, key=_call_timestamp, reverse=True)


def _extract_call_id(call: Dict[str, Any], transcript: str) -> str:
    cid = str(call.get("call_id") or call.get("id") or "").strip()
    if cid:
        return cid
    seed = f"{_call_timestamp(call)}|{call.get('contact_name') or call.get('karigar_name') or ''}|{transcript[:40]}"
    return f"call_{hashlib.sha1(seed.encode('utf-8')).hexdigest()[:12]}"


def _is_call_finished(call: Dict[str, Any], transcript: str) -> bool:
    status_lower = str(call.get("status") or "").strip().lower()
    if status_lower in _FINISHED_STATUSES:
        return True
    if bool(call.get("ended_at")):
        return True
    if transcript and status_lower not in _ACTIVE_STATUSES:
        return True
    return False


def _last10(phone: Optional[str]) -> str:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else ""


def _read_call_logs_raw() -> List[Dict[str, Any]]:
    if not CALL_LOGS_FILE.exists():
        return []
    try:
        from app.services.security.vault_crypto import load_secure_json

        raw = load_secure_json(CALL_LOGS_FILE, [])
        calls = raw if isinstance(raw, list) else (raw.get("calls", []) if isinstance(raw, dict) else [])
        return [c for c in calls if isinstance(c, dict)]
    except Exception:
        return []


def fetch_latest_karigar_transcript(
    karigar_name: Optional[str] = None,
    karigar_phone: Optional[str] = None,
    order_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Read-only lookup of the genuinely newest Karigar call transcript from `backend/data/call_logs.json`.
    Sorted by timestamp descending; matches by last-10 phone digits, karigar_name, or order_id.
    """
    empty = {
        "found": False,
        "call_id": None,
        "timestamp": None,
        "karigar_name": None,
        "karigar_phone": None,
        "status": None,
        "duration_sec": None,
        "transcript": None,
        "summary": None,
        "confirmed_deadline": "",
    }
    calls = _sorted_calls_desc(_read_call_logs_raw())
    if not calls:
        return empty

    target_digits = _last10(karigar_phone)
    target_name = (karigar_name or "").strip().lower()
    target_order = (order_id or "").strip().lower()

    matched: Optional[Dict[str, Any]] = None

    # 1. Match by last 10 digits of phone number (newest first)
    if target_digits:
        for call in calls:
            candidates = [
                str(call.get("karigar_phone") or ""),
                str(call.get("phone") or ""),
                str(call.get("extension") or ""),
                str(call.get("context") or ""),
            ]
            if any(_last10(c) == target_digits for c in candidates if c):
                matched = call
                break

    # 2. Match by case-insensitive karigar_name / contact_name (newest first)
    if not matched and target_name:
        for call in calls:
            c_name = str(call.get("contact_name") or call.get("karigar_name") or "").strip().lower()
            if c_name and (target_name == c_name or target_name in c_name or c_name in target_name):
                matched = call
                break

    # 3. Match by order_id in call order_id/context (only if neither phone nor name was provided)
    if not matched and target_order and not target_name and not target_digits:
        for call in calls:
            c_oid = str(call.get("order_id") or "").strip().lower()
            c_ctx = str(call.get("context") or "").strip().lower()
            if (c_oid and c_oid == target_order) or target_order in c_ctx:
                matched = call
                break

    if not matched:
        return empty

    transcript = _extract_transcript(matched)
    if not transcript:
        return empty

    cid = _extract_call_id(matched, transcript)
    return {
        "found": True,
        "call_id": cid,
        "timestamp": _call_timestamp(matched),
        "karigar_name": matched.get("contact_name") or matched.get("karigar_name"),
        "karigar_phone": matched.get("karigar_phone") or matched.get("phone") or karigar_phone,
        "status": matched.get("status") or "Completed",
        "duration_sec": matched.get("duration_seconds"),
        "transcript": transcript,
        "summary": matched.get("summary") or "",
        "confirmed_deadline": matched.get("confirmed_deadline") or "",
    }


async def analyze_and_notify(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Analyze a real Karigar call transcript (zero sample/dummy fallbacks) and optionally
    dispatch the customer-safe WhatsApp / SMS update.
    """
    order_id = str(payload.get("order_id") or payload.get("order_no") or "#A-100")
    stage: Literal["pre_deadline", "on_deadline"] = (
        "on_deadline" if payload.get("stage") == "on_deadline" else "pre_deadline"
    )
    channel = str(payload.get("channel") or "whatsapp").lower()
    auto_send = bool(payload.get("auto_send", True))
    customer_phone = payload.get("customer_phone")

    override_transcript = str(payload.get("call_transcript") or "").strip()
    if override_transcript:
        transcript = override_transcript
        call_id = payload.get("call_id_override") or "call-direct"
        transcript_source = payload.get("transcript_source_override") or "call_logs"
    else:
        resolved = fetch_latest_karigar_transcript(
            karigar_name=payload.get("karigar_name"),
            karigar_phone=payload.get("karigar_phone"),
            order_id=order_id,
        )
        if not resolved.get("found") or not resolved.get("transcript"):
            current_state = get_autopilot_state(order_id)
            return {
                "order_id": order_id,
                "stage": stage,
                "no_call_found": True,
                "stage_status": current_state.get("stage_status", "idle"),
                "transcript_source": None,
                "call_id": None,
                "analysis": None,
                "owner_private_summary": "",
                "customer_message": "",
                "delivery": None,
                "state": current_state,
                "audit": None,
            }
        transcript = str(resolved["transcript"])
        logged_deadline = str(resolved.get("confirmed_deadline") or "")
        call_id = resolved.get("call_id")
        transcript_source = "call_logs"

    order_context = {
        "confirmed_deadline": locals().get("logged_deadline", ""),
        "order_id": order_id,
        "item": payload.get("item") or payload.get("item_name") or "Jewellery piece",
        "weight_grams": payload.get("weight_grams") or payload.get("gold_grams") or 0.0,
        "due_date": payload.get("due_date") or "",
        "wedding_date": payload.get("wedding_date") or None,
        "karigar_name": payload.get("karigar_name") or "Karigar",
        "customer_name": payload.get("customer_name") or "Valued Customer",
        "shop_name": payload.get("shop_name") or "KarigarKhata Jewellers",
    }

    analysis = await analyze_karigar_call(transcript, order_context, stage=stage)
    customer_msg = analysis["customer_whatsapp_message"]

    if not auto_send:
        current_state = get_autopilot_state(order_id)
        return {
            "order_id": order_id,
            "stage": stage,
            "no_call_found": False,
            "stage_status": current_state.get("stage_status", "idle"),
            "transcript_source": transcript_source,
            "call_id": call_id,
            "analysis": analysis,
            "owner_private_summary": analysis["owner_private_summary"],
            "customer_message": customer_msg,
            "delivery": None,
            "state": {
                **current_state,
                "latest_analysis": analysis,
                "owner_private_summary": analysis["owner_private_summary"],
                "customer_whatsapp_message": customer_msg,
                "call_id": call_id,
                "transcript_source": transcript_source,
            },
            "audit": None,
        }

    delivery = await _dispatch_channel(
        customer_phone,
        customer_msg,
        channel=channel,
        send_live=True,
    )

    if delivery.get("sent"):
        stage_status = "final_customer_update_sent" if stage == "on_deadline" else "pre_deadline_sent"
    else:
        # Never claim "sent" when the gateway rejected / skipped the message.
        stage_status = "dispatch_failed"
    auto_dispatched = bool(payload.get("auto_dispatched", False))
    sent_at = _utc_now_iso() if delivery.get("sent") else None
    last_dispatch_error = None if delivery.get("sent") else (delivery.get("error") or "Delivery failed")

    state = _save_autopilot_state(
        order_id,
        {
            "stage_status": stage_status,
            "latest_stage": stage,
            "latest_analysis": analysis,
            "owner_private_summary": analysis["owner_private_summary"],
            "customer_whatsapp_message": customer_msg,
            "delivery": delivery,
            "last_dispatch_error": last_dispatch_error,
            "call_id": call_id,
            "transcript_source": transcript_source,
            "auto_dispatched": auto_dispatched,
            "sent_at": sent_at,
        },
    )

    audit = ops_audit_store.append(
        task_type=f"autopilot_{stage}",
        event_type="autopilot",
        target_role="customer",
        recipient_masked=delivery.get("masked_phone", "preview"),
        channel=delivery.get("delivery_mode") if delivery.get("sent") else f"{channel}_preview",
        status=delivery.get("status", "preview"),
        summary=f"Auto-Pilot ({stage}) for {order_id}: {analysis['work_stage']} ({analysis['completion_pct']}%)",
        wedding_risk=bool(analysis.get("wedding_date_risk")),
        output_preview=customer_msg,
        message_id=delivery.get("message_id"),
    )

    return {
        "order_id": order_id,
        "stage": stage,
        "no_call_found": False,
        "stage_status": stage_status,
        "transcript_source": transcript_source,
        "call_id": call_id,
        "analysis": analysis,
        "owner_private_summary": analysis["owner_private_summary"],
        "customer_message": customer_msg,
        "delivery": delivery,
        "state": state,
        "audit": audit,
    }


async def _watch_call_and_notify(payload: Dict[str, Any], initial_call_count: int) -> None:
    """Fallback per-call watcher when Stage 2 follow-up call is initiated."""
    try:
        for _ in range(60):
            await asyncio.sleep(3)
            calls = _read_call_logs_raw()
            if len(calls) > initial_call_count:
                await analyze_and_notify({**payload, "stage": "on_deadline", "auto_dispatched": True})
                return
    except asyncio.CancelledError:
        return


async def trigger_deadline_followup(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Stage 2 Trigger: Initiates an outbound follow-up call to the Karigar via the existing
    Voice Call Agent HTTP endpoint (`POST /api/karigar-voice/local-call`), then lets the
    call-completion watcher analyze the resulting transcript & notify the Customer.
    """
    order_id = str(payload.get("order_id") or payload.get("order_no") or "#A-100")
    karigar_name = str(payload.get("karigar_name") or "Karigar")
    karigar_lang = str(payload.get("karigar_language") or "English")
    extension = str(payload.get("extension") or "1002")
    item = str(payload.get("item") or "Jewellery piece")
    weight_grams = float(payload.get("weight_grams") or 0.0)
    due_date = str(payload.get("due_date") or "")

    voice_payload = {
        "extension": extension,
        "mode": "ai_voice",
        "contact_name": karigar_name,
        "language": karigar_lang,
        "order_id": order_id,
        "item": item,
        "gold_weight_grams": weight_grams,
        "due_date": due_date,
        "wedding_date": payload.get("wedding_date") or None,
        "context": (
            f"Deadline follow-up for Order {order_id} ({item}, {weight_grams:.2f}g, due {due_date}). "
            f"Ask for exact work stage and ready date/time."
        ),
    }

    call_initiated = False
    call_response: Dict[str, Any] = {}
    call_error: Optional[str] = None

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post("http://127.0.0.1:8000/api/karigar-voice/local-call", json=voice_payload)
            if 200 <= resp.status_code < 300:
                call_response = resp.json()
                call_initiated = bool(call_response.get("initiated", True))
            else:
                call_error = f"Voice Agent HTTP {resp.status_code}"
    except Exception as exc:
        call_error = f"Voice Agent unreachable: {type(exc).__name__}"

    state = _save_autopilot_state(
        order_id,
        {
            "stage_status": "followup_call_in_progress",
            "latest_stage": "on_deadline",
            "call_id": call_response.get("call_id") or call_response.get("channel_id"),
        },
    )

    audit = ops_audit_store.append(
        task_type="autopilot_deadline_followup_call",
        event_type="autopilot",
        target_role="karigar",
        recipient_masked=karigar_name,
        channel="voice_http_trigger",
        status="call_initiated" if call_initiated else "call_failed",
        summary=f"Stage 2 follow-up call triggered for {karigar_name} ({order_id})",
        wedding_risk=False,
        output_preview=call_error or f"Outbound AI call triggered on extension {extension}",
    )

    if call_initiated and not os.getenv("PYTEST_CURRENT_TEST"):
        initial_count = len(_read_call_logs_raw())
        asyncio.create_task(_watch_call_and_notify(payload, initial_count), name=f"autopilot-watch-{order_id}")

    return {
        "order_id": order_id,
        "stage": "on_deadline",
        "stage_status": "followup_call_in_progress",
        "call_initiated": call_initiated,
        "call_response": call_response,
        "call_error": call_error,
        "state": state,
        "audit": audit,
    }


def save_watch_config(config: Dict[str, Any]) -> Dict[str, Any]:
    """Persist an order's active Auto-Send watch configuration in ops_autopilot_state.json."""
    order_id = str(config.get("order_id") or "#A-100").strip()
    states = _read_all_states()
    watch_configs = states.get("watch_configs")
    if not isinstance(watch_configs, dict):
        watch_configs = {}
    entry = {
        "order_id": order_id,
        "item": str(config.get("item") or "Jewellery piece"),
        "weight_grams": float(config.get("weight_grams") or 0.0),
        "due_date": str(config.get("due_date") or ""),
        "wedding_date": config.get("wedding_date") or None,
        "karigar_name": str(config.get("karigar_name") or "Karigar"),
        "karigar_phone": config.get("karigar_phone") or None,
        "customer_name": str(config.get("customer_name") or "Valued Customer"),
        "customer_phone": config.get("customer_phone") or None,
        "channel": str(config.get("channel") or "whatsapp").lower(),
        "auto_send": bool(config.get("auto_send", True)),
        "stage": "on_deadline" if config.get("stage") == "on_deadline" else "pre_deadline",
        "updated_at": _utc_now_iso(),
    }
    watch_configs[order_id] = entry
    states["watch_configs"] = watch_configs
    _state_store.write_json(AUTOPILOT_STATE_FILE, states)
    return entry


def get_watch_configs() -> Dict[str, Dict[str, Any]]:
    states = _read_all_states()
    watch_configs = states.get("watch_configs")
    return watch_configs if isinstance(watch_configs, dict) else {}


def seed_processed_call_ids_if_needed() -> int:
    """Seed processed_call_ids with existing historical calls once so boot never spams old calls."""
    states = _read_all_states()
    if "processed_call_ids" in states and isinstance(states.get("processed_call_ids"), list):
        return len(states["processed_call_ids"])

    seeded: List[str] = []
    for call in _read_call_logs_raw():
        transcript = _extract_transcript(call)
        cid = _extract_call_id(call, transcript)
        if cid and cid not in seeded:
            seeded.append(cid)

    states["processed_call_ids"] = seeded[-500:]
    _state_store.write_json(AUTOPILOT_STATE_FILE, states)
    return len(states["processed_call_ids"])


def _match_watch_config_for_call(
    call: Dict[str, Any],
    watch_configs: Dict[str, Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    active = [
        cfg
        for cfg in watch_configs.values()
        if isinstance(cfg, dict) and cfg.get("auto_send") is True and cfg.get("customer_phone")
    ]
    if not active:
        return None

    # Sort active watch configs by updated_at descending so newest active order wins ties
    active.sort(key=lambda c: str(c.get("updated_at") or ""), reverse=True)

    call_oid = str(call.get("order_id") or "").strip().lower()
    call_ctx = str(call.get("context") or "").strip().lower()
    call_name = str(call.get("contact_name") or call.get("karigar_name") or "").strip().lower()
    call_ext = str(call.get("extension") or call.get("sip_extension") or "").strip()
    call_phone_candidates = [
        str(call.get("karigar_phone") or ""),
        str(call.get("phone") or ""),
        call_ext,
        call_ctx,
    ]

    # 1. Order ID exact match (case-insensitive)
    for cfg in active:
        oid = str(cfg.get("order_id") or "").strip().lower()
        if oid and ((call_oid and call_oid == oid) or (oid in call_ctx)):
            return cfg

    # 2. Last-10 phone digits match
    for cfg in active:
        cfg_digits = _last10(cfg.get("karigar_phone"))
        if cfg_digits and any(_last10(c) == cfg_digits for c in call_phone_candidates if c):
            return cfg

    # 3. Case-insensitive karigar_name match
    if call_name and call_name != "local caller":
        for cfg in active:
            cfg_name = str(cfg.get("karigar_name") or "").strip().lower()
            if cfg_name and (cfg_name == call_name or cfg_name in call_name or call_name in cfg_name):
                return cfg

    # 4. Single-active-watcher fallback (or local SIP 1002 generic caller)
    if len(active) == 1:
        return active[0]
    if call_ext == "1002" and call_name in ("", "local caller"):
        return active[0]

    return None


async def process_new_completed_calls() -> List[Dict[str, Any]]:
    """
    One tick of the read-only call_logs.json watcher.
    Detects newly completed calls not in processed_call_ids and auto-dispatches
    customer-safe WhatsApp/SMS updates for matching watch_configs with auto_send=True.
    """
    calls = _sorted_calls_desc(_read_call_logs_raw())
    if not calls:
        return []

    states = _read_all_states()
    processed: List[str] = list(states.get("processed_call_ids") or [])
    processed_set = set(processed)
    watch_configs = states.get("watch_configs") if isinstance(states.get("watch_configs"), dict) else {}

    dispatched_results: List[Dict[str, Any]] = []
    state_dirty = False

    # Process oldest-new-call first among unseen finished calls
    for call in reversed(calls):
        transcript = _extract_transcript(call)
        cid = _extract_call_id(call, transcript)
        if not cid or cid in processed_set:
            continue
        if not _is_call_finished(call, transcript):
            continue

        cfg = _match_watch_config_for_call(call, watch_configs)
        karigar_label = call.get("contact_name") or call.get("karigar_name") or "unknown"
        matched_oid = cfg.get("order_id") if cfg else "none"
        auto_flag = bool(cfg.get("auto_send")) if cfg else False

        if cfg and transcript:
            try:
                res = await analyze_and_notify(
                    {
                        **cfg,
                        "call_transcript": transcript,
                        "call_id_override": cid,
                        "transcript_source_override": "call_logs",
                        "auto_send": True,
                        "auto_dispatched": True,
                    }
                )
                dispatched_results.append(res)
                d_status = (res.get("delivery") or {}).get("status", "unknown")
                logger.info(
                    "[OPS_WATCHER] detected new call_id=%s karigar=%s matched_order=%s auto_send=%s dispatch_status=%s",
                    cid,
                    karigar_label,
                    matched_oid,
                    auto_flag,
                    d_status,
                )
            except Exception as exc:
                logger.warning(
                    "[OPS_WATCHER] detected new call_id=%s karigar=%s matched_order=%s auto_send=%s dispatch_status=error:%s",
                    cid,
                    karigar_label,
                    matched_oid,
                    auto_flag,
                    exc,
                )
        else:
            logger.info(
                "[OPS_WATCHER] detected new call_id=%s karigar=%s matched_order=%s auto_send=%s dispatch_status=skipped",
                cid,
                karigar_label,
                matched_oid,
                auto_flag,
            )

        processed.append(cid)
        processed_set.add(cid)
        state_dirty = True

    if state_dirty:
        latest_states = _read_all_states()
        latest_states["processed_call_ids"] = processed[-500:]
        _state_store.write_json(AUTOPILOT_STATE_FILE, latest_states)

    return dispatched_results


async def _call_completion_watcher_loop() -> None:
    while True:
        try:
            await process_new_completed_calls()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.debug("[OPS_WATCHER] tick error: %s", exc)
        await asyncio.sleep(2)


def start_call_completion_watcher() -> None:
    global _watcher_task
    seed_processed_call_ids_if_needed()
    if _watcher_task and not _watcher_task.done():
        return
    _watcher_task = asyncio.create_task(
        _call_completion_watcher_loop(),
        name="ops-agent-call-completion-watcher",
    )
    logger.info("[OPS_WATCHER] KarigarOps call-completion auto-dispatch watcher started (2s poll)")


def stop_call_completion_watcher() -> None:
    global _watcher_task
    if _watcher_task and not _watcher_task.done():
        _watcher_task.cancel()
    _watcher_task = None
