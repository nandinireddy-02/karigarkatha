from __future__ import annotations

import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.core.security_guard import require_owner_auth
from app.integrations.telephony.rtp_bridge import _RECORDINGS_DIR
from app.services.ops_agent.settlement_pdf import STATEMENTS_DIR
from app.services.security.signed_urls import (
    sanitize_media_filename,
    sign_media_url,
    verify_media_signature,
)
from app.services.security.vault_crypto import decrypt_file_bytes

router = APIRouter(prefix="/security", tags=["Security & Signed Media"])


@router.get("/signed-url")
def get_signed_media_url(
    resource_type: str = Query(..., pattern="^(recording|statement)$"),
    filename: str = Query(...),
    ttl: int = Query(default=300, ge=30, le=900),
    _: dict = Depends(require_owner_auth),
) -> dict:
    """Issue a 5-minute HMAC-SHA256 signed URL for encrypted .wav or .pdf access."""
    try:
        safe = sanitize_media_filename(filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return sign_media_url(resource_type=resource_type, filename=safe, ttl_seconds=ttl)


@router.get("/media/{resource_type}/{filename}")
def stream_signed_encrypted_media(
    resource_type: str,
    filename: str,
    token: str = Query(...),
    exp: int = Query(...),
) -> Response:
    """Verify HMAC-SHA256 signature & expiry, decrypt in-memory, and stream audio/PDF."""
    if not verify_media_signature(resource_type, filename, token, exp):
        raise HTTPException(status_code=403, detail="Signed media URL expired or invalid.")

    safe = sanitize_media_filename(filename)
    base_dir = _RECORDINGS_DIR if resource_type == "recording" else STATEMENTS_DIR
    target = (base_dir / safe).resolve()
    if not str(target).startswith(str(base_dir.resolve())):
        raise HTTPException(status_code=400, detail="Invalid media path")

    try:
        decrypted = decrypt_file_bytes(target)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Encrypted media not found") from exc

    media_type = "audio/wav" if resource_type == "recording" else "application/pdf"
    return Response(
        content=decrypted,
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{os.path.basename(safe)}"',
            "Cache-Control": "no-store",
        },
    )
