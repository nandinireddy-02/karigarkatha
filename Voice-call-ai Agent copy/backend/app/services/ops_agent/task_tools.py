from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from app.services.otp.sms_gateway import (
    SmsGatewayError,
    mask_phone,
    normalize_indian_phone,
    sms_gateway_client,
)
from app.services.ops_agent.audit_store import work_record_store
from app.services.ops_agent.whatsapp_client import whatsapp_client

SUPPORTED_LANGUAGES = (
    "English",
    "Telugu",
    "Hindi",
    "Bengali",
    "Tamil",
    "Marathi",
    "Gujarati",
    "Kannada",
)


def _norm_lang(language: Optional[str]) -> str:
    raw = (language or "English").strip().lower()
    mapping = {
        "en": "English",
        "english": "English",
        "te": "Telugu",
        "telugu": "Telugu",
        "hi": "Hindi",
        "hindi": "Hindi",
        "bn": "Bengali",
        "bengali": "Bengali",
        "ta": "Tamil",
        "tamil": "Tamil",
        "mr": "Marathi",
        "marathi": "Marathi",
        "gu": "Gujarati",
        "gujarati": "Gujarati",
        "kn": "Kannada",
        "kannada": "Kannada",
    }
    return mapping.get(raw, "English")


def _fmt_grams(val: Any) -> str:
    try:
        num = float(val or 0)
    except (TypeError, ValueError):
        num = 0.0
    return f"{num:.2f}g"


def _fmt_date(val: Optional[str]) -> str:
    if not val:
        return "soon"
    s = str(val).strip()
    try:
        if len(s) >= 10 and s[4] == "-" and s[7] == "-":
            d = datetime.strptime(s[:10], "%Y-%m-%d").date()
            return d.strftime("%d %b %Y")
    except ValueError:
        pass
    return s


def _parse_iso_date(val: Optional[str], fallback: Optional[date] = None) -> date:
    if val:
        s = str(val).strip()
        for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %b %Y", "%d %B %Y"):
            try:
                return datetime.strptime(s[:16], fmt).date()
            except ValueError:
                continue
    return fallback or date.today()


async def _dispatch_channel(
    phone: Optional[str],
    text: str,
    *,
    channel: str = "sms",
    send_live: bool = False,
) -> Dict[str, Any]:
    ch = (channel or "sms").strip().lower()
    if ch not in ("sms", "whatsapp", "both"):
        ch = "sms"

    if not send_live:
        masked = mask_phone(normalize_indian_phone(phone)) if phone and str(phone).strip() else "preview-only"
        return {
            "sent": False,
            "channel": ch,
            "delivery_mode": "preview",
            "status": "preview",
            "masked_phone": masked,
            "gateway_message_id": None,
            "message_id": None,
            "needs_24h_unlock": False,
            "sms_result": None,
            "whatsapp_result": None,
            "error": None,
        }

    if not phone or not str(phone).strip():
        return {
            "sent": False,
            "channel": ch,
            "delivery_mode": "error",
            "status": "failed",
            "masked_phone": "missing",
            "gateway_message_id": None,
            "message_id": None,
            "needs_24h_unlock": False,
            "sms_result": None,
            "whatsapp_result": None,
            "error": "Enter a valid 10-digit mobile number.",
        }

    try:
        normalized = normalize_indian_phone(str(phone))
    except ValueError as exc:
        return {
            "sent": False,
            "channel": ch,
            "delivery_mode": "error",
            "status": "failed",
            "masked_phone": "invalid",
            "gateway_message_id": None,
            "message_id": None,
            "needs_24h_unlock": False,
            "sms_result": None,
            "whatsapp_result": None,
            "error": str(exc),
        }

    masked = mask_phone(normalized)
    sms_res: Optional[Dict[str, Any]] = None
    wa_res: Optional[Dict[str, Any]] = None

    if ch in ("sms", "both"):
        try:
            res = await sms_gateway_client.send_sms(normalized, text)
            mode = res.get("delivery_mode", "android_sms_gateway")
            sms_res = {
                "ok": mode == "android_sms_gateway",
                "delivery_mode": mode,
                "status": "sent" if mode == "android_sms_gateway" else "console_fallback",
                "gateway_message_id": res.get("gateway_message_id"),
                "error": None,
            }
        except SmsGatewayError as exc:
            sms_res = {
                "ok": False,
                "delivery_mode": "android_sms_gateway",
                "status": "failed",
                "gateway_message_id": None,
                "error": exc.message,
            }

    if ch in ("whatsapp", "both"):
        wa_res = await whatsapp_client.send_text(normalized, text)

    if ch == "sms":
        assert sms_res is not None
        return {
            "sent": sms_res["status"] in ("sent", "console_fallback"),
            "channel": "sms",
            "delivery_mode": sms_res["delivery_mode"],
            "status": sms_res["status"],
            "masked_phone": masked,
            "gateway_message_id": sms_res.get("gateway_message_id"),
            "message_id": sms_res.get("gateway_message_id"),
            "needs_24h_unlock": False,
            "sms_result": sms_res,
            "whatsapp_result": None,
            "error": sms_res.get("error"),
        }

    if ch == "whatsapp":
        assert wa_res is not None
        return {
            "sent": bool(wa_res.get("ok")),
            "channel": "whatsapp",
            "delivery_mode": "meta_whatsapp_cloud",
            "status": "sent" if wa_res.get("ok") else "failed",
            "masked_phone": masked,
            "gateway_message_id": None,
            "message_id": wa_res.get("message_id"),
            "needs_24h_unlock": bool(wa_res.get("needs_24h_unlock")),
            "sms_result": None,
            "whatsapp_result": wa_res,
            "error": wa_res.get("error"),
        }

    sms_ok = bool(sms_res and sms_res["status"] in ("sent", "console_fallback"))
    wa_ok = bool(wa_res and wa_res.get("ok"))
    errors = [e for e in (sms_res.get("error") if sms_res else None, wa_res.get("error") if wa_res else None) if e]
    return {
        "sent": sms_ok or wa_ok,
        "channel": "both",
        "delivery_mode": "sms+whatsapp",
        "status": "sent" if (sms_ok and wa_ok) else ("partial" if (sms_ok or wa_ok) else "failed"),
        "masked_phone": masked,
        "gateway_message_id": sms_res.get("gateway_message_id") if sms_res else None,
        "message_id": (wa_res.get("message_id") if wa_res else None) or (sms_res.get("gateway_message_id") if sms_res else None),
        "needs_24h_unlock": bool(wa_res and wa_res.get("needs_24h_unlock")),
        "sms_result": sms_res,
        "whatsapp_result": wa_res,
        "error": " | ".join(errors) if errors else None,
    }


