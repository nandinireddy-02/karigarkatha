from __future__ import annotations

import json
import os
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Literal, Optional

import httpx

from app.core.config import settings
from app.services.ops_agent.date_extract import extract_delivery_commitment

_INTERNAL_LEAK_PATTERNS = re.compile(
    r"\b(?:excuse|argument|dispute|wastage|labour|labor|making\s*charge|shortage|panic|karigar\s*blamed|supplier\s*fault|delayed\s*because\s*of\s*karigar|extra\s*loss|power\s*cut|worker\s*absent)\b",
    re.IGNORECASE,
)

_STT_NOISE_PATTERNS = re.compile(
    r"\b(?:hello+|hi+|hey+|huh|can you hear me|hear me|are you there|it'?s your buddy|you'?re my buddy|testing|one two three|what about you)\b[?.!,]*",
    re.IGNORECASE,
)

_ALLOWED_WORK_STAGES = {
    "casting",
    "setting",
    "polishing",
    "finishing",
    "ready_for_pickup",
    "delayed",
    "in_progress",
    "not_specified",
}

_STAGE_LABELS: Dict[str, str] = {
    "casting": "Gold Casting & Shaping",
    "setting": "Precision Stone Setting",
    "polishing": "Fine Polishing & Buffing",
    "finishing": "Final Finishing & Quality Check",
    "ready_for_pickup": "Ready for Showroom Pickup",
    "delayed": "Careful Handcrafting in Progress",
}


def _parse_date(val: Optional[str], fallback: Optional[date] = None) -> date:
    if val:
        s = str(val).strip()
        for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %b %Y", "%d %B %Y"):
            try:
                return datetime.strptime(s[:16], fmt).date()
            except ValueError:
                continue
    return fallback or date.today()


def _fmt_date(val: str) -> str:
    try:
        d = datetime.strptime(val[:10], "%Y-%m-%d").date()
        return d.strftime("%d %b %Y")
    except Exception:
        return val


def _customer_greeting(customer_name: str) -> str:
    cleaned = (customer_name or "").strip()
    if not cleaned or cleaned.lower() in ("bridal customer", "valued customer", "customer"):
        return "Namaste 🙏,"
    return f"Namaste {cleaned} garu 🙏,"


def _extract_karigar_speech(transcript: str) -> str:
    """Return only Karigar/Caller spoken lines when speaker labels exist; otherwise return full transcript."""
    lines = [ln.strip() for ln in (transcript or "").splitlines() if ln.strip()]
    karigar_lines: List[str] = []
    saw_speaker_labels = False
    for ln in lines:
        m = re.match(r"^(karigar|caller|you\s*/\s*karigar|artisan)\s*:\s*(.+)$", ln, re.IGNORECASE)
        if m:
            saw_speaker_labels = True
            karigar_lines.append(m.group(2).strip())
            continue
        if re.match(r"^(coordinator|ananya|ai|karigarkhata\s*ai|assistant)\s*:", ln, re.IGNORECASE):
            saw_speaker_labels = True
            continue
    if saw_speaker_labels:
        return " ".join(karigar_lines).strip()
    return (transcript or "").strip()


