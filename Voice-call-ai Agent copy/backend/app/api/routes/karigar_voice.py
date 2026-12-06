from typing import Optional

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.integrations.telephony.asterisk import AsteriskTelephonyProvider
from app.integrations.telephony.asterisk_ari_listener import ari_event_manager
from app.integrations.telephony.rtp_bridge import rtp_echo_server

router = APIRouter(prefix="/karigar-voice", tags=["KarigarKhata Voice"])


class KarigarLocalCallRequest(BaseModel):
    extension: str = "1002"
    mode: str = "ai_voice"
    contact_name: Optional[str] = None
    context: Optional[str] = None


@router.post("/local-call")
async def trigger_karigar_local_call(payload: KarigarLocalCallRequest) -> dict:
    """
    Strictly sandboxed local-only AI voice call for KarigarKhata UI -> Asterisk ARI ('1001' or '1002').
    External numbers are rejected by AsteriskTelephonyProvider.originate_local_extension.
    """
    if payload.mode == "ai_voice":
        rtp_echo_server.configure_session(
            mode=payload.mode,
            contact_name=payload.contact_name,
            context=payload.context,
        )
    try:
        result = await AsteriskTelephonyProvider().originate_local_extension(
            payload.extension,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not result["initiated"] and result["status_code"] == 400:
        raise HTTPException(status_code=400, detail=result["detail"])
    return result


@router.get("/rtp-stats")
def get_karigar_voice_stats() -> dict:
    """Return live Asterisk ARI & RTP AI voice session stats for KarigarKhata UI."""
    return {
        "ari_ws_connected": ari_event_manager.connected,
        "active_bridges": len(ari_event_manager.active_bridges),
        "rtp": rtp_echo_server.stats(),
    }
