from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.services.ops_agent.audit_store import ops_audit_store
from app.services.ops_agent.task_tools import (
    run_customer_work_update,
    run_karigar_deadline_reminder,
    run_karigar_reply_parse,
    run_settlement_draft_notify,
    run_sync_deadline_notify_both,
    run_translate_digit_safe,
    run_wastage_check_notify,
    run_work_record_guard,
)


class KarigarOpsAgent:
    """
    Standalone Multi-Task Operations Agent ("KarigarOps Agent").
    Handles SMS/text/ledger/deadline/wastage/settlement/work-record/translation tasks
    with ZERO coupling to the Voice Call Agent.
    """

    async def run_task(
        self,
        task_type: str,
        payload: Dict[str, Any],
        *,
        event_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        if task_type == "karigar_deadline_reminder":
            result = await run_karigar_deadline_reminder(payload)
            delivery = result.get("delivery", {})
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="karigar",
                recipient_masked=delivery.get("masked_phone", "preview"),
                channel=delivery.get("delivery_mode") if delivery.get("sent") else f"{result.get('channel', 'sms')}_preview",
                status=delivery.get("status", "preview"),
                summary=f"Deadline reminder for {result.get('karigar_name')} ({result.get('order_no')}, {result.get('language')})",
                wedding_risk=False,
                output_preview=result.get("sms_text", ""),
                message_id=delivery.get("message_id"),
            )
            return {**result, "audit": audit}

        if task_type == "customer_work_update":
            result = await run_customer_work_update(payload)
            delivery = result.get("delivery", {})
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="customer",
                recipient_masked=delivery.get("masked_phone", "preview"),
                channel=delivery.get("delivery_mode") if delivery.get("sent") else f"{result.get('channel', 'sms')}_preview",
                status=delivery.get("status", "preview"),
                summary=f"Customer {result.get('update_type')} update for {result.get('customer_name')} ({result.get('order_no')})",
                wedding_risk=False,
                output_preview=result.get("sms_text", ""),
                message_id=delivery.get("message_id"),
            )
            return {**result, "audit": audit}

        if task_type == "sync_deadline_notify_both":
            result = await run_sync_deadline_notify_both(payload)
            k_res = result["karigar_notification"]
            c_res = result["customer_notification"]
            k_del = k_res.get("delivery", {})
            c_del = c_res.get("delivery", {})

            k_audit = ops_audit_store.append(
                task_type="sync_deadline_notify_both",
                event_type=event_type,
                target_role="karigar",
                recipient_masked=k_del.get("masked_phone", "preview"),
                channel=k_del.get("delivery_mode") if k_del.get("sent") else f"{k_res.get('channel', 'sms')}_preview",
                status=k_del.get("status", "preview"),
                summary=f"Dual-notify Karigar {k_res.get('karigar_name')} ({result.get('order_no')}, {k_res.get('language')})",
                wedding_risk=False,
                output_preview=k_res.get("sms_text", ""),
                message_id=k_del.get("message_id"),
            )
            c_audit = ops_audit_store.append(
                task_type="sync_deadline_notify_both",
                event_type=event_type,
                target_role="customer",
                recipient_masked=c_del.get("masked_phone", "preview"),
                channel=c_del.get("delivery_mode") if c_del.get("sent") else f"{c_res.get('channel', 'sms')}_preview",
                status=c_del.get("status", "preview"),
                summary=f"Dual-notify Customer {c_res.get('customer_name')} ({result.get('order_no')})",
                wedding_risk=False,
                output_preview=c_res.get("sms_text", ""),
                message_id=c_del.get("message_id"),
            )
            return {**result, "audits": [k_audit, c_audit]}

        if task_type == "karigar_reply_parse":
            result = run_karigar_reply_parse(payload)
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="owner",
                recipient_masked="owner-dashboard",
                channel="reply_parser",
                status="risk_flagged" if result.get("wedding_date_risk") else "parsed",
                summary=(
                    result.get("owner_warning")
                    or f"Reply parsed for {result.get('order_no')}: intent={result.get('intent')}, expected={result.get('expected_date')}"
                ),
                wedding_risk=bool(result.get("wedding_date_risk")),
                output_preview=f"Reply '{result.get('raw_reply')}' -> {result.get('expected_date')}",
            )
            return {**result, "audit": audit}

        if task_type == "wastage_check_notify":
            result = await run_wastage_check_notify(payload)
            delivery = result.get("delivery", {})
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="karigar+owner",
                recipient_masked=delivery.get("masked_phone", "preview"),
                channel=delivery.get("channel") or "sms",
                status=f"{result.get('verdict')}:{delivery.get('status', 'preview')}",
                summary=result.get("owner_explanation", ""),
                wedding_risk=False,
                output_preview=result.get("karigar_explanation", ""),
                message_id=delivery.get("message_id"),
            )
            return {**result, "audit": audit}

        if task_type == "settlement_draft_notify":
            result = await run_settlement_draft_notify(payload)
            delivery = result.get("delivery", {})
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="karigar+owner",
                recipient_masked=delivery.get("masked_phone", "preview"),
                channel=delivery.get("channel") or "sms",
                status=delivery.get("status", "draft_pending_approval"),
                summary=f"Settlement draft ({result.get('period')}) for {result.get('karigar_name')}: ₹{result.get('net_money_due')}",
                wedding_risk=False,
                output_preview=result.get("sms_text", ""),
                message_id=delivery.get("message_id"),
            )
            return {**result, "audit": audit}

        if task_type == "work_record_guard":
            result = run_work_record_guard(payload)
            action = str(payload.get("action") or "get")
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="karigar",
                recipient_masked=str(payload.get("karigar_id") or "karigar"),
                channel="consent_guard",
                status="allowed" if result.get("allowed") else "blocked_403",
                summary=f"Work record {action} for {payload.get('karigar_id')} (allowed={result.get('allowed')})",
                wedding_risk=False,
                output_preview=result.get("share_summary") or result.get("detail") or "",
            )
            return {**result, "audit": audit}

        if task_type == "translate_digit_safe":
            result = run_translate_digit_safe(payload)
            audit = ops_audit_store.append(
                task_type=task_type,
                event_type=event_type,
                target_role="translator",
                recipient_masked=f"{result.get('source_language')}->{result.get('target_language')}",
                channel="text_translator",
                status="translated",
                summary=f"Digit-safe translation {result.get('source_language')} -> {result.get('target_language')} ({len(result.get('preserved_tokens', []))} numeric tokens locked)",
                wedding_risk=False,
                output_preview=result.get("translated_text", ""),
            )
            return {**result, "audit": audit}

        raise ValueError(f"Unsupported ops task_type: {task_type}")

    async def dispatch_event(self, event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        results: List[Dict[str, Any]] = []

        if event_type == "gold_issued":
            results.append(await self.run_task("karigar_deadline_reminder", payload, event_type=event_type))
        elif event_type == "piece_returned":
            results.append(await self.run_task("wastage_check_notify", payload, event_type=event_type))
        elif event_type == "job_closed":
            results.append(
                await self.run_task(
                    "work_record_guard",
                    {**payload, "action": "upsert"},
                    event_type=event_type,
                )
            )
            if payload.get("customer_phone") or payload.get("customer_name"):
                results.append(
                    await self.run_task(
                        "customer_work_update",
                        {**payload, "update_type": "ready_for_pickup"},
                        event_type=event_type,
                    )
                )
        elif event_type == "order_status_changed":
            if payload.get("notify_both"):
                results.append(await self.run_task("sync_deadline_notify_both", payload, event_type=event_type))
            else:
                results.append(await self.run_task("customer_work_update", payload, event_type=event_type))
        elif event_type == "reply_received":
            parsed = await self.run_task("karigar_reply_parse", payload, event_type=event_type)
            results.append(parsed)
            if payload.get("notify_customer_on_new_date") and parsed.get("expected_date"):
                results.append(
                    await self.run_task(
                        "customer_work_update",
                        {
                            **payload,
                            "update_type": "deadline_update",
                            "expected_date": parsed["expected_date"],
                        },
                        event_type=event_type,
                    )
                )
        elif event_type == "daily_check":
            results.append(await self.run_task("sync_deadline_notify_both", payload, event_type=event_type))
        elif event_type == "month_end":
            results.append(await self.run_task("settlement_draft_notify", payload, event_type=event_type))
        else:
            raise ValueError(f"Unsupported event_type: {event_type}")

        return {
            "event_type": event_type,
            "tasks_executed": len(results),
            "results": results,
        }


karigar_ops_agent = KarigarOpsAgent()
