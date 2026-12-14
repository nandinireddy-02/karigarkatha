from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

_BACKEND_DIR = Path(__file__).resolve().parents[3]
_DATA_DIR = _BACKEND_DIR / "data"

AUDIT_FILE = _DATA_DIR / "ops_agent_audit.json"
WORK_RECORDS_FILE = _DATA_DIR / "karigar_work_records.json"
SCHEDULED_JOBS_FILE = _DATA_DIR / "ops_scheduled_jobs.json"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class AtomicJsonStore:
    """Thread-safe atomic JSON file helper for standalone Ops Agent persistence."""

    def __init__(self) -> None:
        self._lock = threading.RLock()

    def read_json(self, path: Path, default: Any) -> Any:
        with self._lock:
            if not path.exists():
                return default
            try:
                raw = path.read_text(encoding="utf-8")
                if not raw.strip():
                    return default
                return json.loads(raw)
            except Exception:
                return default

    def write_json(self, path: Path, data: Any) -> None:
        with self._lock:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = path.parent / f".{path.name}.{uuid.uuid4().hex[:8]}.tmp"
            tmp_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp_path, path)


_store = AtomicJsonStore()


class OpsAuditStore:
    """Dedicated audit log store (`backend/data/ops_agent_audit.json`)."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = path or AUDIT_FILE

    def append(
        self,
        *,
        task_type: str,
        event_type: Optional[str],
        target_role: str,
        recipient_masked: str,
        channel: str,
        status: str,
        summary: str,
        wedding_risk: bool = False,
        output_preview: str = "",
        message_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        entry = {
            "task_id": f"ops_{uuid.uuid4().hex[:12]}",
            "task_type": task_type,
            "event_type": event_type,
            "target_role": target_role,
            "recipient_masked": recipient_masked,
            "channel": channel,
            "status": status,
            "summary": summary,
            "wedding_risk": bool(wedding_risk),
            "output_preview": (output_preview or "")[:300],
            "message_id": message_id,
            "timestamp": _utc_now_iso(),
        }
        items = _store.read_json(self.path, [])
        if not isinstance(items, list):
            items = []
        items.append(entry)
        # Keep most recent 500 entries on disk
        if len(items) > 500:
            items = items[-500:]
        _store.write_json(self.path, items)
        return entry

    _DELIVERY_RANK = {"sent": 1, "delivered": 2, "read": 3, "failed": 3}

    def update_delivery(
        self,
        message_id: str,
        delivery_status: str,
        *,
        timestamp: Optional[str] = None,
        error: Optional[str] = None,
    ) -> bool:
        """Apply a WhatsApp webhook status to the audit row with this wamid (never downgrades)."""
        rank = self._DELIVERY_RANK.get(delivery_status)
        if not message_id or rank is None:
            return False
        with _store._lock:
            items = _store.read_json(self.path, [])
            if not isinstance(items, list):
                return False
            for entry in reversed(items):
                if entry.get("message_id") != message_id:
                    continue
                current = self._DELIVERY_RANK.get(str(entry.get("delivery_status") or ""), 0)
                if rank < current or (rank == current and delivery_status == entry.get("delivery_status")):
                    return True  # duplicate / out-of-order event: already recorded
                entry["delivery_status"] = delivery_status
                entry["delivery_updated_at"] = timestamp or _utc_now_iso()
                if delivery_status == "failed":
                    entry["status"] = "failed"
                    entry["delivery_error"] = (error or "")[:200]
                _store.write_json(self.path, items)
                return True
        return False

    def list_recent(self, limit: int = 50) -> List[Dict[str, Any]]:
        items = _store.read_json(self.path, [])
        if not isinstance(items, list):
            return []
        return list(reversed(items[-limit:]))

    def count(self) -> int:
        items = _store.read_json(self.path, [])
        return len(items) if isinstance(items, list) else 0


class WorkRecordStore:
    """Persistent verified Karigar work records & consent state (`karigar_work_records.json`)."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = path or WORK_RECORDS_FILE

    def _read_all(self) -> Dict[str, Dict[str, Any]]:
        data = _store.read_json(self.path, {})
        return data if isinstance(data, dict) else {}

    def get(self, karigar_id: str) -> Optional[Dict[str, Any]]:
        return self._read_all().get(karigar_id)

    def upsert(self, karigar_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        records = self._read_all()
        existing = records.get(karigar_id, {
            "karigar_id": karigar_id,
            "karigar_name": patch.get("karigar_name", karigar_id),
            "jobs_done": 0,
            "on_time_pct": 100.0,
            "avg_wastage_pct": 0.0,
            "flags": 0,
            "notes": "",
            "consent_granted": False,
            "consent_verified_at": None,
            "consent_token": None,
            "consent_masked_phone": None,
            "updated_at": _utc_now_iso(),
        })
        updated = {**existing, **patch, "karigar_id": karigar_id, "updated_at": _utc_now_iso()}
        records[karigar_id] = updated
        _store.write_json(self.path, records)
        return updated

    def set_consent(
        self,
        karigar_id: str,
        *,
        consent_granted: bool,
        verification_token: Optional[str] = None,
        masked_phone: Optional[str] = None,
    ) -> Dict[str, Any]:
        return self.upsert(
            karigar_id,
            {
                "consent_granted": bool(consent_granted),
                "consent_verified_at": _utc_now_iso() if consent_granted else None,
                "consent_token": verification_token if consent_granted else None,
                "consent_masked_phone": masked_phone if consent_granted else None,
            },
        )


class SchedulerJobsStore:
    """Persistent tracked orders & daily check metadata (`ops_scheduled_jobs.json`)."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = path or SCHEDULED_JOBS_FILE

    def read_state(self) -> Dict[str, Any]:
        data = _store.read_json(
            self.path,
            {"lead_days": 3, "last_run_at": None, "last_run_summary": None, "jobs": []},
        )
        if not isinstance(data, dict):
            return {"lead_days": 3, "last_run_at": None, "last_run_summary": None, "jobs": []}
        data.setdefault("lead_days", 3)
        data.setdefault("last_run_at", None)
        data.setdefault("last_run_summary", None)
        data.setdefault("jobs", [])
        return data

    def save_jobs(self, jobs: List[Dict[str, Any]], lead_days: Optional[int] = None) -> Dict[str, Any]:
        state = self.read_state()
        state["jobs"] = jobs
        if lead_days is not None:
            state["lead_days"] = max(1, min(14, int(lead_days)))
        _store.write_json(self.path, state)
        return state

    _MAX_BRIEFING_ATTEMPTS = 3

    def claim_briefing(self, day: str) -> bool:
        """Reserve today's briefing send. False if already sent or retry budget used (survives restarts)."""
        with _store._lock:
            state = self.read_state()
            b = state.get("briefing") or {}
            if b.get("date") == day:
                if b.get("status") == "sent" or int(b.get("attempts", 0)) >= self._MAX_BRIEFING_ATTEMPTS:
                    return False
                b["attempts"] = int(b.get("attempts", 0)) + 1
            else:
                b = {"date": day, "status": "pending", "attempts": 1}
            state["briefing"] = b
            _store.write_json(self.path, state)
            return True

    def finish_briefing(self, day: str, ok: bool) -> None:
        with _store._lock:
            state = self.read_state()
            b = state.get("briefing") or {}
            if b.get("date") == day:
                b["status"] = "sent" if ok else "pending"
                b["updated_at"] = _utc_now_iso()
                state["briefing"] = b
                _store.write_json(self.path, state)

    def record_run(self, summary: Dict[str, Any], lead_days: Optional[int] = None) -> Dict[str, Any]:
        state = self.read_state()
        state["last_run_at"] = _utc_now_iso()
        state["last_run_summary"] = summary
        if lead_days is not None:
            state["lead_days"] = max(1, min(14, int(lead_days)))
        _store.write_json(self.path, state)
        return state


ops_audit_store = OpsAuditStore()
work_record_store = WorkRecordStore()
scheduler_jobs_store = SchedulerJobsStore()
