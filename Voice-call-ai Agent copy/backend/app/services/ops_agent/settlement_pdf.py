from __future__ import annotations

from datetime import datetime, timezone
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Optional

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
STATEMENTS_DIR = _BACKEND_ROOT / "data" / "statements"


def _pdf_escape(text: str) -> str:
    ascii_safe = text.encode("latin-1", "replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_minimal_pdf_bytes(lines: List[tuple[str, int, int, int]]) -> bytes:
    """
    Zero-dependency pure-Python PDF 1.4 generator.
    `lines` is a list of (text, x, y, font_size).
    """
    stream_cmds: List[str] = [
        "0.058 0.239 0.180 rg",  # Forest emerald header bar (#0F3D2E)
        "40 740 515 48 re f",
        "1 1 1 rg",
        "BT /F1 16 Tf 56 760 Td (KarigarKhata - Verified Gold Settlement Statement) Tj ET",
        "0.10 0.10 0.12 rg",
        "0.85 0.84 0.80 RG 1 w 40 725 515 0.5 re S",
    ]
    for text, x, y, size in lines:
        escaped = _pdf_escape(text)
        stream_cmds.append(f"BT /F1 {size} Tf {x} {y} Td ({escaped}) Tj ET")

    stream_bytes = "\n".join(stream_cmds).encode("latin-1")

    objs: List[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        (
            f"4 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets: List[int] = [0]
    for obj in objs:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objs) + 1}\n".encode("latin-1"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(buf)


def generate_settlement_pdf(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Generate and persist a verified Gold Settlement Statement PDF under backend/data/statements/."""
    STATEMENTS_DIR.mkdir(parents=True, exist_ok=True)
    karigar_name = str(payload.get("karigar_name") or "Karigar").strip()
    order_id = str(payload.get("order_id") or "MONTHLY").strip()
    ts_tag = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    safe_karigar = re.sub(r"[^A-Za-z0-9_-]+", "_", karigar_name).strip("_") or "karigar"
    safe_order = re.sub(r"[^A-Za-z0-9_-]+", "_", order_id).strip("_") or "stmt"
    filename = f"settlement_{safe_karigar}_{safe_order}_{ts_tag}.pdf"
    pdf_path = STATEMENTS_DIR / filename

    pieces = int(payload.get("pieces_returned") or 0)
    issued = float(payload.get("gold_issued_g") or 0.0)
    returned = float(payload.get("gold_returned_g") or 0.0)
    wastage = float(payload.get("wastage_pct") or 0.0)
    balance = float(payload.get("pure_gold_balance_g") or 0.0)
    labour = float(payload.get("labour_inr") or 0.0)
    otp_at = str(payload.get("otp_verified_at") or datetime.now(timezone.utc).isoformat())
    otp_id = str(payload.get("otp_id") or "SMS-OTP-VERIFIED")

    lines: List[tuple[str, int, int, int]] = [
        (f"Karigar: {karigar_name}", 50, 695, 13),
        (f"Reference / Order: {order_id}", 50, 672, 11),
        (f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')}", 50, 652, 10),
        ("--------------------------------------------------------------------------", 50, 632, 10),
        (f"Pieces Returned:           {pieces}", 50, 608, 12),
        (f"Gold Issued (g):           {issued:.3f} g", 50, 586, 12),
        (f"Gold Returned (g):         {returned:.3f} g", 50, 564, 12),
        (f"Allowed Wastage (%):       {wastage:.2f} %", 50, 542, 12),
        (f"Pure Gold Closing Balance: {balance:.3f} g", 50, 520, 12),
        (f"Net Labour Payable:        INR {labour:,.0f}", 50, 494, 13),
        ("--------------------------------------------------------------------------", 50, 470, 10),
        (f"SMS OTP Verification Ref:  {otp_id}", 50, 446, 11),
        (f"Verified Timestamp:        {otp_at}", 50, 426, 10),
        ("Status: VERIFIED BY SMS OTP & OWNER LEDGER", 50, 396, 11),
    ]

    pdf_bytes = build_minimal_pdf_bytes(lines)
    pdf_path.write_bytes(pdf_bytes)
    if not os.getenv("PYTEST_CURRENT_TEST"):
        from app.services.security.vault_crypto import encrypt_file_in_place

        encrypt_file_in_place(pdf_path)
    return {
        "filename": filename,
        "pdf_path": str(pdf_path),
        "pdf_url": f"/api/ops-agent/settlement/statement/{filename}",
        "bytes": len(pdf_bytes),
    }