def _is_live(payload: Dict[str, Any]) -> bool:
    if "send_live" in payload:
        return bool(payload.get("send_live"))
    return bool(payload.get("send_real_sms", False))


# ---------------------------------------------------------------------------
# Task 1: karigar_deadline_reminder
# ---------------------------------------------------------------------------
def _build_karigar_reminder_sms(
    *,
    lang: str,
    karigar_name: str,
    order_no: str,
    item_name: str,
    gold_grams: float,
    due_date_str: str,
) -> str:
    first = (karigar_name or "Karigar").strip().split()[0]
    g = _fmt_grams(gold_grams)
    due = _fmt_date(due_date_str)
    templates = {
        "English": f"✨ *KarigarKhata — Karigar Work Update*\n\nNamaste {first}, order *{order_no}* ({item_name}, {g}) is due on *{due}*. Reply 1 if on time, or 2 with extra days needed.\n\n_— KarigarKhata Desk_",
        "Telugu": f"✨ *KarigarKhata — Karigar Work Update*\n\nనమస్తే {first} గారు, ఆర్డర్ *{order_no}* ({item_name}, {g}) గడువు *{due}*. సమయానికి సిద్ధమైతే 1, మరికొన్ని రోజులు కావాలంటే 2 అని రిప్లై ఇవ్వండి.\n\n_— KarigarKhata Desk_",
        "Hindi": f"✨ *KarigarKhata — Karigar Work Update*\n\nनमस्ते {first} जी, ऑर्डर *{order_no}* ({item_name}, {g}) की तारीख *{due}* है। समय पर हो तो 1 भेजें, या और दिन चाहिए तो 2 लिखकर भेजें।\n\n_— KarigarKhata Desk_",
        "Bengali": f"✨ *KarigarKhata — Karigar Work Update*\n\nনমস্কার {first}, অর্ডার *{order_no}* ({item_name}, {g}) জমার তারিখ *{due}*। ঠিক সময়ে হলে 1 লিখুন, আরও দিন লাগলে 2 লিখে জানান।\n\n_— KarigarKhata Desk_",
        "Tamil": f"✨ *KarigarKhata — Karigar Work Update*\n\nவணக்கம் {first}, ஆர்டர் *{order_no}* ({item_name}, {g}) கடைசி தேதி *{due}*. சரியான நேரத்தில் முடிந்தால் 1, கூடுதல் நாட்கள் தேவைப்பட்டால் 2 என பதிலளிக்கவும்.\n\n_— KarigarKhata Desk_",
        "Marathi": f"✨ *KarigarKhata — Karigar Work Update*\n\nनमस्कार {first}, ऑर्डर *{order_no}* ({item_name}, {g}) देण्याची तारीख *{due}* आहे. वेळेवर होणार असल्यास 1 पाठवा, किंवा जादा दिवस हवे असल्यास 2 कळवा.\n\n_— KarigarKhata Desk_",
        "Gujarati": f"✨ *KarigarKhata — Karigar Work Update*\n\nનમસ્તે {first}, ઓર્ડર *{order_no}* ({item_name}, {g}) ની તારીખ *{due}* છે. સમયસર હોય તો 1 મોકલો, વધુ દિવસ જોઈએ તો 2 લખીને જણાવો.\n\n_— KarigarKhata Desk_",
        "Kannada": f"✨ *KarigarKhata — Karigar Work Update*\n\nನಮಸ್ಕಾರ {first}, ಆರ್ಡರ್ *{order_no}* ({item_name}, {g}) ಕೊನೆಯ ದಿನಾಂಕ *{due}*. ಸಮಯಕ್ಕೆ ಸಿದ್ಧವಾದರೆ 1, ಹೆಚ್ಚುವರಿ ದಿನ ಬೇಕಾದರೆ 2 ಎಂದು ಕಳುಹಿಸಿ.\n\n_— KarigarKhata Desk_",
    }
    return templates.get(lang, templates["English"])


