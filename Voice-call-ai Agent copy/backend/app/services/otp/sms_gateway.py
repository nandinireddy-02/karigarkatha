from __future__ import annotations

import logging
import re
from typing import Any, Dict, Optional
from urllib.parse import urlparse

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class SmsGatewayError(Exception):
    """Structured error raised when the upstream Android SMS Gateway fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def normalize_indian_phone(raw_phone: str) -> str:
    """Normalize an Indian mobile number to E.164 (+91XXXXXXXXXX), or raise ValueError."""
    cleaned = re.sub(r"[\s\-().]+", "", (raw_phone or "").strip())
    if not cleaned:
        raise ValueError("Mobile number is required.")
    if re.fullmatch(r"\d{10}", cleaned):
        return f"+91{cleaned}"
    if re.fullmatch(r"0\d{10}", cleaned):
        return f"+91{cleaned[1:]}"
    if re.fullmatch(r"91\d{10}", cleaned):
        return f"+{cleaned}"
    if re.fullmatch(r"\+\d{10,15}", cleaned):
        return cleaned
    raise ValueError("Invalid mobile number. Enter a 10-digit Indian number or +91XXXXXXXXXX.")


def mask_phone(normalized_phone: str) -> str:
    """Mask all but the country code and last 4 digits (e.g. +91 ******3210)."""
    s = (normalized_phone or "").strip()
    if len(s) <= 4:
        return "****"
    last4 = s[-4:]
    if s.startswith("+91") and len(s) >= 7:
        return f"+91 {'*' * max(4, len(s) - 7)}{last4}"
    return f"{'*' * max(4, len(s) - 4)}{last4}"


class AndroidSmsGatewayClient:
    """Async REST client for capcom6/android-sms-gateway Cloud Server."""

    def is_configured(self) -> bool:
        provider = (settings.SMS_OTP_PROVIDER or "").strip().lower()
        return bool(
            provider == "android_sms_gateway"
            and (settings.ANDROID_SMS_GATEWAY_URL or "").strip()
            and (settings.ANDROID_SMS_GATEWAY_USER or "").strip()
            and (settings.ANDROID_SMS_GATEWAY_PASSWORD or "").strip()
        )

    def gateway_url_host(self) -> str:
        raw = (settings.ANDROID_SMS_GATEWAY_URL or "").strip()
        if not raw:
            return ""
        try:
            return urlparse(raw).netloc or raw
        except Exception:
            return ""

    async def send_sms(self, phone: str, text: str) -> Dict[str, Any]:
        """Send an SMS via Android SMS Gateway Cloud API, or return console_fallback if unconfigured."""
        provider = (settings.SMS_OTP_PROVIDER or "").strip().lower()
        if provider == "console" or not self.is_configured():
            logger.info("SMS OTP console_fallback delivery for %s (gateway credentials not set)", mask_phone(phone))
            return {
                "delivery_mode": "console_fallback",
                "gateway_message_id": None,
                "gateway_state": "Fallback",
            }

        url = settings.ANDROID_SMS_GATEWAY_URL.strip()
        user = settings.ANDROID_SMS_GATEWAY_USER.strip()
        password = settings.ANDROID_SMS_GATEWAY_PASSWORD.strip()

        payload: Dict[str, Any] = {
            "textMessage": {"text": text},
            "phoneNumbers": [phone],
        }
        sim_raw = (settings.ANDROID_SMS_GATEWAY_SIM_NUMBER or "").strip()
        if sim_raw:
            try:
                payload["simNumber"] = int(sim_raw)
            except ValueError:
                pass

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload, auth=(user, password))
        except httpx.TimeoutException as exc:
            logger.warning("Android SMS Gateway timed out for %s", mask_phone(phone))
            raise SmsGatewayError("SMS Gateway timed out. Please try again.", status_code=502) from exc
        except httpx.HTTPError as exc:
            logger.warning("Android SMS Gateway network error for %s: %s", mask_phone(phone), type(exc).__name__)
            raise SmsGatewayError(f"SMS Gateway network error: {type(exc).__name__}", status_code=502) from exc

        if resp.status_code < 200 or resp.status_code >= 300:
            detail = ""
            try:
                err_json = resp.json()
                if isinstance(err_json, dict):
                    detail = str(err_json.get("message") or err_json.get("error") or "")[:120]
            except Exception:
                detail = (resp.text or "")[:120]
            logger.warning("Android SMS Gateway returned HTTP %d for %s", resp.status_code, mask_phone(phone))
            msg = f"SMS Gateway returned HTTP {resp.status_code}" + (f": {detail}" if detail else "")
            raise SmsGatewayError(msg, status_code=502)

        resp_json: Dict[str, Any] = {}
        try:
            parsed = resp.json()
            if isinstance(parsed, dict):
                resp_json = parsed
        except Exception:
            resp_json = {}

        return {
            "delivery_mode": "android_sms_gateway",
            "gateway_message_id": resp_json.get("id"),
            "gateway_state": resp_json.get("state", "Pending"),
        }


sms_gateway_client = AndroidSmsGatewayClient()
