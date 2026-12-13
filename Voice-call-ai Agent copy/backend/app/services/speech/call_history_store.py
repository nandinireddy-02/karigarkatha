from __future__ import annotations

import json
import logging
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)
_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_STORE_PATH = _BACKEND_ROOT / "data" / "call_logs.json"


class CallHistoryStore:
    """Thread-safe JSON persistence for full KarigarKhata AI voice call transcripts."""

    def __init__(self, path: Path = _STORE_PATH) -> None:
        self._path = path
        self._lock = threading.Lock()

    def _read_all_unlocked(self) -> List[Dict[str, Any]]:
        if not self._path.exists():
            return []
        try:
            from app.services.security.vault_crypto import load_secure_json

            data = load_secure_json(self._path, [])
            return data if isinstance(data, list) else []
        except Exception as exc:
            logger.warning("Failed to read call_logs.json: %s", exc)
            return []

    def _write_all_unlocked(self, records: List[Dict[str, Any]]) -> None:
        if not os.getenv("PYTEST_CURRENT_TEST"):
            from app.services.security.vault_crypto import save_secure_json

            save_secure_json(self._path, records)
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self._path.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp_path, self._path)

    def upsert_call_log(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Insert or update a call log deduplicated by `call_id`, keeping newest-first order."""
        call_id = str(record.get("call_id") or "").strip()
        if not call_id:
            raise ValueError("call_id is required")

        with self._lock:
            records = self._read_all_unlocked()
            existing_idx = next(
                (i for i, item in enumerate(records) if str(item.get("call_id") or "") == call_id),
                None,
            )
            if existing_idx is not None:
                merged = {**records[existing_idx], **record}
                if not record.get("turns") and records[existing_idx].get("turns"):
                    merged["turns"] = records[existing_idx]["turns"]
                if not record.get("audio_url") and records[existing_idx].get("audio_url"):
                    merged["audio_url"] = records[existing_idx]["audio_url"]
                if not merged.get("summary"):
                    ai_turns = [t for t in merged.get("turns", []) if t.get("role") == "ai"]
                    merged["summary"] = ai_turns[-1]["text"] if ai_turns else ""
                records[existing_idx] = merged
                saved = merged
            else:
                if not record.get("summary"):
                    ai_turns = [t for t in record.get("turns", []) if t.get("role") == "ai"]
                    record["summary"] = ai_turns[-1]["text"] if ai_turns else ""
                records.insert(0, record)
                saved = record
            self._write_all_unlocked(records[:200])
        if not os.getenv("PYTEST_CURRENT_TEST"):
            try:
                from app.services.rag.call_memory_rag import call_memory_rag

                call_memory_rag.index_call_record(saved)
            except Exception as exc:
                logger.warning("Failed to auto-index call %s into RAG: %s", saved.get("call_id"), exc)
        return saved

    def list_call_logs(self, contact_name: Optional[str] = None) -> List[Dict[str, Any]]:
        """Return stored call logs newest-first, optionally filtered by `contact_name`."""
        with self._lock:
            records = self._read_all_unlocked()
        if contact_name and contact_name.strip():
            needle = contact_name.strip().lower()
            records = [
                r for r in records if needle in str(r.get("contact_name") or "").strip().lower()
            ]
        return records


call_history_store = CallHistoryStore()