async def run_karigar_deadline_reminder(payload: Dict[str, Any]) -> Dict[str, Any]:
    lang = _norm_lang(payload.get("karigar_language") or payload.get("language"))
    karigar_name = str(payload.get("karigar_name") or "Karigar")
    order_no = str(payload.get("order_no") or "#A-100")
    item_name = str(payload.get("item_name") or "Jewellery piece")
    gold_grams = float(payload.get("gold_grams") or 0)
    due_date_str = str(payload.get("due_date") or "")
    phone = payload.get("karigar_phone") or payload.get("phone")
    channel = str(payload.get("channel") or "sms")
    send_live = _is_live(payload)

    sms_text = str(payload.get("custom_message") or "").strip() or _build_karigar_reminder_sms(
        lang=lang,
        karigar_name=karigar_name,
        order_no=order_no,
        item_name=item_name,
        gold_grams=gold_grams,
        due_date_str=due_date_str,
    )
    delivery = await _dispatch_channel(phone, sms_text, channel=channel, send_live=send_live)
    return {
        "task_type": "karigar_deadline_reminder",
        "target_role": "karigar",
        "order_no": order_no,
        "karigar_name": karigar_name,
        "language": lang,
        "channel": channel,
        "sms_text": sms_text,
        "delivery": delivery,
    }


# ---------------------------------------------------------------------------
# Task 2: customer_work_update
# ---------------------------------------------------------------------------
def _build_customer_update_text(
    *,
    shop_name: str,
    customer_name: str,
    order_no: str,
    item_name: str,
    update_type: str,
    expected_date_str: Optional[str],
    wedding_date_str: Optional[str],
) -> str:
    cust = (customer_name or "").strip()
    greeting = (
        "Namaste 🙏,"
        if not cust or cust.lower() in ("bridal customer", "valued customer", "customer")
        else f"Namaste {cust} garu 🙏,"
    )
    due_fmt = _fmt_date(expected_date_str)
    wedding_note = f" (for wedding on {_fmt_date(wedding_date_str)})" if wedding_date_str else ""
    if update_type == "ready_for_pickup":
        return (
            f"✨ *KarigarKhata — Order Ready for Pickup*\n\n"
            f"{greeting}\n"
            f"Great news! Our artisan has completed your *{item_name}* · Order *{order_no}*{wedding_note}.\n\n"
            f"🔨 *Current Stage:* Ready for Showroom Pickup (100% complete)\n"
            f"📅 *Expected Ready:* *{due_fmt}*\n\n"
            f"Please visit our showroom at your convenience.\n\n"
            f"_— Team KarigarKhata_"
        )
    if update_type == "deadline_update":
        return (
            f"✨ *KarigarKhata — Delivery Schedule Update*\n\n"
            f"{greeting}\n"
            f"We just checked in with our artisan on your *{item_name}* · Order *{order_no}*{wedding_note}.\n\n"
            f"🔨 *Current Stage:* Careful Handcrafting in Progress\n"
            f"📅 *Expected Ready:* *{due_fmt}*\n\n"
            f"Thank you for your patience — we'll notify you as soon as it is ready.\n\n"
            f"_— Team KarigarKhata_"
        )
    return (
        f"✨ *KarigarKhata — Live Craftsmanship Update*\n\n"
        f"{greeting}\n"
        f"We just checked in with our artisan on your *{item_name}* · Order *{order_no}*{wedding_note}.\n\n"
        f"🔨 *Current Stage:* Crafting in Progress\n"
        f"📅 *Expected Ready:* *{due_fmt}*\n\n"
        f"We'll send your next update once final finishing is complete.\n\n"
        f"_— Team KarigarKhata_"
    )


