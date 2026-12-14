from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel

from app.core.security_guard import require_owner_auth
from app.services.ops_agent.agent import karigar_ops_agent
from app.services.ops_agent.audit_store import ops_audit_store
from app.services.ops_agent.call_analyzer import get_active_llm_provider
from app.services.ops_agent.morning_briefing import generate_and_send_morning_briefing
from app.services.ops_agent.settlement_pdf import STATEMENTS_DIR, generate_settlement_pdf
from app.services.rag.call_memory_rag import _normalize_order_id, _parse_iso_ts, call_memory_rag
from app.services.security.vault_crypto import decrypt_file_bytes
from app.services.ops_agent.autonomous_loop import (
    analyze_and_notify,
    fetch_latest_karigar_transcript,
    get_autopilot_state,
    get_watch_configs,
    save_watch_config,
    trigger_deadline_followup,
)
from app.services.ops_agent.models import (
    SUPPORTED_EVENTS,
    SUPPORTED_TASKS,
    AutopilotAnalyzeNotifyRequest,
    AutopilotDeadlineFollowupRequest,
    AutopilotWatchConfigRequest,
    OpsEventRequest,
    OpsRunRequest,
    SchedulerJobsSyncRequest,
    SchedulerRunNowRequest,
    WhatsAppTestTemplateRequest,
    WorkRecordConsentRequest,
    WorkRecordUpsertRequest,
)
from app.services.ops_agent.scheduler import ops_daily_scheduler
from app.services.ops_agent.whatsapp_client import send_whatsapp_document, whatsapp_client
from app.services.otp.sms_gateway import mask_phone, normalize_indian_phone, sms_gateway_client

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/ops-agent",
    tags=["KarigarOps Multi-Task Agent"],
)


@router.get("/status")
def get_ops_agent_status() -> dict:
    """Return standalone KarigarOps Agent status, supported tasks/events, SMS readiness, and scheduler info."""
    sched = ops_daily_scheduler.status()
    return {
        "agent": "KarigarOps Multi-Task Agent",
        "voice_coupling": "none",
        "supported_tasks": SUPPORTED_TASKS,
        "supported_events": SUPPORTED_EVENTS,
        "whatsapp_configured": whatsapp_client.is_configured(),
        "whatsapp_api_version": whatsapp_client._api_version(),
        "sms_gateway_configured": sms_gateway_client.is_configured(),
        "llm_provider": get_active_llm_provider(),
        "scheduler_running": sched["running"],
        "tracked_jobs_count": sched["tracked_jobs_count"],
        "last_scheduler_run_at": sched["last_run_at"],
        "total_audit_entries": ops_audit_store.count(),
    }


