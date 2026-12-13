from __future__ import annotations

import base64
from datetime import datetime, timezone
import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.security_guard import require_owner_auth
from app.services.security.vault_crypto import encrypt_bytes
from app.services.security.vault_db import vault_db

router = APIRouter(
    prefix="/vault",
    tags=["Encrypted SQLite Vault"],
    dependencies=[Depends(require_owner_auth)],
)


class VaultStatePayload(BaseModel):
    shop: Optional[Dict[str, Any]] = None
    karigars: Optional[list] = None
    orders: Optional[list] = None
    ledger: Optional[list] = None
    savedContacts: Optional[list] = None
    settlements: Optional[list] = None


@router.get("/state")
def get_vault_state() -> dict:
    """Hydrate decrypted business state from SQLite vault."""
    state = vault_db.load_state()
    return {"has_data": state is not None, "state": state}


@router.put("/state")
def put_vault_state(payload: VaultStatePayload) -> dict:
    """Persist business state into AES-256-GCM encrypted SQLite tables."""
    saved_at = vault_db.save_state(payload.model_dump())
    return {"ok": True, "saved_at": saved_at}


@router.post("/backup-bundle")
def export_encrypted_backup_bundle() -> dict:
    """Export an AES-256-GCM encrypted snapshot suitable for Google Drive (drive.file) upload."""
    state = vault_db.load_state() or {}
    raw = json.dumps(state, ensure_ascii=False).encode("utf-8")
    encrypted_b64 = base64.b64encode(encrypt_bytes(raw)).decode("ascii")
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return {
        "ok": True,
        "filename": f"karigarkhata_vault_backup_{ts}.kkvault",
        "mime_type": "application/octet-stream",
        "scope": "https://www.googleapis.com/auth/drive.file",
        "bytes": len(encrypted_b64),
        "encrypted_bundle": encrypted_b64,
    }