async def run_customer_work_update(payload: Dict[str, Any]) -> Dict[str, Any]:
    shop_name = str(payload.get("shop_name") or "KarigarKhata Jewellers")
    customer_name = str(payload.get("customer_name") or "Customer")
    order_no = str(payload.get("order_no") or "#A-100")
    item_name = str(payload.get("item_name") or "Jewellery piece")
    update_type = str(payload.get("update_type") or "progress")
    expected_date_str = payload.get("expected_date") or payload.get("due_date")
    wedding_date_str = payload.get("wedding_date")
    customer_phone = payload.get("customer_phone")
    channel = str(payload.get("channel") or "sms")
    send_live = _is_live(payload)

    message_text = str(payload.get("custom_message") or "").strip() or _build_customer_update_text(
        shop_name=shop_name,
        customer_name=customer_name,
        order_no=order_no,
        item_name=item_name,
        update_type=update_type,
        expected_date_str=expected_date_str,
        wedding_date_str=wedding_date_str,
    )
    delivery = await _dispatch_channel(customer_phone, message_text, channel=channel, send_live=send_live)
    wa_digits = re.sub(r"\D+", "", str(customer_phone or ""))
    if len(wa_digits) == 10:
        wa_digits = f"91{wa_digits}"
    whatsapp_url = f"https://wa.me/{wa_digits}?text={quote(message_text)}" if wa_digits else f"https://wa.me/?text={quote(message_text)}"

    return {
        "task_type": "customer_work_update",
        "target_role": "customer",
        "order_no": order_no,
        "customer_name": customer_name,
        "update_type": update_type,
        "channel": channel,
        "sms_text": message_text,
        "whatsapp_share_text": message_text,
        "whatsapp_url": whatsapp_url,
        "delivery": delivery,
    }


# ---------------------------------------------------------------------------
# Task 3: sync_deadline_notify_both (Priority Dual-Notify Task)
# ---------------------------------------------------------------------------
async def run_sync_deadline_notify_both(payload: Dict[str, Any]) -> Dict[str, Any]:
    k_payload = {**payload}
    if payload.get("karigar_custom_message"):
        k_payload["custom_message"] = payload["karigar_custom_message"]
    karigar_res = await run_karigar_deadline_reminder(k_payload)

    c_payload = {
        **payload,
        "update_type": payload.get("update_type") or "deadline_update",
        "expected_date": payload.get("expected_date") or payload.get("due_date"),
    }
    if payload.get("customer_custom_message"):
        c_payload["custom_message"] = payload["customer_custom_message"]
    customer_res = await run_customer_work_update(c_payload)
    return {
        "task_type": "sync_deadline_notify_both",
        "order_no": karigar_res["order_no"],
        "karigar_notification": karigar_res,
        "customer_notification": customer_res,
        "both_dispatched": bool(
            karigar_res["delivery"]["sent"] and customer_res["delivery"]["sent"]
        ),
    }


# ---------------------------------------------------------------------------
# Task 4: karigar_reply_parse
# ---------------------------------------------------------------------------
def run_karigar_reply_parse(payload: Dict[str, Any]) -> Dict[str, Any]:
    reply_text = str(payload.get("reply_text") or "").strip()
    lower = reply_text.lower()
    base_due = _parse_iso_date(payload.get("due_date"), date.today())
    wedding_str = payload.get("wedding_date")
    wedding_d = _parse_iso_date(wedding_str) if wedding_str else None
    order_no = str(payload.get("order_no") or "#A-100")

    intent = "unknown"
    extra_days = 0
    expected = base_due

    # 1. Explicit ISO or DD/MM/YYYY or DD Mon date in reply
    iso_match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", reply_text)
    slash_match = re.search(r"\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b", reply_text)
    dmy_mon_match = re.search(
        r"\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?)\b",
        lower,
    )

    if iso_match:
        expected = datetime.strptime(iso_match.group(1), "%Y-%m-%d").date()
        extra_days = (expected - base_due).days
        intent = "new_date"
    elif slash_match:
        raw_d = slash_match.group(1).replace("-", "/")
        for fmt in ("%d/%m/%Y", "%d/%m/%y"):
            try:
                expected = datetime.strptime(raw_d, fmt).date()
                extra_days = (expected - base_due).days
                intent = "new_date"
                break
            except ValueError:
                continue
    elif dmy_mon_match:
        tok = dmy_mon_match.group(1).title()
        if not re.search(r"\d{4}", tok):
            tok = f"{tok} {base_due.year}"
        for fmt in ("%d %b %Y", "%d %B %Y"):
            try:
                expected = datetime.strptime(tok, fmt).date()
                extra_days = (expected - base_due).days
                intent = "new_date"
                break
            except ValueError:
                continue
    elif re.search(r"\b(\d+)\s*(?:day|days|din|रोज|రోజులు)\b", lower):
        m = re.search(r"\b(\d+)\s*(?:day|days|din|रोज|రోజులు)\b", lower)
        extra_days = int(m.group(1)) if m else 2
        expected = base_due + timedelta(days=extra_days)
        intent = "more_days"
    elif re.fullmatch(r"1|ok|okay|yes|ready|done|on\s*time|theek|thik|సరే|ठीक|হ্যাঁ", lower):
        intent = "on_time"
        expected = base_due
    elif re.fullmatch(r"2|delay|late|more\s*days|need\s*more\s*days", lower) or "more day" in lower:
        intent = "more_days"
        extra_days = int(payload.get("default_extra_days") or 2)
        expected = base_due + timedelta(days=extra_days)
    elif "tomorrow" in lower or "kal" in lower or "repu" in lower:
        intent = "new_date"
        expected = date.today() + timedelta(days=1)
        extra_days = (expected - base_due).days

    wedding_risk = False
    owner_warning = None
    if wedding_d is not None:
        days_buffer = (wedding_d - expected).days
        if days_buffer <= 2:
            wedding_risk = True
            if days_buffer < 0:
                owner_warning = (
                    f"HIGH PRIORITY: Order {order_no} expected {_fmt_date(expected.isoformat())} "
                    f"is {-days_buffer} day(s) AFTER wedding date {_fmt_date(wedding_d.isoformat())}."
                )
            elif days_buffer == 0:
                owner_warning = (
                    f"HIGH PRIORITY: Order {order_no} expected {_fmt_date(expected.isoformat())} "
                    f"arrives ON the wedding day ({_fmt_date(wedding_d.isoformat())}) with zero buffer."
                )
            else:
                owner_warning = (
                    f"HIGH PRIORITY: Order {order_no} expected {_fmt_date(expected.isoformat())} "
                    f"leaves only {days_buffer} day(s) before wedding ({_fmt_date(wedding_d.isoformat())})."
                )

    return {
        "task_type": "karigar_reply_parse",
        "order_no": order_no,
        "raw_reply": reply_text,
        "intent": intent,
        "extra_days": extra_days,
        "expected_date": expected.isoformat(),
        "expected_date_formatted": _fmt_date(expected.isoformat()),
        "wedding_date": wedding_d.isoformat() if wedding_d else None,
        "wedding_date_risk": wedding_risk,
        "owner_warning": owner_warning,
    }