@router.post("/run")
async def run_ops_task(payload: OpsRunRequest) -> dict:
    """Execute one of the 8 standalone Ops Agent tasks and record an audit entry."""
    try:
        result = await karigar_ops_agent.run_task(payload.task_type, payload.payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if payload.task_type == "work_record_guard" and result.get("status_code") == 403:
        raise HTTPException(status_code=403, detail=result.get("detail") or "Karigar consent required.")
    return result


@router.post("/event")
async def dispatch_ops_event(payload: OpsEventRequest) -> dict:
    """Route a domain event through the standalone Ops Agent event dispatcher."""
    try:
        return await karigar_ops_agent.dispatch_event(payload.event_type, payload.payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/audit")
def list_ops_audit() -> dict:
    """Return latest 50 Ops Agent audit entries (newest first)."""
    return {"entries": ops_audit_store.list_recent(limit=50)}


@router.get("/work-record/{karigar_id}")
async def get_work_record(karigar_id: str) -> dict:
    return await karigar_ops_agent.run_task(
        "work_record_guard",
        {"action": "get", "karigar_id": karigar_id},
    )


@router.put("/work-record/{karigar_id}")
async def upsert_work_record(karigar_id: str, payload: WorkRecordUpsertRequest) -> dict:
    return await karigar_ops_agent.run_task(
        "work_record_guard",
        {"action": "upsert", "karigar_id": karigar_id, **payload.model_dump()},
    )


@router.post("/work-record/{karigar_id}/consent")
async def grant_work_record_consent(karigar_id: str, payload: WorkRecordConsentRequest) -> dict:
    return await karigar_ops_agent.run_task(
        "work_record_guard",
        {"action": "grant_consent", "karigar_id": karigar_id, **payload.model_dump()},
    )


@router.get("/work-record/{karigar_id}/share")
async def share_work_record(karigar_id: str) -> dict:
    res = await karigar_ops_agent.run_task(
        "work_record_guard",
        {"action": "share", "karigar_id": karigar_id},
    )
    if not res.get("allowed"):
        raise HTTPException(
            status_code=403,
            detail=res.get("detail") or "Karigar consent is required before sharing work record.",
        )
    return res


@router.get("/scheduler/status")
def get_scheduler_status() -> dict:
    return ops_daily_scheduler.status()


@router.post("/scheduler/jobs")
def sync_scheduler_jobs(payload: SchedulerJobsSyncRequest) -> dict:
    return ops_daily_scheduler.sync_jobs([j.model_dump() for j in payload.jobs])


@router.post("/scheduler/run-now")
async def trigger_scheduler_run_now(payload: SchedulerRunNowRequest) -> dict:
    return await ops_daily_scheduler.run_now(
        send_real_sms=payload.send_real_sms,
        lead_days=payload.lead_days,
        reference_date=payload.reference_date,
    )


@router.post("/whatsapp/test-template")
async def send_whatsapp_test_template(payload: WhatsAppTestTemplateRequest) -> dict:
    """Send an official Meta WhatsApp Cloud API template message (1-click test / 24h window unlock)."""
    res = await whatsapp_client.send_template(
        payload.phone,
        template_name=payload.template_name,
        language_code=payload.language_code,
    )
    try:
        masked = mask_phone(normalize_indian_phone(payload.phone))
    except ValueError:
        masked = "invalid"

    audit = ops_audit_store.append(
        task_type="whatsapp_template_unlock",
        event_type=None,
        target_role="recipient",
        recipient_masked=masked,
        channel="whatsapp",
        status="sent" if res.get("ok") else "failed",
        summary=f"Meta template '{payload.template_name}' dispatched",
        wedding_risk=False,
        output_preview=res.get("error") or f"Template {payload.template_name} sent",
        message_id=res.get("message_id"),
    )
    return {**res, "audit": audit}


@router.post("/autopilot/analyze-and-notify")
async def autopilot_analyze_and_notify(payload: AutopilotAnalyzeNotifyRequest) -> dict:
    """Stage 1 / Stage 2: Analyze latest Karigar call transcript and send customer-safe WhatsApp/SMS update."""
    return await analyze_and_notify(payload.model_dump())


@router.post("/autopilot/deadline-followup")
async def autopilot_deadline_followup(payload: AutopilotDeadlineFollowupRequest) -> dict:
    """Stage 2: Trigger outbound follow-up call via Voice Call Agent HTTP API and watch for completion."""
    return await trigger_deadline_followup(payload.model_dump())


@router.get("/autopilot/latest-call")
def autopilot_latest_call(
    karigar_phone: Optional[str] = None,
    karigar_name: Optional[str] = None,
    order_id: Optional[str] = None,
) -> dict:
    """Read-only lookup of a Karigar's latest voice call from backend/data/call_logs.json."""
    return fetch_latest_karigar_transcript(
        karigar_name=karigar_name,
        karigar_phone=karigar_phone,
        order_id=order_id,
    )


@router.get("/autopilot/state/{order_id}")
def autopilot_get_state(order_id: str) -> dict:
    """Return current 2-stage Auto-Pilot status, analysis, and delivery receipts for an order."""
    return get_autopilot_state(order_id)


@router.post("/autopilot/watch-config")
def autopilot_save_watch_config(payload: AutopilotWatchConfigRequest) -> dict:
    """Save active order/recipient Auto-Send watch rule for background call-completion dispatch."""
    saved = save_watch_config(payload.model_dump())
    return {"watch_config": saved}


@router.get("/autopilot/watch-config")
def autopilot_list_watch_configs() -> dict:
    """List persisted Auto-Send watch configurations keyed by order_id."""
    return {"watch_configs": get_watch_configs()}


class MorningBriefingRequest(BaseModel):
    owner_phone: Optional[str] = None
    orders: Optional[List[Dict[str, Any]]] = None
    dry_run: bool = False


class SettlementStatementRequest(BaseModel):
    karigar_name: str
    karigar_phone: Optional[str] = None
    order_id: str = "MONTHLY"
    pieces_returned: int = 0
    gold_issued_g: float = 0.0
    gold_returned_g: float = 0.0
    wastage_pct: float = 0.0
    pure_gold_balance_g: float = 0.0
    labour_inr: float = 0.0
    otp_verified_at: Optional[str] = None
    otp_id: Optional[str] = None
    send_whatsapp: bool = True


@router.get("/order-progress")
def get_ai_order_progress() -> dict:
    """Return latest AI-extracted stage, completion %, promised deadline & RAG delay count per order_id."""
    with call_memory_rag._lock:
        index = call_memory_rag._load_index_unlocked()
        calls = list(index.get("calls", {}).values())

    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for card in calls:
        oid = _normalize_order_id(card.get("order_id"))
        if not oid:
            continue
        grouped.setdefault(oid, []).append(card)

    orders_out: Dict[str, Dict[str, Any]] = {}
    for oid, group in grouped.items():
        chrono = sorted(group, key=lambda c: _parse_iso_ts(c.get("timestamp")))
        delay_count = 0
        prev_dl: Optional[str] = None
        for c in chrono:
            curr_dl = c.get("promised_deadline")
            pushed = bool(prev_dl and curr_dl and str(curr_dl).lower() != str(prev_dl).lower())
            if c.get("delay_mentioned") or pushed:
                delay_count += 1
            if curr_dl:
                prev_dl = str(curr_dl)

        newest = chrono[-1]
        ap_entry = get_autopilot_state(oid)
        ap_analysis = ap_entry.get("latest_analysis") if isinstance(ap_entry.get("latest_analysis"), dict) else {}

        work_stage = newest.get("work_stage") or ap_analysis.get("work_stage")
        completion_pct = newest.get("completion_pct") if newest.get("completion_pct") is not None else ap_analysis.get("completion_pct")
        promised_deadline = newest.get("promised_deadline") or ap_analysis.get("promised_ready_date")

        orders_out[oid] = {
            "order_id": oid,
            "karigar_name": newest.get("karigar_name") or "",
            "work_stage": work_stage,
            "completion_pct": completion_pct,
            "promised_deadline": promised_deadline,
            "delay_count": delay_count,
            "last_call_timestamp": newest.get("timestamp"),
            "ai_verified": True,
        }

    return {"orders": orders_out}


@router.post("/morning-briefing/send")
async def send_owner_morning_briefing(payload: MorningBriefingRequest) -> dict:
    """Generate and optionally send the 9:00 AM IST Owner Briefing on WhatsApp."""
    return await generate_and_send_morning_briefing(
        owner_phone=payload.owner_phone,
        orders=payload.orders,
        dry_run=payload.dry_run,
    )


@router.post("/settlement/statement")
async def create_and_send_settlement_statement(payload: SettlementStatementRequest) -> dict:
    """Generate a verified PDF Gold Settlement Statement and optionally dispatch it via WhatsApp."""
    pdf_info = generate_settlement_pdf(payload.model_dump())
    whatsapp_sent = False
    whatsapp_message_id: Optional[str] = None
    whatsapp_error: Optional[str] = None
    media_id: Optional[str] = None
    delivery_mode: str = "pdf_only"

    if payload.send_whatsapp and payload.karigar_phone and payload.karigar_phone.strip():
        safe_oid = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.order_id.strip()).strip("_") or "Monthly"
        attachment_name = f"KarigarKhata_Settlement_{safe_oid}.pdf"
        msg = (
            f"✅ *KarigarKhata — Verified Gold Settlement Statement*\n"
            f"Karigar: *{payload.karigar_name}* ({payload.order_id})\n"
            f"• Pieces Returned: {payload.pieces_returned}\n"
            f"• Gold Issued / Returned: {payload.gold_issued_g:.2f}g / {payload.gold_returned_g:.2f}g\n"
            f"• Pure Gold Balance: {payload.pure_gold_balance_g:.2f}g (Wastage {payload.wastage_pct:.1f}%)\n"
            f"• Net Labour Payable: *₹{payload.labour_inr:,.0f}*\n"
            f"• OTP Verified Ref: `{payload.otp_id or 'VERIFIED'}`"
        )
        res = await send_whatsapp_document(
            to_phone=payload.karigar_phone.strip(),
            pdf_path=pdf_info["pdf_path"],
            filename=attachment_name,
            caption=msg,
        )
        whatsapp_sent = bool(res.get("ok"))
        whatsapp_message_id = res.get("message_id")
        whatsapp_error = res.get("error")
        media_id = res.get("media_id")
        delivery_mode = str(res.get("delivery_mode") or "text_fallback")
        masked = f"***{payload.karigar_phone.strip()[-4:]}"
        ops_audit_store.append(
            task_type="settlement_pdf_statement",
            event_type="month_end",
            target_role="karigar",
            recipient_masked=masked,
            channel="whatsapp",
            status="sent" if whatsapp_sent else "failed",
            summary=f"Settlement PDF {attachment_name} ({delivery_mode}) for {payload.karigar_name}",
            wedding_risk=False,
            output_preview=whatsapp_error or msg[:200],
            message_id=whatsapp_message_id,
        )

    return {
        "ok": True,
        **pdf_info,
        "delivery_mode": delivery_mode,
        "media_id": media_id,
        "whatsapp_sent": whatsapp_sent,
        "whatsapp_message_id": whatsapp_message_id,
        "whatsapp_error": whatsapp_error,
    }


@router.get("/whatsapp/webhook")
def whatsapp_webhook_verify(
    mode: str = Query("", alias="hub.mode"),
    token: str = Query("", alias="hub.verify_token"),
    challenge: str = Query("", alias="hub.challenge"),
) -> Response:
    """Meta subscription handshake. Set WHATSAPP_VERIFY_TOKEN in the environment."""
    expected = (os.getenv("WHATSAPP_VERIFY_TOKEN") or "").strip()
    if mode == "subscribe" and expected and hmac.compare_digest(token, expected):
        return Response(content=challenge, media_type="text/plain")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


@router.post("/whatsapp/webhook")
async def whatsapp_webhook_events(request: Request) -> dict:
    """Receive Meta delivery receipts (sent/delivered/read/failed) and record them in the audit log."""
    secret = (os.getenv("WHATSAPP_APP_SECRET") or "").strip()
    if not secret:
        raise HTTPException(status_code=503, detail="WHATSAPP_APP_SECRET is not configured")
    raw = await request.body()
    expected_sig = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, request.headers.get("x-hub-signature-256", "")):
        raise HTTPException(status_code=403, detail="Invalid webhook signature")

    try:
        body = await request.json()
    except Exception:
        return {"ok": True, "updated": 0}  # ack so Meta does not retry a malformed body forever

    updated = 0
    for entry in (body.get("entry") or []) if isinstance(body, dict) else []:
        for change in entry.get("changes") or []:
            for st in (change.get("value") or {}).get("statuses") or []:
                err = (st.get("errors") or [{}])[0]
                err_text = f"{err.get('code')}: {err.get('title') or err.get('message') or ''}" if err.get("code") else None
                if st.get("status") == "failed":
                    logger.warning("WhatsApp delivery failed wamid=%s error=%s", st.get("id"), err_text)
                ts = st.get("timestamp")
                iso = None
                if ts and str(ts).isdigit():
                    from datetime import datetime, timezone

                    iso = datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
                if ops_audit_store.update_delivery(
                    str(st.get("id") or ""), str(st.get("status") or ""), timestamp=iso, error=err_text
                ):
                    updated += 1
    return {"ok": True, "updated": updated}


@router.get("/settlement/statement/{filename}")
def download_settlement_statement(filename: str) -> Response:
    """Serve a decrypted verified Gold Settlement Statement PDF."""
    safe = re.sub(r"[^A-Za-z0-9._-]", "", filename.strip())
    pdf_path = (STATEMENTS_DIR / safe).resolve()
    if not safe or not safe.endswith(".pdf") or not str(pdf_path).startswith(str(STATEMENTS_DIR.resolve())):
        raise HTTPException(status_code=404, detail="Settlement PDF statement not found")
    try:
        raw = decrypt_file_bytes(pdf_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Settlement PDF statement not found") from exc
    return Response(
        content=raw,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{safe}"', "Cache-Control": "no-store"},
    )
