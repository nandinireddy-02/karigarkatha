from __future__ import annotations

import asyncio
import logging
import os
from pathlib import Path
import re
from typing import Any, Dict, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_PLACEHOLDER_MARKERS = ("your_", "changeme", "placeholder", "<", ">", "xxx")

# Retry policy for transient Meta failures (HTTP 5xx / timeouts / network errors).
_MAX_ATTEMPTS = 3
_BACKOFF_BASE_S = 1.0
_BACKOFF_CAP_S = 4.0
# 4xx errors are never retried. 131047/131026 mean the 24h window is closed (template needed).
_WINDOW_CLOSED_CODES = (131047, 131026)


def _backoff_delay(attempt: int) -> float:
    return min(_BACKOFF_CAP_S, _BACKOFF_BASE_S * (2 ** (attempt - 1)))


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

    def _media_endpoint(self) -> str:
        return f"https://graph.facebook.com/{self._api_version()}/{self._phone_number_id()}/media"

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

        resp = None
        transport_error: Optional[Dict[str, Any]] = None
        for attempt in range(1, _MAX_ATTEMPTS + 1):
            transport_error = None
            try:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    resp = await client.post(self._endpoint(), json=payload, headers=headers)
            except httpx.TimeoutException:
                resp = None
                transport_error = {
                    "ok": False,
                    "provider": "meta_whatsapp_cloud",
                    "message_id": None,
                    "error_code": None,
                    "error": "WhatsApp Cloud API timed out. Please try again.",
                    "needs_24h_unlock": False,
                }
            except httpx.HTTPError as exc:
                resp = None
                transport_error = {
                    "ok": False,
                    "provider": "meta_whatsapp_cloud",
                    "message_id": None,
                    "error_code": None,
                    "error": f"WhatsApp network error: {type(exc).__name__}",
                    "needs_24h_unlock": False,
                }
            retryable = transport_error is not None or (resp is not None and resp.status_code >= 500)
            if not retryable or attempt == _MAX_ATTEMPTS:
                break
            delay = _backoff_delay(attempt)
            logger.warning(
                "Meta WhatsApp transient failure (attempt %s/%s, status=%s); retrying in %.1fs",
                attempt,
                _MAX_ATTEMPTS,
                getattr(resp, "status_code", "transport"),
                delay,
            )
            await asyncio.sleep(delay)

        if transport_error is not None:
            return {**transport_error, "attempts": attempt}
        assert resp is not None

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
                "attempts": attempt,
            }

        err_obj = data.get("error") if isinstance(data.get("error"), dict) else {}
        err_code: Optional[int] = err_obj.get("code")
        fbtrace_id = err_obj.get("fbtrace_id")
        err_details = (err_obj.get("error_data") or {}).get("details") if isinstance(err_obj.get("error_data"), dict) else None
        raw_msg = str(err_obj.get("message") or f"HTTP {resp.status_code}")

        logger.warning(
            "Meta WhatsApp API error code=%s status=%s fbtrace_id=%s details=%s",
            err_code,
            resp.status_code,
            fbtrace_id,
            err_details,
        )

        if err_code in _WINDOW_CLOSED_CODES:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": err_code,
                "fbtrace_id": fbtrace_id,
                "error": "24-hour WhatsApp window closed — reply 'Hi' once to your Meta test number or send the unlock template first.",
                "needs_24h_unlock": True,
            }

        if err_code == 131030:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 131030,
                "fbtrace_id": fbtrace_id,
                "error": "Recipient number is not in your Meta test-number allowed list — add it under WhatsApp > API Setup > 'To' and verify it.",
                "needs_24h_unlock": False,
            }

        if err_code == 190:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "error_code": 190,
                "fbtrace_id": fbtrace_id,
                "error": "WhatsApp access token expired — refresh WHATSAPP_ACCESS_TOKEN in backend/.env",
                "needs_24h_unlock": False,
            }

        return {
            "ok": False,
            "provider": "meta_whatsapp_cloud",
            "message_id": None,
            "error_code": err_code,
            "fbtrace_id": fbtrace_id,
            "error": f"WhatsApp error ({err_code or resp.status_code}): {raw_msg[:180]}"
            + (" — generic Meta error; check the access token is valid/permanent." if err_code == 131000 else ""),
            "needs_24h_unlock": False,
            "attempts": attempt,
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

    async def send_document(
        self,
        to_phone: str,
        pdf_path: str,
        filename: str,
        caption: str,
    ) -> Dict[str, Any]:
        """Upload PDF to Meta WhatsApp Cloud /media and send as a native document attachment."""
        try:
            normalized = normalize_whatsapp_phone(to_phone)
        except ValueError as exc:
            return {
                "ok": False,
                "provider": "meta_whatsapp_cloud",
                "message_id": None,
                "media_id": None,
                "delivery_mode": "text_fallback",
                "error_code": 400,
                "error": str(exc),
                "needs_24h_unlock": False,
            }

        media_id: Optional[str] = None
        upload_error: Optional[str] = None

        if not self.is_configured():
            upload_error = "WhatsApp Cloud API is not configured in backend/.env."
        else:
            try:
                from app.services.security.vault_crypto import decrypt_file_bytes

                pdf_bytes = decrypt_file_bytes(Path(pdf_path))
                headers = {"Authorization": f"Bearer {self._token()}"}
                upload_resp = None
                for attempt in range(1, _MAX_ATTEMPTS + 1):
                    try:
                        async with httpx.AsyncClient(timeout=20.0) as client:
                            upload_resp = await client.post(
                                self._media_endpoint(),
                                headers=headers,
                                data={"messaging_product": "whatsapp", "type": "application/pdf"},
                                files={"file": (filename, pdf_bytes, "application/pdf")},
                            )
                    except httpx.HTTPError:
                        upload_resp = None
                    if upload_resp is not None and upload_resp.status_code < 500:
                        break
                    if attempt < _MAX_ATTEMPTS:
                        await asyncio.sleep(_backoff_delay(attempt))
                if upload_resp is None:
                    upload_error = "Meta media upload failed (network error)"
                elif 200 <= upload_resp.status_code < 300:
                    parsed = upload_resp.json()
                    if isinstance(parsed, dict) and parsed.get("id"):
                        media_id = str(parsed["id"])
                    else:
                        upload_error = "Meta media upload returned no media id"
                else:
                    try:
                        err = (upload_resp.json() or {}).get("error") or {}
                    except Exception:
                        err = {}
                    logger.warning(
                        "Meta media upload failed status=%s code=%s fbtrace_id=%s",
                        upload_resp.status_code,
                        err.get("code"),
                        err.get("fbtrace_id"),
                    )
                    upload_error = f"Meta media upload failed ({upload_resp.status_code}, code {err.get('code')})"
            except Exception as exc:
                upload_error = f"Meta media upload error: {type(exc).__name__}"

        if media_id:
            doc_res = await self._post_message(
                {
                    "messaging_product": "whatsapp",
                    "to": normalized,
                    "type": "document",
                    "document": {
                        "id": media_id,
                        "filename": filename,
                        "caption": caption,
                    },
                }
            )
            if doc_res.get("ok"):
                return {**doc_res, "media_id": media_id, "delivery_mode": "pdf_document"}
            upload_error = doc_res.get("error") or upload_error

        logger.warning("WhatsApp PDF document send failed (%s); falling back to text summary.", upload_error)
        fallback_res = await self.send_text(to_phone=to_phone, body=caption)
        return {
            **fallback_res,
            "media_id": media_id,
            "delivery_mode": "text_fallback",
            "upload_error": upload_error,
        }


whatsapp_client = MetaWhatsAppClient()


async def send_whatsapp_document(
    to_phone: str,
    pdf_path: str,
    filename: str,
    caption: str,
) -> Dict[str, Any]:
    return await whatsapp_client.send_document(
        to_phone=to_phone,
        pdf_path=pdf_path,
        filename=filename,
        caption=caption,
    )