# ---------------------------------------------------------------------------
# Task 5: wastage_check_notify
# ---------------------------------------------------------------------------
async def run_wastage_check_notify(payload: Dict[str, Any]) -> Dict[str, Any]:
    issued = float(payload.get("issued_grams") or 0.0)
    piece = float(payload.get("piece_grams") or 0.0)
    scrap = float(payload.get("scrap_grams") or 0.0)
    agreed_pct = float(payload.get("agreed_wastage_pct") or 0.0)
    hist_avg = payload.get("historical_avg_pct")
    hist_avg_f = float(hist_avg) if hist_avg is not None and str(hist_avg) != "" else None

    lang = _norm_lang(payload.get("karigar_language") or payload.get("language"))
    karigar_name = str(payload.get("karigar_name") or "Karigar")
    order_no = str(payload.get("order_no") or "#A-100")
    phone = payload.get("karigar_phone") or payload.get("phone")
    channel = str(payload.get("channel") or "sms")
    send_live = _is_live(payload)

    loss_grams = round(issued - (piece + scrap), 3)
    allowed_grams = round((issued * agreed_pct) / 100.0, 3)
    excess_grams = round(max(0.0, loss_grams - allowed_grams), 3)
    actual_pct = round((loss_grams / issued) * 100.0, 2) if issued > 0 else 0.0
    verdict = "clean" if loss_grams <= allowed_grams else "flagged"

    hist_note = (
        f" Past average: {hist_avg_f:.2f}%." if hist_avg_f is not None else ""
    )
    if verdict == "clean":
        owner_explanation = (
            f"Order {order_no} closed CLEAN. Issued {issued:.2f}g, returned {piece:.2f}g piece + {scrap:.2f}g scrap. "
            f"Real loss {loss_grams:.2f}g ({actual_pct:.2f}%) is within agreed {agreed_pct:.2f}% ({allowed_grams:.2f}g).{hist_note}"
        )
    else:
        owner_explanation = (
            f"Order {order_no} FLAGGED for extra loss of {excess_grams:.2f}g. Issued {issued:.2f}g, returned {piece:.2f}g + {scrap:.2f}g. "
            f"Real loss {loss_grams:.2f}g ({actual_pct:.2f}%) exceeds agreed {agreed_pct:.2f}% ({allowed_grams:.2f}g).{hist_note}"
        )

    first = karigar_name.strip().split()[0]
    if verdict == "clean":
        karigar_sms_map = {
            "English": f"KarigarKhata: {first}, order {order_no} closed CLEAN. Loss {loss_grams:.2f}g is within allowed {allowed_grams:.2f}g ({agreed_pct:.2f}%).",
            "Telugu": f"KarigarKhata: {first} గారు, ఆర్డర్ {order_no} సరిగ్గా పూర్తయింది. తరుగు {loss_grams:.2f}g అనుమతించిన {allowed_grams:.2f}g ({agreed_pct:.2f}%) లోపు ఉంది.",
            "Hindi": f"KarigarKhata: {first} जी, ऑर्डर {order_no} सही बंद हुआ। लॉस {loss_grams:.2f}g तय सीमा {allowed_grams:.2f}g ({agreed_pct:.2f}%) के अंदर है।",
            "Bengali": f"KarigarKhata: {first}, অর্ডার {order_no} ঠিকঠাক জমা হয়েছে। ঘাটতি {loss_grams:.2f}g অনুমোদিত {allowed_grams:.2f}g ({agreed_pct:.2f}%)-এর মধ্যে আছে।",
        }
    else:
        karigar_sms_map = {
            "English": f"KarigarKhata: {first}, order {order_no} flagged: loss {loss_grams:.2f}g vs allowed {allowed_grams:.2f}g. Extra {excess_grams:.2f}g remains in your gold balance.",
            "Telugu": f"KarigarKhata: {first} గారు, ఆర్డర్ {order_no} లో తరుగు {loss_grams:.2f}g (అనుమతి {allowed_grams:.2f}g). అదనపు {excess_grams:.2f}g మీ బంగారం బ్యాలెన్స్‌లో ఉంటుంది.",
            "Hindi": f"KarigarKhata: {first} जी, ऑर्डर {order_no} में लॉस {loss_grams:.2f}g रहा (तय सीमा {allowed_grams:.2f}g)। अतिरिक्त {excess_grams:.2f}g आपके गोल्ड बैलेंस में रहेगा।",
            "Bengali": f"KarigarKhata: {first}, অর্ডার {order_no}-এ ঘাটতি {loss_grams:.2f}g (অনুমোদিত {allowed_grams:.2f}g)। অতিরিক্ত {excess_grams:.2f}g আপনার সোনার ব্যালেন্সে থাকবে।",
        }

    karigar_explanation = karigar_sms_map.get(lang, karigar_sms_map["English"])
    delivery = await _dispatch_channel(phone, karigar_explanation, channel=channel, send_live=send_live)

    return {
        "task_type": "wastage_check_notify",
        "order_no": order_no,
        "karigar_name": karigar_name,
        "language": lang,
        "issued_grams": round(issued, 3),
        "piece_grams": round(piece, 3),
        "scrap_grams": round(scrap, 3),
        "loss_grams": loss_grams,
        "allowed_grams": allowed_grams,
        "excess_grams": excess_grams,
        "actual_wastage_pct": actual_pct,
        "agreed_wastage_pct": agreed_pct,
        "historical_avg_pct": hist_avg_f,
        "verdict": verdict,
        "owner_explanation": owner_explanation,
        "karigar_explanation": karigar_explanation,
        "delivery": delivery,
    }


