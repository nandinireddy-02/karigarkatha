from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
from pathlib import Path
import secrets
import threading
from typing import Any, Optional

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

logger = logging.getLogger(__name__)

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_MASTER_KEY_FILE = _BACKEND_ROOT / "data" / ".vault_master.key"
_KEY_LOCK = threading.Lock()
_CACHED_KEY: Optional[bytes] = None
_ENC_PREFIX = "enc:v1:"


def _derive_32_bytes(raw_str: str) -> bytes:
    cleaned = raw_str.strip()
    try:
        decoded = base64.urlsafe_b64decode(cleaned.encode("ascii"))
        if len(decoded) == 32:
            return decoded
    except Exception:
        pass
    try:
        decoded_std = base64.b64decode(cleaned.encode("ascii"))
        if len(decoded_std) == 32:
            return decoded_std
    except Exception:
        pass
    if len(cleaned) == 64:
        try:
            return bytes.fromhex(cleaned)
        except ValueError:
            pass
    return hashlib.sha256(cleaned.encode("utf-8")).digest()


def get_vault_master_key() -> bytes:
    """Load VAULT_MASTER_KEY from env or auto-generate & persist a 32-byte key (chmod 0600)."""
    global _CACHED_KEY
    env_val = os.getenv("VAULT_MASTER_KEY", "").strip()
    if env_val:
        return _derive_32_bytes(env_val)

    with _KEY_LOCK:
        if _CACHED_KEY is not None:
            return _CACHED_KEY
        if _MASTER_KEY_FILE.exists():
            raw = _MASTER_KEY_FILE.read_text(encoding="utf-8").strip()
            if raw:
                _CACHED_KEY = _derive_32_bytes(raw)
                return _CACHED_KEY

        _MASTER_KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
        key_bytes = secrets.token_bytes(32)
        b64 = base64.urlsafe_b64encode(key_bytes).decode("ascii")
        _MASTER_KEY_FILE.write_text(b64, encoding="utf-8")
        try:
            os.chmod(_MASTER_KEY_FILE, 0o600)
        except OSError:
            pass
        _CACHED_KEY = key_bytes
        return _CACHED_KEY


def encrypt_bytes(plaintext: bytes) -> bytes:
    key = get_vault_master_key()
    nonce = os.urandom(12)
    ct = AESGCM(key).encrypt(nonce, plaintext, None)
    return nonce + ct


def decrypt_bytes(blob: bytes) -> bytes:
    if len(blob) < 28:
        raise ValueError("Invalid encrypted blob length")
    key = get_vault_master_key()
    nonce, ct = blob[:12], blob[12:]
    return AESGCM(key).decrypt(nonce, ct, None)


def encrypt_file_in_place(src_path: Path) -> Path:
    """Encrypt `src_path` to `<src_path>.enc` atomically and remove plaintext `src_path`."""
    enc_path = Path(f"{src_path}.enc")
    raw = src_path.read_bytes()
    encrypted = encrypt_bytes(raw)
    tmp_path = Path(f"{enc_path}.tmp")
    tmp_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path.write_bytes(encrypted)
    os.replace(tmp_path, enc_path)
    try:
        src_path.unlink(missing_ok=True)
    except OSError as exc:
        logger.warning("Could not remove plaintext file %s: %s", src_path, exc)
    return enc_path


def decrypt_file_bytes(base_path: Path) -> bytes:
    """Read and decrypt `<base_path>.enc`, or fall back cleanly to plaintext `base_path`."""
    enc_path = Path(f"{base_path}.enc")
    if enc_path.exists():
        return decrypt_bytes(enc_path.read_bytes())
    if base_path.exists():
        return base_path.read_bytes()
    raise FileNotFoundError(f"Neither encrypted nor plaintext file found for {base_path.name}")


def encrypt_str(value: Optional[str]) -> str:
    if value is None:
        return ""
    raw = str(value)
    if not raw:
        return ""
    if raw.startswith(_ENC_PREFIX):
        return raw
    blob = encrypt_bytes(raw.encode("utf-8"))
    return _ENC_PREFIX + base64.urlsafe_b64encode(blob).decode("ascii")


def decrypt_str(value: Optional[str]) -> str:
    if value is None:
        return ""
    raw = str(value)
    if not raw.startswith(_ENC_PREFIX):
        return raw
    b64 = raw[len(_ENC_PREFIX) :]
    blob = base64.urlsafe_b64decode(b64.encode("ascii"))
    return decrypt_bytes(blob).decode("utf-8")


def save_secure_json(path: Path, data: Any) -> None:
    """Encrypt JSON payload with AES-256-GCM and write atomically."""
    path.parent.mkdir(parents=True, exist_ok=True)
    raw_json = json.dumps(data, ensure_ascii=False).encode("utf-8")
    encrypted_b64 = base64.b64encode(encrypt_bytes(raw_json)).decode("ascii")
    envelope = {
        "__encrypted__": "AES-256-GCM",
        "payload": encrypted_b64,
    }
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(envelope, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def load_secure_json(path: Path, default: Any) -> Any:
    """Load either AES-256-GCM encrypted JSON envelope or legacy plaintext JSON."""
    if not path.exists():
        return default
    raw_text = path.read_text(encoding="utf-8")
    if not raw_text.strip():
        return default
    parsed = json.loads(raw_text)
    if isinstance(parsed, dict) and parsed.get("__encrypted__") == "AES-256-GCM" and parsed.get("payload"):
        blob = base64.b64decode(str(parsed["payload"]).encode("ascii"))
        plain_bytes = decrypt_bytes(blob)
        return json.loads(plain_bytes.decode("utf-8"))
    return parsed
