from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import logging
from typing import Any, Dict, List, Optional

from app.services.ops_agent.audit_store import ops_audit_store, scheduler_jobs_store
from app.services.ops_agent.whatsapp_client import whatsapp_client
from app.services.rag.call_memory_rag import _normalize_order_id, _parse_iso_ts, call_memory_rag

logger = logging.getLogger(__name__)

_IST = timezone(timedelta(hours=5, minutes=30))


def _parse_yyyy_mm_dd(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return datetime.strptime(str(val).strip()[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _collect_rag_delay_and_gap_alerts() -> tuple[List[Dict[str, Any]], List[str]]:
    """Inspect indexed calls in call_rag_index.json for Karigars/orders with delay_count >= 2."""
    with call_memory_rag._lock:
        index = call_memory_rag._load_index_unlocked()
        calls = list(index.get("calls", {}).values())

    grouped: Dict[tuple[str, str], List[Dict[str, Any]]] = {}
    for card in calls:
        k_name = str(card.get("karigar_name") or "").strip()
        if not k_name or k_name.lower() in {"local caller", "unknown"}:
            continue
        oid = _normalize_order_id(card.get("order_id")) or "GENERAL"
        grouped.setdefault((k_name, oid), []).append(card)

    delay_alerts: List[Dict[str, Any]] = []
    unresolved_pool: List[str] = []

    for (k_name, oid), group in grouped.items():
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
        if delay_count >= 2:
            delay_alerts.append(
                {
                    "karigar_name": k_name,
                    "order_id": oid,
                    "delay_count": delay_count,
                    "last_promised_deadline": newest.get("promised_deadline"),
                }
            )
        if not newest.get("work_stage"):
            unresolved_pool.append(f"{k_name} ({oid}): missing work stage")
        elif newest.get("completion_pct") is None:
            unresolved_pool.append(f"{k_name} ({oid}): missing completion %")
        if not newest.get("promised_deadline"):
            unresolved_pool.append(f"{k_name} ({oid}): missing ready date")

    delay_alerts.sort(key=lambda x: x["delay_count"], reverse=True)
    return delay_alerts, unresolved_pool[:4]


async def generate_and_send_morning_briefing(
    owner_phone: Optional[str] = None,
    orders: Optional[List[Dict[str, Any]]] = None,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Build and optionally dispatch the 9:00 AM IST KarigarKhata Owner Briefing on WhatsApp."""
    today_ist = datetime.now(_IST).date()
    source_orders = orders if orders is not None else scheduler_jobs_store.read_state().get("jobs", [])

    due_today_or_overdue: List[str] = []
    wedding_risks: List[str] = []

    for o in source_orders:
        if str(o.get("status") or "") == "returned":
            continue
        oid = str(o.get("order_no") or o.get("order_id") or o.get("no") or "").strip() or "Order"
        k_name = str(o.get("karigar_name") or "Karigar").strip()
        due_d = _parse_yyyy_mm_dd(o.get("due_date") or o.get("due"))
        wed_d = _parse_yyyy_mm_dd(o.get("wedding_date") or o.get("wedding"))
        if due_d and due_d <= today_ist:
            tag = "OVERDUE" if due_d < today_ist else "Due today"
            due_today_or_overdue.append(f"{oid} ({k_name}) — {tag}")
        if wed_d and due_d and (wed_d - due_d).days <= 2:
            wedding_risks.append(f"{oid} ({k_name}) — Wedding {wed_d.isoformat()}")

    rag_delay_alerts, unresolved = _collect_rag_delay_and_gap_alerts()

    lines = [
        f"☀️ *KarigarKhata — 9:00 AM Owner Briefing* ({today_ist.strftime('%d %b %Y')})",
        "",
        f"📌 *Due Today / Overdue ({len(due_today_or_overdue)}):*",
    ]
    if due_today_or_overdue:
        lines.extend(f"• {x}" for x in due_today_or_overdue[:4])
    else:
        lines.append("• None due today.")

    lines.append("")
    lines.append(f"⚠️ *Wedding Risk Alerts ({len(wedding_risks)}):*")
    if wedding_risks:
        lines.extend(f"• {x}" for x in wedding_risks[:3])
    else:
        lines.append("• No immediate wedding risks.")

    lines.append("")
    lines.append(f"🧠 *RAG Delay Watch (Delay ≥ 2x):*")
    if rag_delay_alerts:
        lines.extend(
            f"• {d['karigar_name']} ({d['order_id']}): {d['delay_count']}x delays"
            + (f" (last: {d['last_promised_deadline']})" if d.get("last_promised_deadline") else "")
            for d in rag_delay_alerts[:3]
        )
    else:
        lines.append("• No repeated Karigar delays flagged.")

    if unresolved:
        lines.append("")
        lines.append("❓ *Unresolved Call Gaps:*")
        lines.extend(f"• {u}" for u in unresolved[:3])

    message = "\n".join(lines)

    if dry_run or not (owner_phone and owner_phone.strip()):
        return {
            "ok": True,
            "dry_run": dry_run or not bool(owner_phone and owner_phone.strip()),
            "sent": False,
            "message": message,
            "due_count": len(due_today_or_overdue),
            "wedding_risk_count": len(wedding_risks),
            "rag_delay_alerts": rag_delay_alerts,
            "unresolved_gaps": unresolved,
        }

    res = await whatsapp_client.send_text(to_phone=owner_phone.strip(), body=message)
    delivery_mode = "text"
    if not res.get("ok") and res.get("needs_24h_unlock"):
        tpl_res = await whatsapp_client.send_template(to_phone=owner_phone.strip())
        if tpl_res.get("ok"):
            res = tpl_res
            delivery_mode = "template_unlock"

    masked = f"***{owner_phone.strip()[-4:]}" if len(owner_phone.strip()) >= 4 else "owner"
    ops_audit_store.append(
        task_type="owner_morning_briefing",
        event_type="daily_check",
        target_role="owner",
        recipient_masked=masked,
        channel="whatsapp",
        status="sent" if res.get("ok") else "failed",
        summary=f"9:00 AM Owner Briefing ({delivery_mode}: {len(due_today_or_overdue)} due, {len(rag_delay_alerts)} RAG delays)",
        wedding_risk=bool(wedding_risks),
        output_preview=res.get("error") or message[:240],
        message_id=res.get("message_id"),
    )
    return {
        "ok": bool(res.get("ok")),
        "dry_run": False,
        "sent": bool(res.get("ok")),
        "delivery_mode": delivery_mode,
        "content_delivered": bool(res.get("ok")) and delivery_mode == "text",
        "message": message,
        "message_id": res.get("message_id"),
        "error": res.get("error"),
        "due_count": len(due_today_or_overdue),
        "wedding_risk_count": len(wedding_risks),
        "rag_delay_alerts": rag_delay_alerts,
        "unresolved_gaps": unresolved,
    }
