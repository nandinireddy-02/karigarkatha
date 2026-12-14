from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
import logging
import math
import os
from pathlib import Path
import re
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger(__name__)

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_INDEX_PATH = _BACKEND_ROOT / "data" / "call_rag_index.json"
_DEFAULT_CALL_LOGS_PATH = _BACKEND_ROOT / "data" / "call_logs.json"

_VECTOR_DIM = 192

_FILLER_ONLY_SET = {
    "hello",
    "hi",
    "hey",
    "huh",
    "uh",
    "um",
    "hmm",
    "hm",
    "ah",
    "oh",
    "ok",
    "okay",
    "yes",
    "yeah",
    "yep",
    "no",
    "ji",
    "haan",
    "ha",
    "accha",
    "achha",
    "thank",
    "thanks",
    "you",
    "thankyou",
    "bye",
    "hello.",
}

_JEWELLERY_ITEMS = (
    "necklace",
    "bangles",
    "bangle",
    "ring",
    "earrings",
    "earring",
    "chain",
    "bracelet",
    "pendant",
    "mangalsutra",
    "anklet",
    "payal",
    "choker",
    "kangan",
    "haram",
    "vanki",
    "jhumka",
)

_WORK_STAGE_PATTERNS: Tuple[Tuple[str, str], ...] = (
    (r"\b(stone\s*setting|setting)\b", "stone setting"),
    (r"\b(polish(?:ing)?|buffing)\b", "polishing"),
    (r"\b(meena(?:kari)?|enamel(?:ing)?)\b", "meenakari"),
    (r"\b(cast(?:ing)?)\b", "casting"),
    (r"\b(solder(?:ing)?|joining|ghat)\b", "soldering"),
    (r"\b(finish(?:ing)?|final\s*touch)\b", "finishing"),
    (r"\b(almost\s+(?:completed|done|ready)|nearly\s+(?:done|ready))\b", "almost completed"),
    (r"\b(completed|ready\s+for\s+pickup|fully\s+done)\b", "completed"),
    (r"\b(halfway|half\s+done|50%)\b", "halfway"),
)

_DELAY_KEYWORDS = (
    "delay",
    "delayed",
    "late",
    "postpone",
    "postponed",
    "push",
    "pushed",
    "reschedule",
    "rescheduled",
    "extra time",
    "more time",
    "not ready",
    "need another",
    "couldn't finish",
    "could not finish",
    "pending",
    "stuck",
    "busy",
)

_DEADLINE_PATTERNS = (
    r"\b(\d{4}-\d{2}-\d{2})\b",
    r"\b((?:today|tonight|tomorrow|day after tomorrow|next\s+\w+|this\s+(?:morning|afternoon|evening|week)|"
    r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|repu|ellundi|kal|parso|aaj)"
    r"(?:\s+(?:morning|afternoon|evening|night|shaam|subah))?"
    r"(?:\s+(?:(?:by|at|around|before)\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)\b",
    r"\b(in\s+\d+\s+(?:hours?|hrs?|days?|minutes?|mins?))\b",
    r"\b((?:by|at|around|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
)


def _normalize_phone_last10(phone: Optional[str]) -> str:
    digits = re.sub(r"\D+", "", str(phone or ""))
    return digits[-10:] if len(digits) >= 10 else ""


def _normalize_order_id(order_id: Optional[str]) -> str:
    raw = str(order_id or "").strip().upper()
    if not raw:
        return ""
    return raw if raw.startswith("#") else f"#{raw}"


def _parse_iso_ts(ts: Optional[str]) -> float:
    raw = str(ts or "").strip()
    if not raw:
        return 0.0
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except Exception:
        return 0.0


def _format_short_date(ts: Optional[str]) -> str:
    raw = str(ts or "").strip()
    if not raw:
        return "unknown date"
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt.strftime("%d %b %Y")
    except Exception:
        return raw[:10]