# ---------------------------------------------------------------------------
# Task 6: settlement_draft_notify
# ---------------------------------------------------------------------------
async def run_settlement_draft_notify(payload: Dict[str, Any]) -> Dict[str, Any]:
    karigar_name = str(payload.get("karigar_name") or "Karigar")
    period = str(payload.get("period") or datetime.now().strftime("%B %Y"))
    opening_gold = round(float(payload.get("opening_gold") or 0.0), 3)
    given_gold = round(float(payload.get("given_gold") or 0.0), 3)
    returned_gold = round(float(payload.get("returned_gold") or 0.0), 3)
    closing_gold = round(
        float(payload.get("closing_gold"))
        if payload.get("closing_gold") is not None
        else (opening_gold + given_gold - returned_gold),
        3,
    )
    piece_grams = round(float(payload.get("piece_grams") or 0.0), 3)
    labour_per_gram = float(payload.get("labour_per_gram") or 0.0)
    labour_due = round(
        float(payload.get("labour_due"))
        if payload.get("labour_due") is not None
        else (piece_grams * labour_per_gram),
        2,
    )
    adjustments = round(float(payload.get("adjustments") or 0.0), 2)
    net_money_due = round(labour_due + adjustments, 2)
    flagged_excluded_grams = round(float(payload.get("flagged_excluded_grams") or 0.0), 3)

    lang = _norm_lang(payload.get("karigar_language") or payload.get("language"))
    phone = payload.get("karigar_phone") or payload.get("phone")
    channel = str(payload.get("channel") or "sms")
    send_live = _is_live(payload)
    first = karigar_name.strip().split()[0]

    sms_map = {
        "English": f"KarigarKhata {period} Draft for {first}: Gold balance {closing_gold:.2f}g, Piece weight {piece_grams:.2f}g, Net pay ₹{net_money_due:,.0f}. Reply OK or verify OTP to approve.",
        "Telugu": f"KarigarKhata {period} బిల్లు ({first}): బంగారం బ్యాలెన్స్ {closing_gold:.2f}g, బరువు {piece_grams:.2f}g, చెల్లించాల్సిన మొత్తం ₹{net_money_due:,.0f}. ఆమోదించడానికి OTP చెప్పండి.",
        "Hindi": f"KarigarKhata {period} बिल ({first}): गोल्ड बैलेंस {closing_gold:.2f}g, पीस वजन {piece_grams:.2f}g, कुल भुगतान ₹{net_money_due:,.0f}। मंजूरी के लिए OTP सत्यापित करें।",
        "Bengali": f"KarigarKhata {period} হিসাব ({first}): সোনার ব্যালেন্স {closing_gold:.2f}g, ওজন {piece_grams:.2f}g, মোট প্রাপ্য ₹{net_money_due:,.0f}। অনুমোদনের জন্য OTP দিন।",
    }
    sms_text = sms_map.get(lang, sms_map["English"])
    delivery = await _dispatch_channel(phone, sms_text, channel=channel, send_live=send_live)

    return {
        "task_type": "settlement_draft_notify",
        "karigar_name": karigar_name,
        "period": period,
        "opening_gold": opening_gold,
        "given_gold": given_gold,
        "returned_gold": returned_gold,
        "closing_gold": closing_gold,
        "piece_grams": piece_grams,
        "labour_per_gram": labour_per_gram,
        "labour_due": labour_due,
        "adjustments": adjustments,
        "net_money_due": net_money_due,
        "flagged_excluded_grams": flagged_excluded_grams,
        "status": "draft_pending_approval",
        "sms_text": sms_text,
        "delivery": delivery,
    }