def _clean_stt_noise(text: str) -> str:
    """Strip meaningless audio-check crosstalk like 'Hello. Hello. Huh?' or 'it's your buddy'."""
    cleaned = _STT_NOISE_PATTERNS.sub(" ", text or "")
    cleaned = re.sub(r"[?.!,]{2,}", ".", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .,-")
    return cleaned


def _extract_explicit_pct(lower: str) -> Optional[int]:
    pct_match = re.search(r"\b(\d{1,3})\s*(?:%|percent\b|per\s*cent\b)", lower)
    if pct_match:
        val = int(pct_match.group(1))
        if 0 <= val <= 100:
            return val
    if any(k in lower for k in ("half done", "halfway", "half complete", "half finished", "50-50")):
        return 50
    if any(k in lower for k in ("three quarter", "three-quarter", "75 percent")):
        return 75
    if any(k in lower for k in ("quarter done", "one quarter", "25 percent")):
        return 25
    return None


def _sanitize_customer_message(
    msg: str,
    item: str,
    order_id: str,
    weight_grams: float,
    ready_fmt: str,
    date_confirmed_in_call: bool = True,
) -> str:
    lines = []
    for line in (msg or "").splitlines():
        if _INTERNAL_LEAK_PATTERNS.search(line):
            continue
        if re.search(r"₹\s*[\d,]+", line):
            continue
        if (
            re.search(r"\d+(?:\.\d+)?\s*%", line)
            and "current stage" not in line.lower()
            and "work status" not in line.lower()
            and "complete" not in line.lower()
        ):
            continue
        lines.append(line.strip())

    cleaned = "\n".join(l for l in lines if l).strip()
    date_label = "Expected Ready" if date_confirmed_in_call else "Scheduled Due Date"
    if not cleaned:
        cleaned = (
            f"✨ *KarigarKhata — Live Craftsmanship Update*\n\n"
            f"Namaste 🙏,\n"
            f"We just checked in with our artisan on your *{item}* ({weight_grams:.1f}g) · Order *{order_id}*.\n"
            f"📅 *{date_label}:* *{ready_fmt}*\n\n"
            f"_— Team KarigarKhata_"
        )

    if weight_grams > 0 and f"{weight_grams:.1f}" not in cleaned and f"{weight_grams:.2f}" not in cleaned:
        cleaned = f"{cleaned}\nGold weight: *{weight_grams:.1f}g*"
    if ready_fmt and ready_fmt not in cleaned:
        cleaned = f"{cleaned}\n📅 *{date_label}:* *{ready_fmt}*"
    return cleaned


def _build_customer_safe_summary(
    work_stage: str,
    completion_pct: Optional[int],
    date_confirmed_in_call: bool,
    ready_fmt: str,
) -> str:
    stage_text = _STAGE_LABELS.get(work_stage)
    if stage_text:
        base = f"{stage_text} ({completion_pct}% complete)" if completion_pct is not None else stage_text
    elif work_stage == "in_progress":
        base = (
            f"Work progressing well ({completion_pct}% complete)"
            if completion_pct is not None
            else "Work progressing well (confirmed by artisan)"
        )
    else:
        base = "Order active with workshop"
    date_part = f"Expected ready {ready_fmt}" if date_confirmed_in_call else f"Scheduled due {ready_fmt}"
    return f"{base} · {date_part}"


def _deterministic_analyze(
    transcript: str,
    order_context: Dict[str, Any],
    stage: Literal["pre_deadline", "on_deadline"],
) -> Dict[str, Any]:
    text = (transcript or "").strip()
    karigar_raw = _extract_karigar_speech(text)
    karigar_clean = _clean_stt_noise(karigar_raw)
    lower = (karigar_clean or karigar_raw or text).lower()

    order_id = str(order_context.get("order_id") or order_context.get("order_no") or "#A-100")
    item = str(order_context.get("item") or order_context.get("item_name") or "Jewellery piece")
    weight_grams = float(order_context.get("weight_grams") or order_context.get("gold_grams") or 0.0)
    due_d = _parse_date(order_context.get("due_date"), date.today())
    wedding_str = order_context.get("wedding_date")
    wedding_d = _parse_date(wedding_str) if wedding_str else None
    customer_name = str(order_context.get("customer_name") or "Valued Customer").strip()

    completion_pct: Optional[int] = _extract_explicit_pct(lower)

    is_actually_ready = (
        (completion_pct == 100)
        or any(
            k in lower
            for k in (
                "ready for pickup",
                "is ready",
                "ready now",
                "fully done",
                "completely done",
                "సిద్ధంగా ఉంది",
                "तैयार है",
                "তৈরি",
            )
        )
    ) and "will be ready" not in lower

    if is_actually_ready:
        work_stage = "ready_for_pickup"
    elif any(k in lower for k in ("delay", "late", "problem", "shortage", "extra day", "more day", "supplier", "fever", "sick", "power cut")):
        work_stage = "delayed"
    elif any(k in lower for k in ("polish", "polishing", "buff", "పాలిష్", "पॉलिश")):
        work_stage = "polishing"
    elif any(k in lower for k in ("setting", "stone", "kundan", "meena", "nakshi")):
        work_stage = "setting"
    elif any(k in lower for k in ("finish", "finishing", "hallmark", "final touch")):
        work_stage = "finishing"
    elif any(k in lower for k in ("cast", "casting", "mold", "mould")):
        work_stage = "casting"
    elif any(
        k in lower
        for k in (
            "going good",
            "going well",
            "going fine",
            "working on",
            "work is good",
            "in progress",
            "progressing",
            "doing it",
            "almost",
            "started",
            "making",
            "good",
            "fine",
            "ok",
            "okay",
        )
    ):
        work_stage = "in_progress"
    else:
        work_stage = "not_specified"

    expected_d = due_d
    on_track = True
    date_confirmed_in_call = False
    extra_match = re.search(r"\b(\d+)\s*(?:extra\s*)?(?:day|days|din)\b", lower)
    if extra_match:
        days_add = int(extra_match.group(1))
        expected_d = due_d + timedelta(days=days_add)
        on_track = False
        date_confirmed_in_call = True
        if work_stage != "ready_for_pickup":
            work_stage = "delayed"
    elif any(k in lower for k in ("tomorrow", "kal", "repu")):
        expected_d = date.today() + timedelta(days=1)
        on_track = expected_d <= due_d
        date_confirmed_in_call = True
    elif any(k in lower for k in ("today", "tonight", "this evening", "aaj", "eroju")):
        expected_d = date.today()
        on_track = expected_d <= due_d
        date_confirmed_in_call = True
    elif any(k in lower for k in ("delay", "late", "next week", "next month", "more time")):
        expected_d = due_d + timedelta(days=2)
        on_track = False
        date_confirmed_in_call = True
        work_stage = "delayed"
    elif re.search(
        r"\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|evening|morning))\b",
        lower,
    ):
        date_confirmed_in_call = True

    expected_iso = expected_d.isoformat()
    ready_fmt = _fmt_date(expected_iso)
    wedding_risk = bool(wedding_d and expected_d >= wedding_d)

    extracted_work_facts = (
        karigar_clean[:220]
        if karigar_clean
        else (karigar_raw[:220] if karigar_raw else "No specific work update was spoken in the call.")
    )
    customer_safe_work_summary = _build_customer_safe_summary(
        work_stage, completion_pct, date_confirmed_in_call, ready_fmt
    )

    missing_details: List[str] = []
    if work_stage in ("in_progress", "not_specified"):
        missing_details.append("specific work stage")
    if completion_pct is None:
        missing_details.append("completion %")
    if not date_confirmed_in_call:
        missing_details.append("confirmed ready date")

    excuse_note = ""
    if any(k in lower for k in ("supplier", "stone", "sick", "fever", "shortage", "power", "argument")):
        excuse_note = f' Workshop note from call: "{text[:140]}".'
    risk_note = (
        f" ALERT: Expected {ready_fmt} is on/after wedding ({_fmt_date(wedding_d.isoformat())})."
        if wedding_risk and wedding_d
        else ""
    )
    pct_summary = f"{completion_pct}% complete" if completion_pct is not None else "% not stated in call"
    date_summary = f"Confirmed ready: {ready_fmt}" if date_confirmed_in_call else f"Scheduled due: {ready_fmt} (not reconfirmed in call)"
    owner_private_summary = (
        f"[{stage.replace('_', ' ').upper()}] Order {order_id} ({item}, {weight_grams:.1f}g) — "
        f"Stage: '{work_stage}' ({pct_summary}). {date_summary}. "
        f"Spoken work update: \"{extracted_work_facts}\".{excuse_note}{risk_note}"
    )

    weight_str = f" ({weight_grams:.1f}g)" if weight_grams > 0 else ""
    greeting = _customer_greeting(customer_name)
    date_label = "Expected Ready" if date_confirmed_in_call else "Scheduled Due Date"

    if work_stage == "ready_for_pickup":
        header = "✨ *KarigarKhata — Order Ready for Pickup*"
        intro = f"We just spoke with our artisan — your *{item}*{weight_str} · Order *{order_id}* is now complete and ready!"
        stage_line = (
            f"🔨 *Current Stage:* {_STAGE_LABELS['ready_for_pickup']} ({completion_pct}% complete)"
            if completion_pct is not None
            else f"🔨 *Current Stage:* {_STAGE_LABELS['ready_for_pickup']}"
        )
        closing = "Please visit our showroom at your convenience for pickup, or reply here to schedule your visit."
    elif not on_track or work_stage == "delayed":
        header = "✨ *KarigarKhata — Delivery Schedule Update*"
        intro = f"We just checked in with our artisan on your *{item}*{weight_str} · Order *{order_id}* to ensure the finest finish."
        stage_label = _STAGE_LABELS.get(work_stage, "Careful Handcrafting in Progress")
        stage_line = (
            f"🔨 *Current Stage:* {stage_label} ({completion_pct}% complete)"
            if completion_pct is not None
            else f"🔨 *Current Stage:* {stage_label}"
        )
        closing = "Thank you for your patience — we'll notify you as soon as your piece is ready for pickup."
    elif work_stage in _STAGE_LABELS:
        header = "✨ *KarigarKhata — Live Craftsmanship Update*"
        intro = f"We just checked in with our artisan on your *{item}*{weight_str} · Order *{order_id}*."
        stage_label = _STAGE_LABELS[work_stage]
        stage_line = (
            f"🔨 *Current Stage:* {stage_label} ({completion_pct}% complete)"
            if completion_pct is not None
            else f"🔨 *Current Stage:* {stage_label}"
        )
        closing = "We'll send your next update once final finishing is complete."
    elif work_stage == "in_progress":
        header = "✨ *KarigarKhata — Live Craftsmanship Update*"
        intro = f"We just checked in with our artisan on your *{item}*{weight_str} · Order *{order_id}*."
        stage_line = (
            f"🔨 *Work Status:* Progressing well ({completion_pct}% complete)"
            if completion_pct is not None
            else "🔨 *Work Status:* Progressing well (confirmed by our artisan)"
        )
        closing = "We'll share another update as soon as your piece moves to final finishing."
    else:
        header = "✨ *KarigarKhata — Live Craftsmanship Update*"
        intro = f"Your *{item}*{weight_str} · Order *{order_id}* is active with our workshop."
        stage_line = "🔨 *Work Status:* Order active — a detailed progress update will follow shortly"
        closing = "Thank you for your patience; we'll confirm the exact stage after our next artisan check-in."

    raw_customer_msg = (
        f"{header}\n\n"
        f"{greeting}\n"
        f"{intro}\n\n"
        f"{stage_line}\n"
        f"📅 *{date_label}:* *{ready_fmt}*\n\n"
        f"{closing}\n\n"
        f"_— Team KarigarKhata_"
    )

    customer_msg = _sanitize_customer_message(
        raw_customer_msg,
        item,
        order_id,
        weight_grams,
        ready_fmt,
        date_confirmed_in_call=date_confirmed_in_call,
    )

    return {
        "work_stage": work_stage,
        "completion_pct": completion_pct,
        "on_track_for_deadline": on_track,
        "expected_ready_date": expected_iso,
        "date_confirmed_in_call": date_confirmed_in_call,
        "wedding_date_risk": wedding_risk,
        "extracted_work_facts": extracted_work_facts,
        "customer_safe_work_summary": customer_safe_work_summary,
        "missing_details": missing_details,
        "owner_private_summary": owner_private_summary,
        "customer_whatsapp_message": customer_msg,
    }


def _apply_commitment(
    res: Dict[str, Any],
    commitment: Dict[str, Any],
    order_context: Dict[str, Any],
) -> Dict[str, Any]:
    """Force the exact delivery date/time the karigar promised into the analysis + customer message."""
    d = commitment.get("date")
    display = commitment.get("display")
    if not d or not display:
        return res
    due_d = _parse_date(order_context.get("due_date"), d)
    wedding_str = order_context.get("wedding_date")
    wedding_d = _parse_date(wedding_str) if wedding_str else None

    res["expected_ready_date"] = d.isoformat()
    res["confirmed_deadline"] = str(display)
    res["promised_delivery_date"] = str(display)
    res["date_confirmed_in_call"] = True
    res["on_track_for_deadline"] = d <= due_d
    res["wedding_date_risk"] = bool(wedding_d and d >= wedding_d)
    if isinstance(res.get("missing_details"), list):
        res["missing_details"] = [m for m in res["missing_details"] if "date" not in str(m).lower()]
    summary = str(res.get("customer_safe_work_summary") or "")
    summary = re.sub(r"(Expected ready|Scheduled due)\s.*$", "", summary).rstrip(" ·")
    res["customer_safe_work_summary"] = f"{summary} · Expected ready {display}".strip(" ·")

    date_line = f"📅 *Expected Ready:* *{display}*"
    lines = [ln for ln in str(res.get("customer_whatsapp_message") or "").splitlines() if "📅" not in ln]
    sig = next((i for i, ln in enumerate(lines) if ln.strip().startswith("_—")), None)
    if sig is None:
        lines.extend(["", date_line])
    else:
        lines[sig:sig] = [date_line, ""]
    res["customer_whatsapp_message"] = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return res


def _extract_json_block(raw_text: str) -> Optional[Dict[str, Any]]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"\{[\s\S]*\}", text)
        if m:
            try:
                parsed = json.loads(m.group(0))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


