import hashlib
import hmac
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.ops_agent import audit_store as audit_mod
from app.services.ops_agent import whatsapp_client as wa_mod
from app.services.ops_agent.audit_store import OpsAuditStore, SchedulerJobsStore


@pytest.mark.asyncio
async def test_5xx_retried_then_succeeds(monkeypatch):
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "EAATestToken1234567890abcdef")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "123456789012345")
    monkeypatch.setattr(wa_mod, "_BACKOFF_BASE_S", 0)
    calls = {"n": 0}

    class R:
        def __init__(self, code, body):
            self.status_code, self._b = code, body

        def json(self):
            return self._b

    class C:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, url, json=None, headers=None):
            calls["n"] += 1
            if calls["n"] < 3:
                return R(500, {"error": {"code": 131000, "message": "Something went wrong"}})
            return R(200, {"messages": [{"id": "wamid.X"}]})

    monkeypatch.setattr(httpx, "AsyncClient", C)
    res = await wa_mod.MetaWhatsAppClient().send_text("9876543210", "hi")
    assert res["ok"] and res["message_id"] == "wamid.X" and res["attempts"] == 3


@pytest.mark.asyncio
async def test_4xx_not_retried_and_131000_not_window(monkeypatch):
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "EAATestToken1234567890abcdef")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "123456789012345")
    monkeypatch.setattr(wa_mod, "_BACKOFF_BASE_S", 0)
    calls = {"n": 0}

    class R:
        status_code = 500
        def json(self): return {"error": {"code": 131000, "message": "x"}}

    class C:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, *a, **k):
            calls["n"] += 1
            return R()

    monkeypatch.setattr(httpx, "AsyncClient", C)
    res = await wa_mod.MetaWhatsAppClient().send_text("9876543210", "hi")
    assert not res["ok"] and res["needs_24h_unlock"] is False and calls["n"] == 3


def test_briefing_claim_is_idempotent(tmp_path: Path):
    st = SchedulerJobsStore(tmp_path / "jobs.json")
    assert st.claim_briefing("2026-01-01") is True
    st.finish_briefing("2026-01-01", ok=True)
    assert SchedulerJobsStore(tmp_path / "jobs.json").claim_briefing("2026-01-01") is False  # "restart"
    assert st.claim_briefing("2026-01-02") is True
    st.finish_briefing("2026-01-02", ok=False)
    assert st.claim_briefing("2026-01-02") and st.claim_briefing("2026-01-02")
    assert st.claim_briefing("2026-01-02") is False  # attempt budget spent


def test_webhook_updates_audit_without_downgrade(tmp_path: Path, monkeypatch):
    store = OpsAuditStore(tmp_path / "audit.json")
    store.append(task_type="t", event_type=None, target_role="owner", recipient_masked="***1",
                 channel="whatsapp", status="sent", summary="s", message_id="wamid.A")
    monkeypatch.setattr("app.api.routes.ops_agent.ops_audit_store", store)
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "s3cret")
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "vt")
    client = TestClient(app)

    def post(status, sig=None):
        body = json.dumps({"entry": [{"changes": [{"value": {"statuses": [{"id": "wamid.A", "status": status}]}}]}]}).encode()
        good = "sha256=" + hmac.new(b"s3cret", body, hashlib.sha256).hexdigest()
        return client.post("/api/ops-agent/whatsapp/webhook", content=body,
                           headers={"x-hub-signature-256": sig or good, "content-type": "application/json"})

    assert post("read").json()["updated"] == 1
    post("delivered")  # late, must not downgrade
    assert store.list_recent(1)[0]["delivery_status"] == "read"
    assert post("failed", sig="sha256=bad").status_code == 403
    r = client.get("/api/ops-agent/whatsapp/webhook",
                   params={"hub.mode": "subscribe", "hub.verify_token": "vt", "hub.challenge": "42"})
    assert r.text == "42"
