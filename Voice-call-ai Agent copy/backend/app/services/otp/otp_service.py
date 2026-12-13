from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import threading
import time
from typing import Any, Dict, List, Optional

from app.services.otp.sms_gateway import (
    AndroidSmsGatewayClient,
    mask_phone,
    normalize_indian_phone,
    sms_gateway_client,
)

OTP_EXPIRY_SECONDS = 300
OTP_RESEND_COOLDOWN_SECONDS = 30
OTP_MAX_ATTEMPTS = 3

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_AUDIT_PATH = _BACKEND_ROOT / "data" / "otp_audit.json"


class OtpError(Exception):
    """Domain error for OTP validation, cooldown, or expiry."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass
class _OtpRecord:
    otp_id: str
    phone: str
    masked_phone: str
    purpose: str
    salt: str
    code_hash: str
    expires_at: float
    attempts: int = 0
    karigar_name: Optional[str] = None
    gold_grams: Optional[float] = None
    language: str = "English"
    reference_id: Optional[str] = None


def _hash_code(salt: str, code: str) -> str:
    return hashlib.sha256(f"{salt}:{code}".encode("utf-8")).hexdigest()


def build_otp_sms_text(
    *,
    code: str,
    purpose: str,
    karigar_name: Optional[str] = None,
    gold_grams: Optional[float] = None,
    language: Optional[str] = None,
) -> str:
    """Build a concise SMS with the 6-digit OTP at the start for Android auto-read."""
    lang = (language or "English").strip().lower()
    name = (karigar_name or "Karigar").strip()
    grams_part = f" ({gold_grams:.2f}g)" if gold_grams is not None and gold_grams > 0 else ""

    purpose_en = {
        "gold_handover": "gold handover",
        "settlement": "gold settlement",
        "login": "login",
        "test": "verification test",
        "work_record_consent": "work record sharing consent",
    }.get(purpose, "verification")

    if lang in ("telugu", "te"):
        return f"KarigarKhata OTP: {code} - {name} {purpose_en}{grams_part} కోసం. 5 నిమిషాలు చెల్లుతుంది. ఎవరితోనూ పంచుకోవద్దు."
    if lang in ("hindi", "hi"):
        return f"KarigarKhata OTP: {code} - {name} के {purpose_en}{grams_part} की पुष्टि के लिए। 5 मिनट तक मान्य। किसी से साझा न करें।"
    if lang in ("bengali", "bn"):
        return f"KarigarKhata OTP: {code} - {name}-এর {purpose_en}{grams_part} যাচাইয়ের জন্য। ৫ মিনিট বৈধ। শেয়ার করবেন না।"
    if lang in ("tamil", "ta"):
        return f"KarigarKhata OTP: {code} - {name} {purpose_en}{grams_part} சரிபார்ப்புக்கு. 5 நிமிடம் செல்லும். பகிர வேண்டாம்."
    if lang in ("marathi", "mr"):
        return f"KarigarKhata OTP: {code} - {name} यांच्या {purpose_en}{grams_part} साठी. ५ मिनिटे वैध. कोणालाही सांगू नका."
    if lang in ("gujarati", "gu"):
        return f"KarigarKhata OTP: {code} - {name} ના {purpose_en}{grams_part} માટે. 5 મિનિટ માન્ય. શેર કરશો નહીં."
    if lang in ("kannada", "kn"):
        return f"KarigarKhata OTP: {code} - {name} ಅವರ {purpose_en}{grams_part} ಪರಿಶೀಲನೆಗೆ. 5 ನಿಮಿಷ ಮಾನ್ಯ. ಹಂಚಿಕೊಳ್ಳಬೇಡಿ."
    return f"KarigarKhata OTP: {code} to verify {purpose_en}{grams_part} for {name}. Valid for 5 mins. Do not share."


class OtpService:
    """Cryptographically secure, salted SHA-256 OTP manager with audit persistence."""

    def __init__(
        self,
        gateway: Optional[AndroidSmsGatewayClient] = None,
        audit_path: Path = _AUDIT_PATH,
    ) -> None:
        self._gateway = gateway or sms_gateway_client
        self._audit_path = audit_path
        self._lock = threading.Lock()
        self._active_otps: Dict[str, _OtpRecord] = {}
        self._last_sent: Dict[tuple[str, str], float] = {}

    def _read_audit_unlocked(self) -> List[Dict[str, Any]]:
        if not self._audit_path.exists():
            return []
        try:
            from app.services.security.vault_crypto import load_secure_json

            data = load_secure_json(self._audit_path, [])
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _write_audit_unlocked(self, records: List[Dict[str, Any]]) -> None:
        if not os.getenv("PYTEST_CURRENT_TEST"):
            from app.services.security.vault_crypto import save_secure_json

            save_secure_json(self._audit_path, records[:100])
            return
        self._audit_path.parent.mkdir(parents=True, exist_ok=True)
        self._audit_path.write_text(json.dumps(records[:100], indent=2, ensure_ascii=False), encoding="utf-8")

    def _append_audit(self, entry: Dict[str, Any]) -> None:
        with self._lock:
            records = self._read_audit_unlocked()
            records.insert(0, entry)
            self._write_audit_unlocked(records)

    def _update_audit_status(
        self,
        otp_id: str,
        status: str,
        verified_at: Optional[str] = None,
        verification_token: Optional[str] = None,
    ) -> None:
        with self._lock:
            records = self._read_audit_unlocked()
            for item in records:
                if item.get("otp_id") == otp_id:
                    item["status"] = status
                    if verified_at:
                        item["verified_at"] = verified_at
                    if verification_token:
                        item["verification_token"] = verification_token
                    break
            self._write_audit_unlocked(records)

    def list_audit(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            records = self._read_audit_unlocked()
        return records[:limit]

    def total_verified(self) -> int:
        with self._lock:
            records = self._read_audit_unlocked()
        return sum(1 for r in records if r.get("status") == "verified")

    async def send_otp(
        self,
        *,
        phone: str,
        purpose: str,
        karigar_name: Optional[str] = None,
        gold_grams: Optional[float] = None,
        language: Optional[str] = None,
        reference_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        try:
            normalized = normalize_indian_phone(phone)
        except ValueError as exc:
            raise OtpError(str(exc), status_code=400) from exc

        masked = mask_phone(normalized)
        now = time.time()
        cooldown_key = (normalized, purpose)

        with self._lock:
            prev_ts = self._last_sent.get(cooldown_key)
            if prev_ts is not None:
                elapsed = now - prev_ts
                if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
                    wait_sec = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))
                    raise OtpError(f"Please wait {wait_sec}s before requesting another OTP.", status_code=429)

        code = f"{secrets.randbelow(900000) + 100000:06d}"
        salt = secrets.token_hex(16)
        code_hash = _hash_code(salt, code)
        otp_id = f"otp_{secrets.token_urlsafe(12)}"

        sms_text = build_otp_sms_text(
            code=code,
            purpose=purpose,
            karigar_name=karigar_name,
            gold_grams=gold_grams,
            language=language,
        )

        # Send via gateway first; if upstream returns 502, do NOT consume cooldown or save active OTP
        delivery = await self._gateway.send_sms(normalized, sms_text)

        record = _OtpRecord(
            otp_id=otp_id,
            phone=normalized,
            masked_phone=masked,
            purpose=purpose,
            salt=salt,
            code_hash=code_hash,
            expires_at=now + OTP_EXPIRY_SECONDS,
            attempts=0,
            karigar_name=karigar_name,
            gold_grams=gold_grams,
            language=(language or "English").strip() or "English",
            reference_id=reference_id,
        )

        with self._lock:
            self._active_otps[otp_id] = record
            self._last_sent[cooldown_key] = now

        self._append_audit(
            {
                "otp_id": otp_id,
                "masked_phone": masked,
                "purpose": purpose,
                "karigar_name": karigar_name or "",
                "gold_grams": gold_grams,
                "language": record.language,
                "delivery_mode": delivery["delivery_mode"],
                "gateway_message_id": delivery.get("gateway_message_id"),
                "status": "sent",
                "created_at": datetime.now(timezone.utc).isoformat(),
                "verified_at": None,
                "verification_token": None,
            }
        )

        return {
            "otp_id": otp_id,
            "masked_phone": masked,
            "expires_in_seconds": OTP_EXPIRY_SECONDS,
            "cooldown_seconds": OTP_RESEND_COOLDOWN_SECONDS,
            "delivery_mode": delivery["delivery_mode"],
            "gateway_message_id": delivery.get("gateway_message_id"),
            "status": "sent",
        }

    def verify_otp(self, *, otp_id: str, phone: str, code: str) -> Dict[str, Any]:
        try:
            normalized = normalize_indian_phone(phone)
        except ValueError as exc:
            raise OtpError(str(exc), status_code=400) from exc

        cleaned_code = (code or "").strip()
        if not cleaned_code.isdigit() or len(cleaned_code) != 6:
            raise OtpError("Enter a valid 6-digit OTP code.", status_code=400)

        now = time.time()
        with self._lock:
            record = self._active_otps.get(otp_id)
            if record is None or record.phone != normalized:
                raise OtpError("OTP not found or already used. Please request a new code.", status_code=400)

            if now > record.expires_at:
                self._active_otps.pop(otp_id, None)
                expired = True
            else:
                expired = False

            if not expired:
                expected_hash = record.code_hash
                candidate_hash = _hash_code(record.salt, cleaned_code)
                matched = hmac.compare_digest(expected_hash, candidate_hash)
                if matched:
                    self._active_otps.pop(otp_id, None)
                else:
                    record.attempts += 1
                    attempts_used = record.attempts
                    if attempts_used >= OTP_MAX_ATTEMPTS:
                        self._active_otps.pop(otp_id, None)

        if expired:
            self._update_audit_status(otp_id, "expired")
            raise OtpError("OTP expired. Please request a new code.", status_code=400)

        if matched:
            verified_at = datetime.now(timezone.utc).isoformat()
            token = secrets.token_urlsafe(24)
            self._update_audit_status(
                otp_id,
                "verified",
                verified_at=verified_at,
                verification_token=token,
            )
            return {
                "verified": True,
                "verified_at": verified_at,
                "verification_token": token,
                "purpose": record.purpose,
                "masked_phone": record.masked_phone,
            }

        if attempts_used >= OTP_MAX_ATTEMPTS:
            self._update_audit_status(otp_id, "failed")
            raise OtpError("Too many wrong attempts. Please request a new OTP.", status_code=400)

        remaining = OTP_MAX_ATTEMPTS - attempts_used
        raise OtpError(
            f"Invalid OTP ({remaining} attempt{'s' if remaining != 1 else ''} left)",
            status_code=400,
        )


otp_service = OtpService()