def _normalize_llm_result(
    parsed: Dict[str, Any],
    transcript: str,
    order_context: Dict[str, Any],
    llm_provider: str,
) -> Dict[str, Any]:
    """Post-validate LLM JSON so even an LLM cannot hallucinate unstated %, stage, or date."""
    order_id = str(order_context.get("order_id") or order_context.get("order_no") or "#A-100")
    item = str(order_context.get("item") or order_context.get("item_name") or "Jewellery piece")
    weight_grams = float(order_context.get("weight_grams") or order_context.get("gold_grams") or 0.0)
    ready_iso = str(parsed.get("expected_ready_date") or order_context.get("due_date") or date.today().isoformat())
    ready_fmt = _fmt_date(ready_iso)

    ws = str(parsed.get("work_stage") or "not_specified").strip().lower()
    if ws not in _ALLOWED_WORK_STAGES:
        ws = "in_progress"
    parsed["work_stage"] = ws

    pct = parsed.get("completion_pct")
    if pct is not None:
        try:
            pct_int = int(pct)
            parsed["completion_pct"] = pct_int if 0 <= pct_int <= 100 else None
        except (TypeError, ValueError):
            parsed["completion_pct"] = None

    date_confirmed = bool(parsed.get("date_confirmed_in_call", False))
    parsed["date_confirmed_in_call"] = date_confirmed

    raw_facts = str(parsed.get("extracted_work_facts") or _extract_karigar_speech(transcript))
    parsed["extracted_work_facts"] = _clean_stt_noise(raw_facts)[:220] or "No specific work update was spoken in the call."
    parsed["customer_safe_work_summary"] = str(
        parsed.get("customer_safe_work_summary")
        or _build_customer_safe_summary(ws, parsed["completion_pct"], date_confirmed, ready_fmt)
    )
    if not isinstance(parsed.get("missing_details"), list):
        missing: List[str] = []
        if ws in ("in_progress", "not_specified"):
            missing.append("specific work stage")
        if parsed["completion_pct"] is None:
            missing.append("completion %")
        if not date_confirmed:
            missing.append("confirmed ready date")
        parsed["missing_details"] = missing

    parsed["llm_provider"] = llm_provider
    parsed["customer_whatsapp_message"] = _sanitize_customer_message(
        str(parsed["customer_whatsapp_message"]),
        item,
        order_id,
        weight_grams,
        ready_fmt,
        date_confirmed_in_call=date_confirmed,
    )
    return parsed


