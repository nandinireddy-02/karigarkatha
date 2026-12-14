"""Extract the exact delivery date/time a karigar promises on a call (multilingual)."""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Dict, List, Optional, Tuple

_MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4,
    "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9, "oct": 10, "october": 10, "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}
_MON_RE = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"

_WEEKDAYS = {
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6,
    "somvar": 0, "mangalvar": 1, "budhvar": 2, "guruvar": 3, "shukravar": 4, "shanivar": 5, "ravivar": 6,
    "సోమవారం": 0, "మంగళవారం": 1, "బుధవారం": 2, "గురువారం": 3, "శుక్రవారం": 4, "శనివారం": 5, "ఆదివారం": 6,
    "सोमवार": 0, "मंगलवार": 1, "बुधवार": 2, "गुरुवार": 3, "शुक्रवार": 4, "शनिवार": 5, "रविवार": 6,
}

# phrase -> day offset (longest first so "day after tomorrow" beats "tomorrow")
_RELATIVE: List[Tuple[str, int]] = sorted(
    [
        ("day after tomorrow", 2), ("dayafter tomorrow", 2), ("the day after", 2),
        ("tomorrow", 1), ("tmrw", 1), ("tommorow", 1), ("today", 0), ("tonight", 0), ("this evening", 0),
        ("ellundi", 2), ("repu", 1), ("eroju", 0), ("parso", 2), ("kal", 1), ("aaj", 0),
        ("ఎల్లుండి", 2), ("రేపు", 1), ("ఈరోజు", 0), ("ఇవాళ", 0),
        ("परसों", 2), ("कल", 1), ("आज", 0),
        ("পরশু", 2), ("আগামীকাল", 1), ("কাল", 1), ("আজ", 0),
    ],
    key=lambda t: -len(t[0]),
)

_TIME_RE = re.compile(
    r"(?:\b(?:at|by|around|before|till|until)\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|baje|bje|గంటలకు|बजे|টায়)(?![A-Za-z])",
    re.IGNORECASE,
)
_TIME_BARE_RE = re.compile(r"\b(?:at|by|around|before)\s+(\d{1,2})(?::(\d{2}))?\b", re.IGNORECASE)
_DAYPART = [
    (r"evening|shaam|సాయంత్రం|शाम|সন্ধ্যা", "evening"),
    (r"morning|subah|ఉదయం|सुबह|সকাল", "morning"),
    (r"afternoon|మధ్యాహ్నం|दोपहर|দুপুর", "afternoon"),
    (r"night|tonight|రాత్రి|रात|রাত", "night"),
]


def _fmt_date(d: date) -> str:
    return f"{d.day} {d.strftime('%b %Y')}"


def _time_label(text: str) -> Optional[str]:
    m = _TIME_RE.search(text)
    label: Optional[str] = None
    if m:
        hh, mm, suf = int(m.group(1)), m.group(2), m.group(3).lower().replace(".", "")
        if 1 <= hh <= 12 or (hh <= 23 and suf in ("am", "pm")):
            mer = suf.upper() if suf in ("am", "pm") else None
            label = f"{hh}:{mm}" if mm else f"{hh}"
            label = f"{label} {mer}" if mer else label
    part = None
    for pat, name in _DAYPART:
        if re.search(pat, text, re.IGNORECASE):
            part = name
            break
    if label and not re.search(r"[ap]m$", label, re.IGNORECASE):
        if part in ("evening", "night", "afternoon"):
            label += " PM"
        elif part == "morning":
            label += " AM"
    if label is None:
        mb = _TIME_BARE_RE.search(text)
        if mb and 1 <= int(mb.group(1)) <= 12:
            label = f"{int(mb.group(1))}:{mb.group(2)}" if mb.group(2) else str(int(mb.group(1)))
            if part == "evening" or part == "night" or part == "afternoon":
                label += " PM"
            elif part == "morning":
                label += " AM"
    if label and part and part not in label.lower():
        return f"{part} {label}"
    return label or part


def _resolve_explicit(text: str, today: date) -> Optional[Tuple[date, str]]:
    # ISO 2026-12-18
    m = re.search(r"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", text)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3))), m.group(0)
        except ValueError:
            pass
    # 18th December [2026] / 18 Dec
    m = re.search(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:of\s+)?({_MON_RE})\b\.?(?:,?\s*(20\d{{2}}))?", text, re.IGNORECASE)
    if not m:
        # December 18th [2026]
        m2 = re.search(rf"\b({_MON_RE})\b\.?\s*(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s*(20\d{{2}}))?", text, re.IGNORECASE)
        if m2:
            day, mon, yr = int(m2.group(2)), m2.group(1), m2.group(3)
            m = m2
        else:
            m = None
    else:
        day, mon, yr = int(m.group(1)), m.group(2), m.group(3)
    if m:
        month = _MONTHS[mon.lower().rstrip(".")[:9] if mon.lower() in _MONTHS else mon.lower()[:3]]
        year = int(yr) if yr else today.year
        try:
            d = date(year, month, day)
        except ValueError:
            return None
        if not yr and d < today - timedelta(days=30):
            d = date(year + 1, month, day)
        return d, m.group(0)
    # 18/12[/2026] or 18-12
    m = re.search(r"\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b", text)
    if m:
        day, month = int(m.group(1)), int(m.group(2))
        yr = m.group(3)
        year = (int(yr) + 2000 if yr and len(yr) == 2 else int(yr)) if yr else today.year
        try:
            return date(year, month, day), m.group(0)
        except ValueError:
            return None
    return None


def _resolve_relative(text: str, today: date) -> Optional[Tuple[date, str]]:
    lower = text.lower()
    # in N days / N days
    m = re.search(r"\bin\s+(\d+)\s+days?\b", lower)
    if m:
        return today + timedelta(days=int(m.group(1))), m.group(0)
    # next / this / on weekday
    for name, wd in _WEEKDAYS.items():
        idx = lower.find(name)
        if idx == -1:
            continue
        ahead = (wd - today.weekday()) % 7
        prefix = lower[max(0, idx - 6):idx]
        if "next" in prefix and ahead < 7:
            ahead = ahead + 7 if ahead != 0 else 7
        elif ahead == 0:
            ahead = 7
        return today + timedelta(days=ahead), f"{'next ' if 'next' in prefix else ''}{name}"
    for phrase, off in _RELATIVE:
        if re.fullmatch(r"[a-z ]+", phrase):
            hit = re.search(rf"\b{re.escape(phrase)}\b", lower)
        else:
            hit = phrase in text
        if hit:
            return today + timedelta(days=off), phrase
    return None


def extract_delivery_commitment(text: str, today: Optional[date] = None) -> Dict[str, Optional[object]]:
    """Return the latest delivery date/time the karigar promised.

    Keys: date (datetime.date|None), iso (str|None), time_label (str|None),
    phrase (original words), display (e.g. "18 Dec 2026, evening 5 PM").
    Later sentences win over earlier ones (the last commitment is the real one).
    """
    today = today or date.today()
    empty: Dict[str, Optional[object]] = {"date": None, "iso": None, "time_label": None, "phrase": None, "display": None}
    if not text or not text.strip():
        return empty
    sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+|\n+", text) if s.strip()]
    for sent in reversed(sentences):
        found = _resolve_explicit(sent, today) or _resolve_relative(sent, today)
        if not found:
            continue
        d, phrase = found
        tl = _time_label(sent)
        display = _fmt_date(d) + (f", {tl}" if tl else "")
        return {"date": d, "iso": d.isoformat(), "time_label": tl, "phrase": phrase, "display": display}
    return empty
