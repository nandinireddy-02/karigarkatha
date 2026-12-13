from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.security_guard import require_owner_auth

from app.core.config import settings
from app.services.otp.otp_service import OtpError, otp_service
from app.services.otp.sms_gateway import SmsGatewayError, sms_gateway_client

router = APIRouter(
    prefix="/otp",
    tags=["SMS OTP"],
    dependencies=[Depends(require_owner_auth)],
)


class OtpSendRequest(BaseModel):
    phone: str
    purpose: Literal["gold_handover", "settlement", "login", "test", "work_record_consent"]
    karigar_name: Optional[str] = None
    gold_grams: Optional[float] = None
    language: Optional[str] = "English"
    reference_id: Optional[str] = None


class OtpVerifyRequest(BaseModel):
    otp_id: str
    phone: str
    code: str


@router.get("/status")
def get_otp_status() -> dict:
    """Return non-secret Android SMS Gateway configuration status and verified count."""
    return {
        "provider": settings.SMS_OTP_PROVIDER,
        "gateway_configured": sms_gateway_client.is_configured(),
        "gateway_url_host": sms_gateway_client.gateway_url_host(),
        "sim_number": settings.ANDROID_SMS_GATEWAY_SIM_NUMBER,
        "total_verified": otp_service.total_verified(),
    }


@router.post("/send")
async def send_otp(payload: OtpSendRequest) -> dict:
    """Generate a 6-digit salted SHA-256 OTP and send it via Android SMS Gateway."""
    try:
        return await otp_service.send_otp(
            phone=payload.phone,
            purpose=payload.purpose,
            karigar_name=payload.karigar_name,
            gold_grams=payload.gold_grams,
            language=payload.language,
            reference_id=payload.reference_id,
        )
    except OtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except SmsGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/verify")
def verify_otp(payload: OtpVerifyRequest) -> dict:
    """Verify a 6-digit OTP code (single-use, max 3 attempts, 5-minute expiry)."""
    try:
        return otp_service.verify_otp(
            otp_id=payload.otp_id,
            phone=payload.phone,
            code=payload.code,
        )
    except OtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/audit")
def list_otp_audit() -> dict:
    """Return latest 25 masked OTP audit records (zero plaintext OTPs)."""
    return {"records": otp_service.list_audit(limit=25)}
