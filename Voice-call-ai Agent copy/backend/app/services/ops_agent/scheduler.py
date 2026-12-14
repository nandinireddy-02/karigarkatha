from __future__ import annotations

import asyncio
import logging
import os
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.services.ops_agent.agent import karigar_ops_agent
from app.services.ops_agent.audit_store import scheduler_jobs_store
from app.services.ops_agent.autonomous_loop import (
    analyze_and_notify,
    get_autopilot_state,
    trigger_deadline_followup,
)

logger = logging.getLogger(__name__)


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return datetime.strptime(str(val).strip()[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


class OpsDailyScheduler:
    """Lightweight asyncio daily deadline check loop for the standalone Ops Agent."""

    def __init__(self) -> None:
        self._task: Optional[asyncio.Task] = None
        self._running = False
        self._last_briefing_date: Optional[str] = None

    def status(self) -> Dict[str, Any]:
        state = scheduler_jobs_store.read_state()
        return {
            "running": self._running,
            "lead_days": state.get("lead_days", 3),
            "tracked_jobs_count": len(state.get("jobs", [])),
            "last_run_at": state.get("last_run_at"),
            "last_run_summary": state.get("last_run_summary"),
            "jobs": state.get("jobs", []),
        }

    def sync_jobs(self, jobs: List[Dict[str, Any]], lead_days: Optional[int] = None) -> Dict[str, Any]:
        state = scheduler_jobs_store.save_jobs(jobs, lead_days=lead_days)
        return {
            "tracked_jobs_count": len(state.get("jobs", [])),
            "lead_days": state.get("lead_days", 3),
            "jobs": state.get("jobs", []),
        }

    async def run_now(
        self,
        *,
        send_real_sms: bool = False,
        lead_days: Optional[int] = None,
        reference_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        state = scheduler_jobs_store.read_state()
        effective_lead = lead_days if lead_days is not None else int(state.get("lead_days", 3))
        today_d = _parse_date(reference_date) or date.today()
        jobs: List[Dict[str, Any]] = state.get("jobs", [])

        due_soon_alerts: List[Dict[str, Any]] = []
        wedding_risk_alerts: List[Dict[str, Any]] = []
        dispatched: List[Dict[str, Any]] = []
        autopilot_actions: List[Dict[str, Any]] = []

        for job in jobs:
            if str(job.get("status", "inProgress")) == "returned":
                continue
            due_d = _parse_date(job.get("due_date"))
            if not due_d:
                continue
            days_until_due = (due_d - today_d).days
            wedding_d = _parse_date(job.get("wedding_date"))
            wedding_risk = bool(wedding_d and (wedding_d - due_d).days <= 2)

            if wedding_risk:
                wedding_risk_alerts.append(
                    {
                        "order_no": job.get("order_no"),
                        "karigar_name": job.get("karigar_name"),
                        "due_date": due_d.isoformat(),
                        "wedding_date": wedding_d.isoformat() if wedding_d else None,
                    }
                )

            order_no = str(job.get("order_no") or "")
            ap_state = get_autopilot_state(order_no)
            ap_status = ap_state.get("stage_status", "idle")

            # Stage 1 (T-2 / T-1 before deadline): auto-run pre_deadline analysis & customer notify
            if 1 <= days_until_due <= 2 and ap_status == "idle":
                ap_res = await analyze_and_notify(
                    {
                        "order_id": order_no,
                        "item": job.get("item_name", "Jewellery piece"),
                        "weight_grams": job.get("gold_grams", 0.0),
                        "due_date": due_d.isoformat(),
                        "wedding_date": wedding_d.isoformat() if wedding_d else None,
                        "karigar_name": job.get("karigar_name", "Karigar"),
                        "karigar_phone": job.get("karigar_phone"),
                        "karigar_language": job.get("karigar_language", "English"),
                        "customer_name": job.get("customer_name") or "Valued Customer",
                        "customer_phone": job.get("customer_phone"),
                        "stage": "pre_deadline",
                        "channel": "whatsapp",
                        "auto_send": send_real_sms,
                    }
                )
                autopilot_actions.append({"order_no": order_no, "stage": "pre_deadline", "status": ap_res.get("stage_status")})

            # Stage 2 (On deadline): auto-trigger follow-up call if not already triggered
            if days_until_due == 0 and ap_status not in ("followup_call_in_progress", "final_customer_update_sent"):
                fu_res = await trigger_deadline_followup(
                    {
                        "order_id": order_no,
                        "item": job.get("item_name", "Jewellery piece"),
                        "weight_grams": job.get("gold_grams", 0.0),
                        "due_date": due_d.isoformat(),
                        "wedding_date": wedding_d.isoformat() if wedding_d else None,
                        "karigar_name": job.get("karigar_name", "Karigar"),
                        "karigar_phone": job.get("karigar_phone"),
                        "karigar_language": job.get("karigar_language", "English"),
                        "customer_name": job.get("customer_name") or "Valued Customer",
                        "customer_phone": job.get("customer_phone"),
                        "channel": "whatsapp",
                        "auto_send": send_real_sms,
                    }
                )
                autopilot_actions.append({"order_no": order_no, "stage": "on_deadline", "status": fu_res.get("stage_status")})

            if days_until_due <= effective_lead:
                due_soon_alerts.append(
                    {
                        "order_no": job.get("order_no"),
                        "karigar_name": job.get("karigar_name"),
                        "days_until_due": days_until_due,
                        "wedding_risk": wedding_risk,
                    }
                )
                res = await karigar_ops_agent.run_task(
                    "karigar_deadline_reminder",
                    {
                        "order_no": job.get("order_no"),
                        "karigar_name": job.get("karigar_name"),
                        "karigar_phone": job.get("karigar_phone"),
                        "karigar_language": job.get("karigar_language", "English"),
                        "item_name": job.get("item_name", "Jewellery piece"),
                        "gold_grams": job.get("gold_grams", 0.0),
                        "due_date": due_d.isoformat(),
                        "send_real_sms": send_real_sms,
                    },
                    event_type="daily_check",
                )
                dispatched.append(
                    {
                        "order_no": job.get("order_no"),
                        "delivery_status": res.get("delivery", {}).get("status"),
                        "sms_preview": res.get("sms_text"),
                    }
                )

        summary = {
            "reference_date": today_d.isoformat(),
            "lead_days": effective_lead,
            "send_real_sms": send_real_sms,
            "jobs_checked": len(jobs),
            "due_soon_count": len(due_soon_alerts),
            "wedding_risk_count": len(wedding_risk_alerts),
            "due_soon_alerts": due_soon_alerts,
            "wedding_risk_alerts": wedding_risk_alerts,
            "dispatched": dispatched,
            "autopilot_actions": autopilot_actions,
        }
        scheduler_jobs_store.record_run(summary, lead_days=effective_lead)
        return summary

    async def _send_daily_briefing(self, today_key: str) -> None:
        """Send the 9 AM briefing at most once per IST day, persisted so restarts never double-send."""
        owner_phone = (os.getenv("OWNER_WHATSAPP_PHONE") or "").strip()
        if not owner_phone:
            self._last_briefing_date = today_key
            logger.info("OWNER_WHATSAPP_PHONE not set; skipping scheduled morning briefing.")
            return
        if not scheduler_jobs_store.claim_briefing(today_key):
            self._last_briefing_date = today_key
            return
        from app.services.ops_agent.morning_briefing import generate_and_send_morning_briefing

        ok = False
        try:
            res = await generate_and_send_morning_briefing(owner_phone=owner_phone, dry_run=False)
            ok = bool(res.get("ok"))
        finally:
            scheduler_jobs_store.finish_briefing(today_key, ok)
        if ok:
            self._last_briefing_date = today_key
        # On failure the next 60s tick retries until the persisted attempt budget is spent.

    async def _loop(self) -> None:
        ist = timezone(timedelta(hours=5, minutes=30))
        while self._running:
            try:
                await asyncio.sleep(60)
                if not self._running:
                    break
                now_ist = datetime.now(ist)
                today_key = now_ist.date().isoformat()
                # Daily 09:00 AM IST Morning Briefing trigger (once per calendar day)
                if now_ist.hour == 9 and self._last_briefing_date != today_key:
                    await self._send_daily_briefing(today_key)
                if now_ist.minute == 0 and now_ist.hour % 6 == 0:
                    await self.run_now(send_real_sms=False)
            except asyncio.CancelledError:
                break
            except Exception:
                logger.exception("OpsDailyScheduler background iteration failed")

    async def start(self) -> None:
        if os.getenv("PYTEST_CURRENT_TEST") or self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._loop(), name="karigar-ops-daily-scheduler")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None


ops_daily_scheduler = OpsDailyScheduler()
