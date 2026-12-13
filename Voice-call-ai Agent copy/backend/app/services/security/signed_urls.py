from __future__ import annotations

import hashlib
import hmac
import os
import time
from typing import Dict

from app.services.security.vault_crypto import get_vault_master_key

ALLOWED_RESOURCE_TYPES = {"recording", "statement"}


def sanitize_media_filename(filename: str) -> str:
    raw = (filename or "").strip()
    if not raw or "/" in raw or "\\" in raw or ".." in raw:
        raise ValueError("Invalid media filename")
    base = os.path.basename(raw)
    if not base or base != raw or base.startswith("."):
        raise ValueError("Invalid media filename")
    return base


def _compute_sig(resource_type: str, filename: str, exp: int) -> str:
    key = get_vault_master_key()
    msg = f"{resource_type}:{filename}:{exp}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()


def sign_media_url(resource_type: str, filename: str, ttl_seconds: int = 300) -> Dict[str, object]:
    if resource_type not in ALLOWED_RESOURCE_TYPES:
        raise ValueError("Unsupported media resource_type")
    safe_name = sanitize_media_filename(filename)
    exp = int(time.time()) + max(10, int(ttl_seconds))
    token = _compute_sig(resource_type, safe_name, exp)
    return {
        "url": f"/api/security/media/{resource_type}/{safe_name}?token={token}&exp={exp}",
        "expires_in": ttl_seconds,
        "exp": exp,
    }


def verify_media_signature(resource_type: str, filename: str, token: str, exp: int) -> bool:
    if resource_type not in ALLOWED_RESOURCE_TYPES:
        return False
    try:
        safe_name = sanitize_media_filename(filename)
    except ValueError:
        return False
    if int(time.time()) > int(exp):
        return False
    expected = _compute_sig(resource_type, safe_name, int(exp))
    return hmac.compare_digest(expected, (token or "").strip())