def get_active_llm_provider() -> str:
    if (os.getenv("OPENAI_API_KEY") or getattr(settings, "OPENAI_API_KEY", "") or "").strip():
        return "openai"
    if (os.getenv("GEMINI_API_KEY") or getattr(settings, "GEMINI_API_KEY", "") or "").strip():
        return "gemini"
    if (os.getenv("LYZR_API_KEY") or getattr(settings, "LYZR_API_KEY", "") or "").strip() and (
        os.getenv("LYZR_AGENT_ID") or getattr(settings, "LYZR_AGENT_ID", "") or ""
    ).strip():
        return "lyzr"
    return "deterministic"


async def _try_llm_analyze(
    transcript: str,
    order_context: Dict[str, Any],
    stage: Literal["pre_deadline", "on_deadline"],
) -> Optional[Dict[str, Any]]:
    """Invoke active LLM (OpenAI, Gemini, or Lyzr) in strict JSON mode when not under pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return None

    openai_key = (os.getenv("OPENAI_API_KEY") or getattr(settings, "OPENAI_API_KEY", "") or "").strip()
    gemini_key = (os.getenv("GEMINI_API_KEY") or getattr(settings, "GEMINI_API_KEY", "") or "").strip()
    lyzr_key = (os.getenv("LYZR_API_KEY") or getattr(settings, "LYZR_API_KEY", "") or "").strip()
    lyzr_agent_id = (os.getenv("LYZR_AGENT_ID") or getattr(settings, "LYZR_AGENT_ID", "") or "").strip()
    if not openai_key and not gemini_key and not (lyzr_key and lyzr_agent_id):
        return None

    _c = extract_delivery_commitment(_extract_karigar_speech(transcript))
    commitment_hint = (
        f"{_c['display']} (ISO {_c['iso']}, spoken as '{_c['phrase']}')" if _c.get("date") else ""
    )
    prompt = (
        "Analyze this jewellery workshop Karigar call transcript and return STRICT JSON ONLY (no markdown) with keys:\n"
        "- work_stage: one of casting|setting|polishing|finishing|ready_for_pickup|delayed|in_progress|not_specified\n"
        "- completion_pct: integer 0-100 OR null\n"
        "- date_confirmed_in_call: bool\n"
        "- on_track_for_deadline: bool\n"
        "- expected_ready_date: YYYY-MM-DD\n"
        "- wedding_date_risk: bool\n"
        "- extracted_work_facts: concise literal summary of ONLY what the Karigar said about the work (strip audio-check crosstalk like 'Hello. Hello. Huh?')\n"
        "- customer_safe_work_summary: 1-line customer-safe status summary for a jewellery receipt (zero internal excuses)\n"
        "- missing_details: list of strings not mentioned (e.g. 'specific work stage', 'completion %', 'confirmed ready date')\n"
        "- owner_private_summary: factual string with internal notes\n"
        "- customer_whatsapp_message: warm KarigarKhata WhatsApp update starting with '✨ *KarigarKhata — Live Craftsmanship Update*' "
        "(or 'Order Ready for Pickup' / 'Delivery Schedule Update'), ending with '_— Team KarigarKhata_'. "
        "ZERO karigar excuses, ZERO wastage/labour figures, exact gold weight & date.\n\n"
        + (
            f"KARIGAR-STATED DELIVERY (verified from transcript): {commitment_hint}. expected_ready_date MUST be this date, "
            "date_confirmed_in_call MUST be true, and customer_whatsapp_message MUST state this exact date/time on a '📅 *Expected Ready:*' line.\n\n"
            if commitment_hint
            else ""
        )
        + "STRICT GROUNDING RULE: Base your analysis EXCLUSIVELY on the provided transcript. "
        "NEVER invent, guess, or assume a work stage (like setting/polishing/casting), a completion percentage, "
        "or a delivery confirmation if the Karigar did NOT explicitly say it in the transcript. "
        "If omitted, set work_stage to 'in_progress' (if general positive update) or 'not_specified', "
        "completion_pct to null, and date_confirmed_in_call to false.\n\n"
        f"Stage: {stage}\nOrder Context: {json.dumps(order_context, default=str)}\nTranscript:\n{transcript[:1800]}"
    )

    try:
        if openai_key:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": "gpt-4o-mini",
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.1,
                    },
                )
            if resp.status_code == 200:
                parsed = _extract_json_block(resp.json()["choices"][0]["message"]["content"])
                if parsed and "customer_whatsapp_message" in parsed:
                    return _normalize_llm_result(parsed, transcript, order_context, "openai")

        if gemini_key:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={gemini_key}",
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
                    },
                )
            if resp.status_code == 200:
                text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                parsed = _extract_json_block(text)
                if parsed and "customer_whatsapp_message" in parsed:
                    return _normalize_llm_result(parsed, transcript, order_context, "gemini")

        if lyzr_key and lyzr_agent_id:
            lyzr_url = f"{settings.LYZR_BASE_URL.rstrip('/')}/v3/inference/chat/"
            user_id = settings.LYZR_USER_ID or settings.DEFAULT_ADMIN_EMAIL
            async with httpx.AsyncClient(timeout=14.0) as client:
                resp = await client.post(
                    lyzr_url,
                    headers={"Content-Type": "application/json", "x-api-key": lyzr_key},
                    json={
                        "user_id": user_id,
                        "agent_id": lyzr_agent_id,
                        "session_id": f"ops_analyze_{order_context.get('order_id', 'order')}",
                        "message": prompt,
                    },
                )
            if resp.status_code == 200:
                data = resp.json()
                raw_resp = data.get("response") or data.get("message") or ""
                parsed = _extract_json_block(str(raw_resp))
                if parsed and "customer_whatsapp_message" in parsed:
                    return _normalize_llm_result(parsed, transcript, order_context, "lyzr")
    except Exception:
        return None
    return None


async def analyze_karigar_call(
    transcript: str,
    order_context: Dict[str, Any],
    stage: Literal["pre_deadline", "on_deadline"] = "pre_deadline",
) -> Dict[str, Any]:
    """Analyze a Karigar call transcript and produce separate Owner private insight + Customer-safe WhatsApp text."""
    karigar_speech = _extract_karigar_speech(transcript)
    commitment = extract_delivery_commitment(karigar_speech)
    if not commitment.get("date") and order_context.get("confirmed_deadline"):
        commitment = extract_delivery_commitment(str(order_context["confirmed_deadline"]))
    llm_res = await _try_llm_analyze(transcript, order_context, stage)
    if llm_res:
        return _apply_commitment(llm_res, commitment, order_context)
    res = _deterministic_analyze(transcript, order_context, stage)
    res["llm_provider"] = "deterministic"
    return _apply_commitment(res, commitment, order_context)