def _tokenize(text: str) -> List[str]:
    cleaned = str(text or "").lower()
    # Keep order ids (#a-118), weights (32.5g), dates (2026-11-30), and words
    return re.findall(r"#?[a-z0-9]+(?:[.\-][a-z0-9]+)*", cleaned)


def _local_dense_vector(text: str, dim: int = _VECTOR_DIM) -> List[float]:
    """Deterministic L2-normalized feature-hashed vector (word + char-trigram) with zero external deps."""
    vec = np.zeros(dim, dtype=np.float32)
    tokens = _tokenize(text)
    if not tokens:
        return vec.tolist()

    for tok in tokens:
        # Word unigram
        h = hash(tok) % dim
        sign = 1.0 if (hash(tok + "#s") & 1) == 0 else -1.0
        weight = 1.6 if (tok.startswith("#") or tok.endswith("g") or "-" in tok) else 1.0
        vec[h] += sign * weight
        # Char 3-grams for fuzzy/morphological matching
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                tri = tok[i : i + 3]
                th = hash("3:" + tri) % dim
                vec[th] += 0.35

    norm = float(np.linalg.norm(vec))
    if norm > 1e-9:
        vec /= norm
    return [round(float(x), 6) for x in vec]


def _cosine_similarity(v1: List[float], v2: List[float]) -> float:
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    a = np.asarray(v1, dtype=np.float32)
    b = np.asarray(v2, dtype=np.float32)
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na <= 1e-9 or nb <= 1e-9:
        return 0.0
    sim = float(np.dot(a, b) / (na * nb))
    return max(0.0, min(1.0, (sim + 1.0) / 2.0))


def _is_meaningful_turn_text(text: str) -> bool:
    cleaned = re.sub(r"\[END_CALL\]", "", str(text or ""), flags=re.IGNORECASE).strip()
    if len(cleaned) < 3:
        return False
    words = re.findall(r"[A-Za-z0-9\u0900-\u0DFF]+", cleaned.lower())
    if not words:
        return False
    meaningful = [w for w in words if w not in _FILLER_ONLY_SET]
    return len(meaningful) >= 1


