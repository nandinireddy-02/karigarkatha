from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, HTTPException

from app.services.ops_agent.agent import karigar_ops_agent
from app.services.ops_agent.audit_store import ops_audit_store
from app.services.ops_agent.call_analyzer import get_active_llm_provider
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
from app.services.ops_agent.whatsapp_client import whatsapp_client
from app.services.otp.sms_gateway import mask_phone, normalize_indian_phone, sms_gateway_client

router = APIRouter(prefix="/ops-agent", tags=["KarigarOps Multi-Task Agent"])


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
