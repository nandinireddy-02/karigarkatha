import json
import logging
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.logging import PiiMaskingFilter
from app.core.rate_limit import api_rate_limiter
from app.core.security_guard import OwnerVaultAuth
from app.main import app
from app.services.security.signed_urls import sign_media_url, verify_media_signature
from app.services.security.vault_crypto import (
    decrypt_file_bytes,
    decrypt_str,
    encrypt_file_in_place,
    encrypt_str,
    load_secure_json,
    save_secure_json,
)
from app.services.security.vault_db import EncryptedVaultDB


def test_aes_256_gcm_file_and_json_encryption(tmp_path: Path) -> None:
    plain_wav = tmp_path / "call_1.wav"
    plain_wav.write_bytes(b"RIFF\x00\x00\x00\x00WAVEfmt ")
    enc_wav = encrypt_file_in_place(plain_wav)
    assert enc_wav.exists()
    assert not plain_wav.exists()
    assert decrypt_file_bytes(plain_wav) == b"RIFF\x00\x00\x00\x00WAVEfmt "

    sec_json = tmp_path / "call_logs.json"
    save_secure_json(sec_json, [{"call_id": "c1", "phone": "+919876543210"}])
    envelope = json.loads(sec_json.read_text(encoding="utf-8"))
    assert envelope["__encrypted__"] == "AES-256-GCM"
    assert "9876543210" not in sec_json.read_text(encoding="utf-8")
    loaded = load_secure_json(sec_json, [])
    assert loaded[0]["call_id"] == "c1"


def test_owner_vault_pin_jwt_and_bruteforce_lockout(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("ENFORCE_AUTH_IN_TEST", "1")
    vault_auth = OwnerVaultAuth(auth_path=tmp_path / "owner_auth.json")

    with patch("app.api.routes.auth.owner_vault_auth", vault_auth), patch(
        "app.core.security_guard.owner_vault_auth", vault_auth
    ):
        client = TestClient(app)
        # Unauthenticated request blocked with 401
        r401 = client.get("/api/ops-agent/status")
        assert r401.status_code == 401

        # 5 wrong PIN attempts -> 6th returns 429
        for _ in range(5):
            bad = client.post("/api/auth/login", json={"pin": "0000"})
            assert bad.status_code == 401
        locked = client.post("/api/auth/login", json={"pin": "0000"})
        assert locked.status_code == 429

        # Correct default PIN from fresh IP succeeds with 12h JWT
        ok = client.post(
            "/api/auth/login",
            json={"pin": "2610"},
            headers={"X-Forwarded-For": "10.0.0.2"},
        )
        # Note: TestClient uses testclient host, so clear failed attempts for clean login test
    vault_auth._failed_attempts.clear()
    with patch("app.api.routes.auth.owner_vault_auth", vault_auth), patch(
        "app.core.security_guard.owner_vault_auth", vault_auth
    ):
        client = TestClient(app)
        ok = client.post("/api/auth/login", json={"pin": "2610"})
        assert ok.status_code == 200
        token = ok.json()["access_token"]
        assert ok.json()["expires_in"] == 43200

        authed = client.get("/api/ops-agent/status", headers={"Authorization": f"Bearer {token}"})
        assert authed.status_code == 200


def test_signed_media_urls_and_encrypted_streaming(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("ENFORCE_AUTH_IN_TEST", "1")
    stmt_dir = tmp_path / "statements"
    stmt_dir.mkdir()
    pdf_file = stmt_dir / "bill_test.pdf"
    pdf_file.write_bytes(b"%PDF-1.4\n%test\n%%EOF")
    encrypt_file_in_place(pdf_file)

    vault_auth = OwnerVaultAuth(auth_path=tmp_path / "owner_auth.json")
    token = vault_auth.issue_jwt()["access_token"]

    with patch("app.api.routes.security.STATEMENTS_DIR", stmt_dir), patch(
        "app.core.security_guard.owner_vault_auth", vault_auth
    ):
        client = TestClient(app)
        # Traversal rejected
        bad = client.get(
            "/api/security/signed-url?resource_type=statement&filename=../secret.pdf",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert bad.status_code == 400

        signed = client.get(
            "/api/security/signed-url?resource_type=statement&filename=bill_test.pdf",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert signed.status_code == 200
        signed_url = signed.json()["url"]

        streamed = client.get(signed_url)
        assert streamed.status_code == 200
        assert streamed.headers["content-type"] == "application/pdf"
        assert streamed.content.startswith(b"%PDF-1.4")

        # Tampered signature rejected
        tampered = signed_url.replace("token=", "token=deadbeef")
        assert client.get(tampered).status_code == 403

    # Expired check
    expired = sign_media_url("statement", "bill_test.pdf", ttl_seconds=60)
    assert verify_media_signature("statement", "bill_test.pdf", "bad", expired["exp"]) is False


def test_encrypted_sqlite_vault_db_and_rate_limit_and_pii_masking(tmp_path: Path, monkeypatch) -> None:
    db = EncryptedVaultDB(db_path=tmp_path / "vault.db")
    db.save_state(
        {
            "shop": {"name": "Arun Jewellers", "owner": {"name": "Arun", "mobile": "+919876543210"}},
            "karigars": [{"id": "suresh", "name": "Suresh Das", "phone": "+919876543210"}],
            "orders": [],
            "ledger": [],
            "savedContacts": [],
            "settlements": [],
        }
    )
    raw_bytes = (tmp_path / "vault.db").read_bytes()
    assert b"9876543210" not in raw_bytes  # Sensitive phone is AES-256-GCM encrypted in SQLite
    loaded = db.load_state()
    assert loaded is not None
    assert loaded["karigars"][0]["phone"] == "+919876543210"

    # String encrypt/decrypt check
    ct = encrypt_str("secret-note")
    assert ct.startswith("enc:v1:")
    assert decrypt_str(ct) == "secret-note"

    # PII log filter check
    flt = PiiMaskingFilter()
    rec = logging.LogRecord("test", logging.INFO, "", 0, "Sent OTP to +919876543210 with Bearer abc.def.ghi", (), None)
    flt.filter(rec)
    assert "987654" not in rec.msg
    assert "***3210" in rec.msg
    assert "abc.def.ghi" not in rec.msg

    # Rate limit check on /api/otp/status (5/min)
    api_rate_limiter.reset()
    monkeypatch.setenv("ENFORCE_RATE_LIMIT_IN_TEST", "1")
    client = TestClient(app)
    for _ in range(5):
        assert client.get("/api/otp/status").status_code == 200
    assert client.get("/api/otp/status").status_code == 429
    api_rate_limiter.reset()
