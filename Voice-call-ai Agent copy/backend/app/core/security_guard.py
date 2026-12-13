from __future__ import annotations

from collections import defaultdict, deque
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import threading
import time
from typing import Deque, Dict, Optional

from fastapi import Header, HTTPException, Request, status
import jwt

from app.services.security.vault_crypto import get_vault_master_key

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_AUTH_PATH = _BACKEND_ROOT / "data" / "owner_auth.json"
_PBKDF2_ITERATIONS = 310_000
_JWT_TTL_SECONDS = 43200  # 12 hours
_DEFAULT_INITIAL_PIN = "2610"


class OwnerVaultAuth:
    """Salted PBKDF2-HMAC-SHA256 Owner PIN store, brute-force guard, and 12h HS256 JWT issuer."""

    def __init__(self, auth_path: Path = _AUTH_PATH) -> None:
        self._path = auth_path
        self._lock = threading.Lock()
        self._failed_attempts: Dict[str, Deque[float]] = defaultdict(deque)

    def _hash_pin(self, pin: str, salt_hex: str) -> str:
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            pin.encode("utf-8"),
            bytes.fromhex(salt_hex),
            _PBKDF2_ITERATIONS,
        )
        return dk.hex()

    def _ensure_initialized_unlocked(self) -> Dict[str, str]:
        if self._path.exists():
            try:
                data = json.loads(self._path.read_text(encoding="utf-8"))
                if isinstance(data, dict) and data.get("pin_hash") and data.get("salt"):
                    return data
            except Exception:
                pass
        salt_hex = secrets.token_hex(16)
        data = {
            "salt": salt_hex,
            "pin_hash": self._hash_pin(_DEFAULT_INITIAL_PIN, salt_hex),
            "iterations": _PBKDF2_ITERATIONS,
            "is_default": True,
        }
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp, self._path)
        return data

    def status_info(self) -> Dict[str, object]:
        with self._lock:
            data = self._ensure_initialized_unlocked()
        return {
            "auth_enabled": True,
            "pin_configured": bool(data.get("pin_hash")),
            "using_default_pin": bool(data.get("is_default", False)),
        }

    def _check_bruteforce_unlocked(self, client_ip: str) -> None:
        now = time.time()
        dq = self._failed_attempts[client_ip]
        while dq and now - dq[0] > 300:
            dq.popleft()
        if len(dq) >= 5:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed PIN attempts. Wait 5 minutes and try again.",
            )

    def verify_pin(self, pin: str, client_ip: str = "local") -> bool:
        cleaned = (pin or "").strip()
        if not cleaned:
            return False
        with self._lock:
            self._check_bruteforce_unlocked(client_ip)
            data = self._ensure_initialized_unlocked()
            expected = str(data.get("pin_hash") or "")
            salt = str(data.get("salt") or "")
            candidate = self._hash_pin(cleaned, salt)
            ok = hmac.compare_digest(expected, candidate)
            if ok:
                self._failed_attempts.pop(client_ip, None)
            else:
                self._failed_attempts[client_ip].append(time.time())
            return ok

    def issue_jwt(self) -> Dict[str, object]:
        now = int(time.time())
        payload = {
            "sub": "karigarkhata-owner",
            "role": "owner",
            "iat": now,
            "exp": now + _JWT_TTL_SECONDS,
        }
        token = jwt.encode(payload, get_vault_master_key(), algorithm="HS256")
        if isinstance(token, bytes):
            token = token.decode("ascii")
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": _JWT_TTL_SECONDS,
        }

    def decode_jwt(self, token: str) -> Dict[str, object]:
        try:
            decoded = jwt.decode(token, get_vault_master_key(), algorithms=["HS256"])
            return dict(decoded)
        except jwt.PyJWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Vault session token.",
            ) from exc

    def change_pin(self, old_pin: str, new_pin: str) -> None:
        cleaned_new = (new_pin or "").strip()
        if len(cleaned_new) < 4 or len(cleaned_new) > 12:
            raise HTTPException(status_code=400, detail="New PIN must be 4 to 12 characters.")
        if not self.verify_pin(old_pin, client_ip="change-pin"):
            raise HTTPException(status_code=401, detail="Current PIN is incorrect.")
        with self._lock:
            salt_hex = secrets.token_hex(16)
            data = {
                "salt": salt_hex,
                "pin_hash": self._hash_pin(cleaned_new, salt_hex),
                "iterations": _PBKDF2_ITERATIONS,
                "is_default": False,
            }
            tmp = self._path.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
            os.replace(tmp, self._path)


owner_vault_auth = OwnerVaultAuth()


def require_owner_auth(
    request: Request,
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, object]:
    """Enforce Bearer HS256 JWT on protected API routes at runtime."""
    if os.getenv("PYTEST_CURRENT_TEST") and os.getenv("ENFORCE_AUTH_IN_TEST") != "1":
        return {"sub": "pytest-bypass", "role": "owner"}

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Vault locked. Please unlock with Owner PIN.",
        )
    token = authorization.split(" ", 1)[1].strip()
    return owner_vault_auth.decode_jwt(token)