def _clean_turn_text(text: str) -> str:
    cleaned = re.sub(r"\[END_CALL\]", "", str(text or ""), flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _extract_karigar_name_from_record(record: Dict[str, Any]) -> str:
    raw = str(record.get("karigar_name") or record.get("contact_name") or "").strip()
    if raw and raw.lower() not in {"local caller", "unknown", "caller"}:
        return raw
    # Recover name from AI greeting if call_record used 'Local Caller'
    for t in record.get("turns") or []:
        if t.get("role") == "ai":
            m = re.search(r"Namaste\s+([A-Za-z]{2,24})[,!\s]+calling\s+from\s+KarigarKhata", str(t.get("text") or ""), re.IGNORECASE)
            if m:
                return m.group(1)
    return raw or "Local Caller"


def _names_match(req_name: Optional[str], cand_name: Optional[str]) -> bool:
    r = str(req_name or "").strip().lower()
    c = str(cand_name or "").strip().lower()
    if not r or not c:
        return False
    if r == c:
        return True
    r_tokens = [t for t in re.split(r"[^a-z0-9]+", r) if len(t) >= 2]
    c_tokens = [t for t in re.split(r"[^a-z0-9]+", c) if len(t) >= 2]
    if not r_tokens or not c_tokens:
        return False
    # Strict first-name or full-token-subset match (prevents Suresh matching Ramesh)
    if r_tokens[0] == c_tokens[0]:
        return True
    if len(r_tokens) == 1 and r_tokens[0] in c_tokens:
        return True
    if len(c_tokens) == 1 and c_tokens[0] in r_tokens:
        return True
    return False


class CallMemoryRAG:
    """
    4-Layer Hybrid Call-Memory RAG Engine (Zero external server required):
      Layer 1: Ingestion, STT noise cleaning & Dual-Granularity Chunking (Card + 2-3 turn chunks)
      Layer 2: Hybrid Retrieval (Dense cosine + BM25 + Strict Karigar Isolation + Recency decay)
      Layer 3: Temporal Progression, Delay Counter & Gap Detection
      Layer 4: Auto-Backfill & Real-Time Indexing
    """

    def __init__(
        self,
        index_path: Path = _DEFAULT_INDEX_PATH,
        call_logs_path: Path = _DEFAULT_CALL_LOGS_PATH,
    ) -> None:
        self._index_path = index_path
        self._call_logs_path = call_logs_path
        self._lock = threading.Lock()
        self._embed_cache: Dict[str, List[float]] = {}

    # ------------------------------------------------------------------
    # Persistence helpers
    # ------------------------------------------------------------------
    def _load_index_unlocked(self) -> Dict[str, Any]:
        if not self._index_path.exists():
            return {"version": 1, "updated_at": "", "calls": {}, "chunks": []}
        try:
            from app.services.security.vault_crypto import load_secure_json

            data = load_secure_json(self._index_path, {})
            if isinstance(data, dict) and isinstance(data.get("calls"), dict):
                data.setdefault("chunks", [])
                return data
        except Exception as exc:
            logger.warning("Corrupt/unreadable RAG index %s (%s); backing up before reset.", self._index_path, exc)
            try:
                backup = self._index_path.with_suffix(f".corrupt.{int(time.time())}.json")
                os.replace(self._index_path, backup)
            except Exception as backup_exc:
                logger.warning("Failed to back up corrupt RAG index: %s", backup_exc)
        return {"version": 1, "updated_at": "", "calls": {}, "chunks": []}

    def _save_index_unlocked(self, index: Dict[str, Any]) -> None:
        index["updated_at"] = datetime.now(timezone.utc).isoformat()
        if not os.getenv("PYTEST_CURRENT_TEST"):
            from app.services.security.vault_crypto import save_secure_json

            save_secure_json(self._index_path, index)
            return
        self._index_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self._index_path.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(index, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp_path, self._index_path)

    # ------------------------------------------------------------------
    # Layer 1: Noise cleaning, metadata extraction & dual-granularity chunking
    # ------------------------------------------------------------------
    def _extract_structured_card(self, record: Dict[str, Any]) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
        call_id = str(record.get("call_id") or "").strip()
        timestamp = str(
            record.get("ended_at")
            or record.get("started_at")
            or record.get("timestamp")
            or datetime.now(timezone.utc).isoformat()
        )
        karigar_name = _extract_karigar_name_from_record(record)
        context_str = str(record.get("context") or "").strip()
        summary_str = _clean_turn_text(str(record.get("summary") or ""))

        raw_turns = record.get("turns") or []
        cleaned_turns: List[Dict[str, str]] = []
        for t in raw_turns:
            role = str(t.get("role") or "caller").strip().lower()
            text = _clean_turn_text(str(t.get("text") or ""))
            if not _is_meaningful_turn_text(text):
                continue
            cleaned_turns.append({"role": role, "text": text})

        caller_text = " ".join(t["text"] for t in cleaned_turns if t["role"] == "caller")
        ai_text = " ".join(t["text"] for t in cleaned_turns if t["role"] != "caller")
        # Prefer explicit fields, then context/AI greeting for order metadata, caller turns for progress
        meta_blob = f"{context_str} {ai_text} {summary_str}"
        progress_blob = f"{caller_text} {summary_str}".strip()

        karigar_phone = _normalize_phone_last10(record.get("karigar_phone") or record.get("phone"))
        if not karigar_phone:
            pm = re.search(r"(?:\+?91[\s-]*)?([6-9]\d{9})\b", meta_blob)
            if pm:
                karigar_phone = pm.group(1)

        order_id = _normalize_order_id(record.get("order_id"))
        if not order_id:
            om = re.search(r"#?([A-Z]-\d{2,6})\b", meta_blob, re.IGNORECASE)
            if om:
                order_id = f"#{om.group(1).upper()}"

        item = str(record.get("item") or "").strip()
        if not item:
            for j in _JEWELLERY_ITEMS:
                if re.search(rf"\b{re.escape(j)}\b", meta_blob, re.IGNORECASE):
                    item = j.capitalize()
                    break

        weight_grams = record.get("weight_grams") or record.get("gold_weight_grams")
        if weight_grams is None:
            wm = re.search(r"(\d+(?:\.\d+)?)\s*g(?:rams?)?\b", meta_blob, re.IGNORECASE)
            if wm:
                try:
                    weight_grams = float(wm.group(1))
                except ValueError:
                    weight_grams = None

        work_stage = record.get("work_stage")
        if not work_stage and progress_blob:
            for pat, label in _WORK_STAGE_PATTERNS:
                if re.search(pat, progress_blob, re.IGNORECASE):
                    work_stage = label
                    break

        completion_pct = record.get("completion_pct")
        if completion_pct is None and progress_blob:
            pcm = re.search(r"\b(\d{1,3})\s*%", progress_blob)
            if pcm:
                val = int(pcm.group(1))
                if 0 <= val <= 100:
                    completion_pct = val

        promised_deadline = str(record.get("promised_deadline") or record.get("confirmed_deadline") or "").strip() or None
        if not promised_deadline and caller_text:
            for pat in _DEADLINE_PATTERNS:
                dm = re.search(pat, caller_text, re.IGNORECASE)
                if dm:
                    promised_deadline = re.sub(r"\s+", " ", dm.group(1)).strip()
                    break

        delay_mentioned = bool(record.get("delay_mentioned", False))
        if not delay_mentioned and caller_text:
            lower_caller = caller_text.lower()
            delay_mentioned = any(kw in lower_caller for kw in _DELAY_KEYWORDS)

        card = {
            "call_id": call_id,
            "timestamp": timestamp,
            "karigar_name": karigar_name,
            "karigar_phone": karigar_phone,
            "order_id": order_id,
            "item": item,
            "weight_grams": weight_grams,
            "duration_seconds": int(record.get("duration_seconds") or 0),
            "audio_url": str(record.get("audio_url") or "").strip(),
            "work_stage": work_stage,
            "completion_pct": completion_pct,
            "promised_deadline": promised_deadline,
            "delay_mentioned": delay_mentioned,
            "summary": summary_str or (cleaned_turns[-1]["text"] if cleaned_turns else ""),
        }

        # Build dual-granularity sliding-window chunks (2-3 meaningful turns)
        chunks: List[Dict[str, Any]] = []
        if cleaned_turns:
            win = 3
            step = 2
            for start in range(0, len(cleaned_turns), step):
                slice_turns = cleaned_turns[start : start + win]
                if not slice_turns:
                    continue
                lines = []
                for st in slice_turns:
                    lbl = "Karigar" if st["role"] == "caller" else "Coordinator"
                    lines.append(f"{lbl}: {st['text']}")
                chunk_text = " | ".join(lines)
                chunks.append(
                    {
                        "chunk_id": f"{call_id}::chunk_{len(chunks)}",
                        "call_id": call_id,
                        "timestamp": timestamp,
                        "karigar_name": karigar_name,
                        "karigar_phone": karigar_phone,
                        "order_id": order_id,
                        "text": chunk_text,
                    }
                )
                if start + win >= len(cleaned_turns):
                    break

        return card, chunks

    def _embed_text(self, text: str) -> List[float]:
        key = text[:400]
        cached = self._embed_cache.get(key)
        if cached is not None:
            return cached
        vec = _local_dense_vector(text)
        self._embed_cache[key] = vec
        return vec

    # ------------------------------------------------------------------
    # Layer 4: Real-time indexing & auto-backfill
    # ------------------------------------------------------------------
    def index_call_record(self, record: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Clean, structure, chunk, embed, and deduplicate-upsert one call record."""
        call_id = str(record.get("call_id") or "").strip()
        if not call_id:
            return None

        card, chunks = self._extract_structured_card(record)
        card_text = " ".join(
            str(x)
            for x in (
                card["karigar_name"],
                card["order_id"],
                card["item"],
                f"{card['weight_grams']}g" if card.get("weight_grams") is not None else "",
                card.get("work_stage") or "",
                f"{card['completion_pct']}%" if card.get("completion_pct") is not None else "",
                card.get("promised_deadline") or "",
                card.get("summary") or "",
                " ".join(c["text"] for c in chunks),
            )
            if x
        )
        card["dense_vec"] = self._embed_text(card_text)
        for ch in chunks:
            ch["dense_vec"] = self._embed_text(f"{card['karigar_name']} {card['order_id']} {ch['text']}")

        with self._lock:
            index = self._load_index_unlocked()
            index["calls"][call_id] = card
            # Replace existing chunks for this call_id to guarantee zero duplicates
            index["chunks"] = [c for c in index.get("chunks", []) if c.get("call_id") != call_id] + chunks
            self._save_index_unlocked(index)

        return card

    def backfill_from_call_logs(self, prune_missing: bool = False) -> Dict[str, int]:
        """Idempotently backfill all completed calls from call_logs.json into call_rag_index.json."""
        if not self._call_logs_path.exists():
            return {"indexed": 0, "total_indexed_calls": 0}
        try:
            from app.services.security.vault_crypto import load_secure_json

            records = load_secure_json(self._call_logs_path, [])
        except Exception as exc:
            logger.warning("Failed to read call_logs.json during RAG backfill: %s", exc)
            records = []
        if not isinstance(records, list):
            records = []

        valid_ids = {str(r.get("call_id") or "").strip() for r in records if isinstance(r, dict) and r.get("call_id")}
        count = 0
        for rec in records:
            if isinstance(rec, dict) and rec.get("call_id"):
                if self.index_call_record(rec) is not None:
                    count += 1

        with self._lock:
            index = self._load_index_unlocked()
            if prune_missing and valid_ids:
                index["calls"] = {cid: card for cid, card in index.get("calls", {}).items() if cid in valid_ids}
                index["chunks"] = [c for c in index.get("chunks", []) if str(c.get("call_id") or "") in valid_ids]
                self._save_index_unlocked(index)
            total = len(index.get("calls", {}))
        return {"indexed": count, "total_indexed_calls": total}

    # ------------------------------------------------------------------
    # Layer 2 & Layer 3: Hybrid retrieval + temporal progression + memory brief
    # ------------------------------------------------------------------
    def _bm25_scores(self, query_tokens: List[str], docs_tokens: List[List[str]]) -> List[float]:
        if not docs_tokens or not query_tokens:
            return [0.0] * len(docs_tokens)
        n_docs = len(docs_tokens)
        avgdl = sum(len(d) for d in docs_tokens) / max(1, n_docs)
        k1 = 1.5
        b = 0.75

        df: Counter[str] = Counter()
        for dt in docs_tokens:
            for tok in set(dt):
                df[tok] += 1

        raw_scores: List[float] = []
        for dt in docs_tokens:
            tf = Counter(dt)
            dl = len(dt)
            score = 0.0
            for qt in query_tokens:
                if qt not in tf:
                    continue
                idf = math.log(1.0 + (n_docs - df[qt] + 0.5) / (df[qt] + 0.5))
                freq = tf[qt]
                denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avgdl)))
                score += idf * (freq * (k1 + 1.0)) / max(1e-9, denom)
            raw_scores.append(score)

        max_s = max(raw_scores) if raw_scores else 0.0
        if max_s <= 1e-9:
            return [0.0] * len(docs_tokens)
        return [s / max_s for s in raw_scores]

    def get_precall_memory_brief(
        self,
        karigar_name: Optional[str] = None,
        karigar_phone: Optional[str] = None,
        order_id: Optional[str] = None,
        item: Optional[str] = None,
        weight_grams: Optional[float] = None,
        top_k: int = 5,
    ) -> Dict[str, Any]:
        """Retrieve hybrid-ranked past calls for this Karigar and build a grounded Pre-Call Memory Brief."""
        t0 = time.perf_counter()
        norm_phone = _normalize_phone_last10(karigar_phone)
        norm_order = _normalize_order_id(order_id)

        with self._lock:
            index = self._load_index_unlocked()
            all_calls = list(index.get("calls", {}).values())
            all_chunks = list(index.get("chunks", []))

        total_indexed = len(all_calls)

        # Layer 2: Strict metadata isolation by exact karigar identity.
        # Phone is authoritative when both sides have one; name is only used when a phone is unavailable.
        # Never fall back to calls of other karigars.
        isolated_calls: List[Dict[str, Any]] = []
        if norm_phone or (karigar_name and str(karigar_name).strip()):
            for card in all_calls:
                c_phone = _normalize_phone_last10(card.get("karigar_phone"))
                if norm_phone and c_phone:
                    if norm_phone == c_phone:
                        isolated_calls.append(card)
                elif _names_match(karigar_name, card.get("karigar_name")):
                    isolated_calls.append(card)

        # A different order is a fresh conversation: only reference prior calls for the same order.
        if norm_order:
            isolated_calls = [
                c for c in isolated_calls if _normalize_order_id(c.get("order_id")) == norm_order
            ]

        if not isolated_calls:
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            return {
                "total_indexed_calls": total_indexed,
                "matched_calls_count": 0,
                "delay_count": 0,
                "last_call_date": None,
                "last_stated_progress": None,
                "last_promised_deadline": None,
                "unresolved_questions": [],
                "memory_brief": "",
                "retrieved_calls": [],
                "latency_ms": latency_ms,
            }

        # Map chunks by call_id for turn-level semantic matching
        chunks_by_call: Dict[str, List[Dict[str, Any]]] = {}
        for ch in all_chunks:
            cid = str(ch.get("call_id") or "")
            chunks_by_call.setdefault(cid, []).append(ch)

        query_parts = [
            karigar_name or "",
            norm_order,
            item or "",
            f"{weight_grams}g" if weight_grams is not None else "",
            "work stage progress completion deadline delivery",
        ]
        query_text = " ".join(p for p in query_parts if p).strip()
        q_vec = self._embed_text(query_text)
        q_tokens = _tokenize(query_text)

        doc_texts: List[str] = []
        for card in isolated_calls:
            cid = card["call_id"]
            chunk_text = " ".join(c.get("text", "") for c in chunks_by_call.get(cid, []))
            doc_texts.append(
                f"{card.get('karigar_name', '')} {card.get('order_id', '')} {card.get('item', '')} "
                f"{card.get('work_stage') or ''} {card.get('promised_deadline') or ''} "
                f"{card.get('summary') or ''} {chunk_text}"
            )

        docs_tokens = [_tokenize(dt) for dt in doc_texts]
        bm25_scores = self._bm25_scores(q_tokens, docs_tokens)

        now_ts = time.time()
        scored_calls: List[Tuple[float, Dict[str, Any]]] = []
        for idx, card in enumerate(isolated_calls):
            cid = card["call_id"]
            dense_sim = _cosine_similarity(q_vec, card.get("dense_vec") or [])
            # Also check best matching turn-level chunk
            for ch in chunks_by_call.get(cid, []):
                ch_sim = _cosine_similarity(q_vec, ch.get("dense_vec") or [])
                if ch_sim > dense_sim:
                    dense_sim = ch_sim

            bm25_norm = bm25_scores[idx]
            ts_sec = _parse_iso_ts(card.get("timestamp"))
            age_days = max(0.0, (now_ts - ts_sec) / 86400.0) if ts_sec > 0 else 30.0
            recency_decay = math.exp(-age_days / 14.0)

            hybrid_score = 0.55 * dense_sim + 0.25 * bm25_norm + 0.20 * recency_decay
            # Boost exact order_id match
            if norm_order and _normalize_order_id(card.get("order_id")) == norm_order:
                hybrid_score += 0.35

            enriched = {
                "call_id": cid,
                "timestamp": card.get("timestamp"),
                "karigar_name": card.get("karigar_name"),
                "order_id": card.get("order_id") or "",
                "item": card.get("item") or "",
                "weight_grams": card.get("weight_grams"),
                "work_stage": card.get("work_stage"),
                "completion_pct": card.get("completion_pct"),
                "promised_deadline": card.get("promised_deadline"),
                "delay_mentioned": bool(card.get("delay_mentioned", False)),
                "audio_url": card.get("audio_url") or "",
                "summary": card.get("summary") or "",
                "score": round(float(hybrid_score), 4),
            }
            scored_calls.append((hybrid_score, enriched))

        scored_calls.sort(key=lambda pair: (pair[0], _parse_iso_ts(pair[1].get("timestamp"))), reverse=True)
        top_calls = [item for _, item in scored_calls[: max(1, top_k)]]

        # Layer 3: Temporal progression (oldest -> newest)
        chrono = sorted(top_calls, key=lambda c: _parse_iso_ts(c.get("timestamp")))
        order_scoped = (
            [c for c in chrono if _normalize_order_id(c.get("order_id")) == norm_order]
            if norm_order
            else chrono
        )
        progression_calls = order_scoped if order_scoped else chrono

        delay_count = 0
        prev_deadline: Optional[str] = None
        for c in progression_calls:
            curr_dl = c.get("promised_deadline")
            pushed = bool(prev_deadline and curr_dl and curr_dl.lower() != prev_deadline.lower())
            if c.get("delay_mentioned") or pushed:
                delay_count += 1
            if curr_dl:
                prev_deadline = curr_dl

        newest = progression_calls[-1]
        last_call_date = _format_short_date(newest.get("timestamp"))
        last_stage = newest.get("work_stage")
        last_pct = newest.get("completion_pct")
        last_stated_progress = None
        if last_stage and last_pct is not None:
            last_stated_progress = f"{last_stage} ({last_pct}%)"
        elif last_stage:
            last_stated_progress = str(last_stage)
        elif last_pct is not None:
            last_stated_progress = f"{last_pct}% completed"

        deadlines = [c["promised_deadline"] for c in progression_calls if c.get("promised_deadline")]
        last_promised_deadline = deadlines[-1] if deadlines else None

        # Unresolved gap detection from latest call
        unresolved_questions: List[str] = []
        if not newest.get("work_stage"):
            unresolved_questions.append("Ask for the exact current work stage (e.g., setting, polishing, finishing).")
        if newest.get("completion_pct") is None:
            unresolved_questions.append("Ask for the exact completion percentage.")
        if not newest.get("promised_deadline"):
            unresolved_questions.append("Ask for a confirmed ready date and time.")

        # Tight, strictly grounded 3-4 line Memory Brief
        brief_lines: List[str] = []
        if last_stated_progress:
            brief_lines.append(f"- Last call ({last_call_date}): {last_stated_progress}.")
        if last_promised_deadline:
            brief_lines.append(f"- Last promised ready date ({last_call_date}): {last_promised_deadline}.")
        if delay_count > 0:
            brief_lines.append(f"- Delays / pushed deadlines recorded so far: {delay_count}.")
        if unresolved_questions:
            brief_lines.append(f"- Still unconfirmed: {' '.join(unresolved_questions[:2])}")
        memory_brief = "\n".join(brief_lines[:4])

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "total_indexed_calls": total_indexed,
            "matched_calls_count": len(isolated_calls),
            "delay_count": delay_count,
            "last_call_date": last_call_date,
            "last_stated_progress": last_stated_progress,
            "last_promised_deadline": last_promised_deadline,
            "unresolved_questions": unresolved_questions,
            "memory_brief": memory_brief,
            "retrieved_calls": top_calls,
            "latency_ms": latency_ms,
        }


call_memory_rag = CallMemoryRAG()
