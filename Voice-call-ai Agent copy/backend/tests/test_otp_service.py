import json
import re
import time
from unittest.mock import AsyncMock, patch

import pytest

from app.core.config import settings
from app.services.otp.otp_service import OTP_EXPIRY_SECONDS, OtpError, OtpService
from app.services.otp.sms_gateway import AndroidSmsGatewayClient, normalize_indian_phone


def test_indian_phone_normalization():
    assert normalize_indian_phone("9876543210") == "+919876543210"
    assert normalize_indian_phone("98765 43210") == "+919876543210"
    assert normalize_indian_phone("09876543210") == "+919876543210"
    assert normalize_indian_phone("919876543210") == "+919876543210"
    assert normalize_indian_phone("+91-98765-43210") == "+919876543210"
    with pytest.raises(ValueError):
        normalize_indian_phone("12345")


@pytest.mark.asyncio
async def test_otp_generation_hashing_and_single_use(tmp_path):
    captured_sms = []

    class FakeGateway(AndroidSmsGatewayClient):
        async def send_sms(self, phone: str, text: str):
            captured_sms.append((phone, text))
            return {"delivery_mode": "android_sms_gateway", "gateway_message_id": "msg-1", "gateway_state": "Pending"}

    audit_file = tmp_path / "otp_audit.json"
    svc = OtpService(gateway=FakeGateway(), audit_path=audit_file)

    sent = await svc.send_otp(
        phone="9876543210",
        purpose="gold_handover",
        karigar_name="Suresh Das",
        gold_grams=12.5,
        language="English",
    )
    assert sent["masked_phone"].endswith("3210")
    assert sent["delivery_mode"] == "android_sms_gateway"
    assert len(captured_sms) == 1
    m = re.search(r"\b(\d{6})\b", captured_sms[0][1])
    assert m is not None
    raw_code = m.group(1)

    # Confirm ZERO plaintext OTP in memory record or audit file
    stored_rec = svc._active_otps[sent["otp_id"]]
    assert raw_code not in stored_rec.code_hash
    assert len(stored_rec.code_hash) == 64
    audit_text = audit_file.read_text(encoding="utf-8")
    assert raw_code not in audit_text

    # Happy-path verify
    verified = svc.verify_otp(otp_id=sent["otp_id"], phone="+919876543210", code=raw_code)
    assert verified["verified"] is True
    assert verified["verification_token"]

    # Single-use: reusing same OTP must fail
    with pytest.raises(OtpError):
        svc.verify_otp(otp_id=sent["otp_id"], phone="+919876543210", code=raw_code)

    audit_rows = json.loads(audit_text if False else audit_file.read_text(encoding="utf-8"))
    assert audit_rows[0]["status"] == "verified"


@pytest.mark.asyncio
async def test_otp_expiry_after_300s(tmp_path, monkeypatch):
    class FakeGateway(AndroidSmsGatewayClient):
        async def send_sms(self, phone: str, text: str):
            return {"delivery_mode": "console_fallback", "gateway_message_id": None, "gateway_state": "Fallback"}

    now = [1000.0]
    monkeypatch.setattr(time, "time", lambda: now[0])

    svc = OtpService(gateway=FakeGateway(), audit_path=tmp_path / "audit.json")
    sent = await svc.send_otp(phone="9876543210", purpose="settlement")
    now[0] += OTP_EXPIRY_SECONDS + 1.0

    with pytest.raises(OtpError, match="expired"):
        svc.verify_otp(otp_id=sent["otp_id"], phone="9876543210", code="123456")


@pytest.mark.asyncio
async def test_otp_max_3_wrong_attempts_lockout(tmp_path):
    captured = []

    class FakeGateway(AndroidSmsGatewayClient):
        async def send_sms(self, phone: str, text: str):
            captured.append(text)
            return {"delivery_mode": "console_fallback", "gateway_message_id": None, "gateway_state": "Fallback"}

    svc = OtpService(gateway=FakeGateway(), audit_path=tmp_path / "audit.json")
    sent = await svc.send_otp(phone="9876543210", purpose="test")
    real_code = re.search(r"\b(\d{6})\b", captured[0]).group(1)
    wrong_code = "000000" if real_code != "000000" else "999999"

    with pytest.raises(OtpError, match="2 attempts left"):
        svc.verify_otp(otp_id=sent["otp_id"], phone="9876543210", code=wrong_code)
    with pytest.raises(OtpError, match="1 attempt left"):
        svc.verify_otp(otp_id=sent["otp_id"], phone="9876543210", code=wrong_code)
    with pytest.raises(OtpError, match="Too many wrong attempts"):
        svc.verify_otp(otp_id=sent["otp_id"], phone="9876543210", code=wrong_code)

    # Even the real code must fail after lockout
    with pytest.raises(OtpError):
        svc.verify_otp(otp_id=sent["otp_id"], phone="9876543210", code=real_code)


@pytest.mark.asyncio
async def test_otp_resend_cooldown_30s(tmp_path, monkeypatch):
    class FakeGateway(AndroidSmsGatewayClient):
        async def send_sms(self, phone: str, text: str):
            return {"delivery_mode": "console_fallback", "gateway_message_id": None, "gateway_state": "Fallback"}

    now = [2000.0]
    monkeypatch.setattr(time, "time", lambda: now[0])

    svc = OtpService(gateway=FakeGateway(), audit_path=tmp_path / "audit.json")
    await svc.send_otp(phone="9876543210", purpose="gold_handover")

    with pytest.raises(OtpError, match="Please wait"):
        await svc.send_otp(phone="9876543210", purpose="gold_handover")

    now[0] += 31.0
    second = await svc.send_otp(phone="9876543210", purpose="gold_handover")
    assert second["status"] == "sent"


@pytest.mark.asyncio
async def test_android_sms_gateway_http_basic_auth_post(monkeypatch):
    monkeypatch.setattr(settings, "SMS_OTP_PROVIDER", "android_sms_gateway")
    monkeypatch.setattr(settings, "ANDROID_SMS_GATEWAY_URL", "https://api.sms-gate.app/3rdparty/v1/messages")
    monkeypatch.setattr(settings, "ANDROID_SMS_GATEWAY_USER", "gw_user")
    monkeypatch.setattr(settings, "ANDROID_SMS_GATEWAY_PASSWORD", "gw_secret")
    monkeypatch.setattr(settings, "ANDROID_SMS_GATEWAY_SIM_NUMBER", "1")

    captured = {}

    class FakeResp:
        status_code = 202

        def json(self):
            return {"id": "gw-msg-99", "state": "Pending"}

    async def fake_post(url, json=None, auth=None):
        captured["url"] = url
        captured["json"] = json
        captured["auth"] = auth
        return FakeResp()

    with patch("app.services.otp.sms_gateway.httpx.AsyncClient") as mock_cls:
        mock_client = AsyncMock()
        mock_client.post.side_effect = fake_post
        mock_cls.return_value.__aenter__.return_value = mock_client

        client = AndroidSmsGatewayClient()
        res = await client.send_sms("+919876543210", "KarigarKhata OTP: 482910")

    assert res["delivery_mode"] == "android_sms_gateway"
    assert res["gateway_message_id"] == "gw-msg-99"
    assert captured["url"] == "https://api.sms-gate.app/3rdparty/v1/messages"
    assert captured["auth"] == ("gw_user", "gw_secret")
    assert captured["json"]["textMessage"]["text"] == "KarigarKhata OTP: 482910"
    assert captured["json"]["phoneNumbers"] == ["+919876543210"]
    assert captured["json"]["simNumber"] == 1