# ---------------------------------------------------------------------------
# Task 7: work_record_guard
# ---------------------------------------------------------------------------
def run_work_record_guard(payload: Dict[str, Any]) -> Dict[str, Any]:
    action = str(payload.get("action") or "get").lower()
    karigar_id = str(payload.get("karigar_id") or "").strip()
    if not karigar_id:
        return {"allowed": False, "status_code": 400, "detail": "karigar_id is required."}

    if action == "upsert":
        rec = work_record_store.upsert(
            karigar_id,
            {
                "karigar_name": payload.get("karigar_name") or karigar_id,
                "jobs_done": int(payload.get("jobs_done") or 0),
                "on_time_pct": float(payload.get("on_time_pct") or 100.0),
                "avg_wastage_pct": float(payload.get("avg_wastage_pct") or 0.0),
                "flags": int(payload.get("flags") or 0),
                "notes": str(payload.get("notes") or ""),
            },
        )
        return {"allowed": True, "status_code": 200, "record": rec}

    if action == "grant_consent":
        rec = work_record_store.set_consent(
            karigar_id,
            consent_granted=bool(payload.get("consent_granted", True)),
            verification_token=payload.get("verification_token"),
            masked_phone=payload.get("masked_phone"),
        )
        return {"allowed": True, "status_code": 200, "record": rec}

    rec = work_record_store.get(karigar_id)
    if not rec:
        rec = work_record_store.upsert(karigar_id, {"karigar_name": payload.get("karigar_name") or karigar_id})

    if action == "share":
        if not rec.get("consent_granted"):
            return {
                "allowed": False,
                "status_code": 403,
                "detail": "Karigar consent is required before sharing or exporting work record.",
                "record": rec,
            }
        return {
            "allowed": True,
            "status_code": 200,
            "record": rec,
            "share_summary": (
                f"Verified KarigarKhata Work Record for {rec['karigar_name']}: "
                f"{rec['jobs_done']} jobs done, {rec['on_time_pct']:.0f}% on-time, "
                f"{rec['avg_wastage_pct']:.1f}% avg loss, {rec['flags']} flag(s). "
                f"Consent verified at {rec.get('consent_verified_at')}."
            ),
        }

    return {"allowed": True, "status_code": 200, "record": rec}


# ---------------------------------------------------------------------------
# Task 8: translate_digit_safe (Text-Only, Self-Contained)
# ---------------------------------------------------------------------------
_DIGIT_TOKEN_RE = re.compile(
    r"(?:#[A-Za-z]+-\d+|₹\s*[\d,]+(?:\.\d+)?|\d+(?:[.,]\d+)?\s*(?:g|grams|kg|%|days?|hrs?)|\d+(?:\.\d+)?)"
)

