from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_PLACEHOLDER_MARKERS = ("your_", "changeme", "placeholder", "<", ">", "xxx")


def normalize_whatsapp_phone(phone: str) -> str:
    """
    Normalize a phone number to Meta WhatsApp Cloud API digits-only E.164 format (no '+').
    e.g., '+91 98765-43210' -> '919876543210', '9876543210' -> '919876543210'.
    """
    cleaned = re.sub(r"[\s\-().+]+", "", (phone or "").strip())
    if not cleaned or not re.fullmatch(r"\d+", cleaned):
        raise ValueError("Enter a valid 10-digit mobile number.")
    if len(cleaned) == 10:
        return f"91{cleaned}"
    if len(cleaned) == 11 and cleaned.startswith("0"):
        return f"91{cleaned[1:]}"
    if len(cleaned) < 10 or len(cleaned) > 15:
        raise ValueError("Enter a valid 10-digit mobile number.")
    return cleaned


class MetaWhatsAppClient:
    """Async httpx client for the official Meta WhatsApp Cloud API."""

    def _token(self) -> str:
        return (os.getenv("WHATSAPP_ACCESS_TOKEN") or settings.WHATSAPP_ACCESS_TOKEN or "").strip()

    def _phone_number_id(self) -> str:
        return (os.getenv("WHATSAPP_PHONE_NUMBER_ID") or settings.WHATSAPP_PHONE_NUMBER_ID or "").strip()

    def _api_version(self) -> str:
        return (os.getenv("WHATSAPP_API_VERSION") or settings.WHATSAPP_API_VERSION or "v25.0").strip()

    def default_template(self) -> str:
        return (os.getenv("WHATSAPP_DEFAULT_TEMPLATE") or settings.WHATSAPP_DEFAULT_TEMPLATE or "hello_world").strip()

    def is_configured(self) -> bool:
        token = self._token()
        phone_id = self._phone_number_id()
        if not token or not phone_id:
            return False
        low = token.lower()
        if any(marker in low for marker in _PLACEHOLDER_MARKERS):
            return False
        return len(token) >= 16 and phone_id.isdigit()

    def _endpoint(self) -> str:
        return f"https://graph.facebook.com/{self._api_version()}/{self._phone_number_id()}/messages"

    async def _post_message(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": None,
                "error": "WhatsApp Cloud API is not configured in backend/.env.",
                "needs_24h_unlock": False,
            }

        headers = {
            "Authorization": f"Bearer {self._token()}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(self._endpoint(), json=payload, headers=headers)
        except httpx.TimeoutException:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": None,
                "error": "WhatsApp Cloud API timed out. Please try again.",
                "needs_24h_unlock": False,
            }
        except httpx.HTTPError as exc:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": None,
                "error": f"WhatsApp network error: {type(exc).__name__}",
                "needs_24h_unlock": False,
            }

        data: Dict[str, Any] = {}
        try:
            parsed = resp.json()
            if isinstance(parsed, dict):
                data = parsed
        except Exception:
            data = {}

        if 200 <= resp.status_code < 300:
            messages = data.get("messages") or []
            msg_id = messages[0].get("id") if messages and isinstance(messages[0], dict) else None
            return {
                "ok": True,
                "provider": "meta_whatsapp_cloud",
                "message_id": msg_id,
                "error_code": None,
                "error": None,
                "needs_24h_unlock": False,
            }

        err_obj = data.get("error") if isinstance(data.get("error"), dict) else {}
        err_code: Optional[int] = err_obj.get("code")
        raw_msg = str(err_obj.get("message") or f"HTTP {resp.status_code}")

        if err_code == 131047:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 131047,
                "error": "24-hour WhatsApp window closed — ask recipient to reply 'Hi' once to your Meta test number or send the unlock template first.",
                "needs_24h_unlock": True,
            }

        if err_code == 190:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 190,
                "error": "WhatsApp access token expired — refresh WHATSAPP_ACCESS_TOKEN in backend/.env",
                "needs_24h_unlock": False,
            }

        logger.warning("Meta WhatsApp API error code=%s status=%s", err_code, resp.status_code)
        return {
            "ok": False,
            "provider": "meta_whatsapp_cloud",
            "message_id": None,
            "error_code": err_code,
            "error": f"WhatsApp error ({err_code or resp.status_code}): {raw_msg[:180]}",
            "needs_24h_unlock": False,
        }

    async def send_text(self, to_phone: str, body: str) -> Dict[str, Any]:
        try:
            normalized = normalize_whatsapp_phone(to_phone)
        except ValueError as exc:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 400,
                "error": str(exc),
                "needs_24h_unlock": False,
            }

        return await self._post_message(
            {
                "messaging_product": "whatsapp",
                "to": normalized,
                "type": "text",
                "text": {"preview_url": False, "body": body},
            }
        )

    async def send_template(
        self,
        to_phone: str,
        template_name: str = "hello_world",
        language_code: str = "en_US",
    ) -> Dict[str, Any]:
        try:
            normalized = normalize_whatsapp_phone(to_phone)
        except ValueError as exc:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 400,
                "error": str(exc),
                "needs_24h_unlock": False,
            }

        return await self._post_message(
            {
                "messaging_product": "whatsapp",
                "to": normalized,
                "type": "template",
                "template": {
                    "name": (template_name or self.default_template()).strip(),
                    "language": {"code": language_code},
                },
            }
        )


whatsapp_client = MetaWhatsAppClient()