_PHRASE_TRANSLATIONS: Dict[str, Dict[str, str]] = {
    "Telugu": {
        "order": "ఆర్డర్",
        "gold": "బంగారం",
        "due": "గడువు",
        "tomorrow": "రేపు",
        "ready": "సిద్ధంగా ఉంది",
        "please": "దయచేసి",
        "thank you": "ధన్యవాదాలు",
        "balance": "బ్యాలెన్స్",
        "loss": "తరుగు",
        "approved": "ఆమోదించబడింది",
    },
    "Hindi": {
        "order": "ऑर्डर",
        "gold": "सोना",
        "due": "तारीख",
        "tomorrow": "कल",
        "ready": "तैयार है",
        "please": "कृपया",
        "thank you": "धन्यवाद",
        "balance": "बैलेंस",
        "loss": "लॉस",
        "approved": "मंजूर",
    },
    "Bengali": {
        "order": "অর্ডার",
        "gold": "সোনা",
        "due": "জমার তারিখ",
        "tomorrow": "আগামীকাল",
        "ready": "তৈরি",
        "please": "দয়া করে",
        "thank you": "ধন্যবাদ",
        "balance": "ব্যালেন্স",
        "loss": "ঘাটতি",
        "approved": "অনুমোদিত",
    },
    "Tamil": {
        "order": "ஆர்டர்",
        "gold": "தங்கம்",
        "due": "கடைசி தேதி",
        "tomorrow": "நாளை",
        "ready": "தயாராக உள்ளது",
        "please": "தயவுசெய்து",
        "thank you": "நன்றி",
        "balance": "இருப்பு",
        "loss": "இழப்பு",
        "approved": "அங்கீகரிக்கப்பட்டது",
    },
    "Marathi": {
        "order": "ऑर्डर",
        "gold": "सोने",
        "due": "तारीख",
        "tomorrow": "उद्या",
        "ready": "तयार आहे",
        "please": "कृपया",
        "thank you": "धन्यवाद",
        "balance": "शिल्लक",
        "loss": "घट",
        "approved": "मंजूर",
    },
    "Gujarati": {
        "order": "ઓર્ડર",
        "gold": "સોનું",
        "due": "તારીખ",
        "tomorrow": "આવતીકાલે",
        "ready": "તૈયાર છે",
        "please": "કૃપા કરીને",
        "thank you": "આભાર",
        "balance": "બેલેન્સ",
        "loss": "ઘટ",
        "approved": "મંજૂર",
    },
    "Kannada": {
        "order": "ಆರ್ಡರ್",
        "gold": "ಚಿನ್ನ",
        "due": "ಕೊನೆಯ ದಿನಾಂಕ",
        "tomorrow": "ನಾಳೆ",
        "ready": "ಸಿದ್ಧವಾಗಿದೆ",
        "please": "ದಯವಿಟ್ಟು",
        "thank you": "ಧನ್ಯವಾದಗಳು",
        "balance": "ಬ್ಯಾಲೆನ್ಸ್",
        "loss": "ನಷ್ಟ",
        "approved": "ಅನುಮೋದಿಸಲಾಗಿದೆ",
    },
}

_LANG_PREFIX = {
    "English": "English",
    "Telugu": "తెలుగు",
    "Hindi": "हिन्दी",
    "Bengali": "বাংলা",
    "Tamil": "தமிழ்",
    "Marathi": "मराठी",
    "Gujarati": "ગુજરાતી",
    "Kannada": "ಕನ್ನಡ",
}


def _extract_numeric_tokens(text: str) -> List[str]:
    return [m.group(0).strip() for m in _DIGIT_TOKEN_RE.finditer(text or "")]


def _enforce_digit_guard(source_text: str, translated_text: str) -> Tuple[str, bool]:
    tokens = _extract_numeric_tokens(source_text)
    missing = [tok for tok in tokens if tok not in translated_text]
    if missing:
        repaired = f"{translated_text.strip()} [{' | '.join(missing)}]".strip()
        return repaired, True
    return translated_text, False


def run_translate_digit_safe(payload: Dict[str, Any]) -> Dict[str, Any]:
    text = str(payload.get("text") or "").strip()
    source_lang = _norm_lang(payload.get("source_language") or "English")
    target_lang = _norm_lang(payload.get("target_language") or "English")

    if not text:
        return {
            "task_type": "translate_digit_safe",
            "source_language": source_lang,
            "target_language": target_lang,
            "source_text": "",
            "translated_text": "",
            "preserved_tokens": [],
            "digit_guard_applied": False,
        }

    preserved_tokens = _extract_numeric_tokens(text)

    if target_lang == source_lang:
        translated = text
    elif target_lang == "English":
        translated = text
        # Reverse common regional keywords back to English if present
        for lang_dict in _PHRASE_TRANSLATIONS.values():
            for en_word, reg_word in lang_dict.items():
                translated = translated.replace(reg_word, en_word)
    else:
        # Deterministic digit-preserving translation: mask numeric tokens first
        placeholders: Dict[str, str] = {}
        masked = text
        for idx, tok in enumerate(preserved_tokens):
            key = f"__NUM_{idx}__"
            placeholders[key] = tok
            masked = masked.replace(tok, key, 1)

        glossary = _PHRASE_TRANSLATIONS.get(target_lang, {})
        converted = masked
        for en_word, reg_word in sorted(glossary.items(), key=lambda kv: -len(kv[0])):
            converted = re.sub(rf"\b{re.escape(en_word)}\b", reg_word, converted, flags=re.IGNORECASE)

        for key, tok in placeholders.items():
            converted = converted.replace(key, tok)

        label = _LANG_PREFIX.get(target_lang, target_lang)
        translated = f"[{label}] {converted}"

    final_text, guard_repaired = _enforce_digit_guard(text, translated)
    return {
        "task_type": "translate_digit_safe",
        "source_language": source_lang,
        "target_language": target_lang,
        "source_text": text,
        "translated_text": final_text,
        "preserved_tokens": preserved_tokens,
        "digit_guard_applied": True,
        "digit_guard_repaired": guard_repaired,
    }
