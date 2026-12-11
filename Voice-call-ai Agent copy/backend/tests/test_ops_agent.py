from __future__ import annotations

import asyncio
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import ops_agent as ops_agent_route
from app.services.ops_agent import audit_store
from app.services.ops_agent.audit_store import OpsAuditStore, SchedulerJobsStore, WorkRecordStore
from app.services.ops_agent.scheduler import ops_daily_scheduler
from app.services.otp import sms_gateway


@pytest.fixture()
def isolated_ops_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    audit_file = tmp_path / "ops_agent_audit.json"
    work_file = tmp_path / "karigar_work_records.json"
    sched_file = tmp_path / "ops_scheduled_jobs.json"

    test_audit = OpsAuditStore(path=audit_file)
    test_work = WorkRecordStore(path=work_file)
    test_sched = SchedulerJobsStore(path=sched_file)

    monkeypatch.setattr(audit_store, "ops_audit_store", test_audit)
    monkeypatch.setattr(audit_store, "work_record_store", test_work)
    monkeypatch.setattr(audit_store, "scheduler_jobs_store", test_sched)

    # Also patch imported references inside agent/task_tools/scheduler/route
    import app.services.ops_agent.agent as agent_mod
    import app.services.ops_agent.task_tools as tools_mod
    import app.services.ops_agent.scheduler as sched_mod

    monkeypatch.setattr(agent_mod, "ops_audit_store", test_audit)
    monkeypatch.setattr(tools_mod, "work_record_store", test_work)
    monkeypatch.setattr(sched_mod, "scheduler_jobs_store", test_sched)
    monkeypatch.setattr(ops_agent_route, "ops_audit_store", test_audit)

    mock_send = AsyncMock(
        return_value={
            "delivery_mode": "android_sms_gateway",
            "gateway_message_id": "msg_ops_123",
            "gateway_state": "Pending",
        }
    )
    monkeypatch.setattr(sms_gateway.sms_gateway_client, "send_sms", mock_send)

    app = FastAPI()
    app.include_router(ops_agent_route.router, prefix="/api")
    client = TestClient(app)
    return client, test_audit, mock_send


def test_sync_deadline_notify_both_and_audit(isolated_ops_env):
    client, test_audit, mock_send = isolated_ops_env
    resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "sync_deadline_notify_both",
            "payload": {
                "order_no": "#A-118",
                "item_name": "Bridal Necklace",
                "gold_grams": 12.5,
                "due_date": "2026-12-15",
                "karigar_name": "Suresh Das",
                "karigar_phone": "9876543210",
                "karigar_language": "Telugu",
                "customer_name": "Priya",
                "customer_phone": "9123456789",
                "send_real_sms": True,
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["both_dispatched"] is True
    assert data["karigar_notification"]["delivery"]["status"] == "sent"
    assert data["customer_notification"]["delivery"]["status"] == "sent"
    assert "12.50g" in data["karigar_notification"]["sms_text"]
    assert mock_send.await_count == 2
    assert test_audit.count() == 2


def test_karigar_reply_parse_and_wedding_risk(isolated_ops_env):
    client, _, _ = isolated_ops_env
    resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "karigar_reply_parse",
            "payload": {
                "order_no": "#A-121",
                "reply_text": "3 days more",
                "due_date": "2026-12-15",
                "wedding_date": "2026-12-19",
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["intent"] == "more_days"
    assert data["extra_days"] == 3
    assert data["expected_date"] == "2026-12-18"
    assert data["wedding_date_risk"] is True
    assert "HIGH PRIORITY" in (data["owner_warning"] or "")


def test_wastage_check_clean_and_flagged(isolated_ops_env):
    client, _, _ = isolated_ops_env
    clean_resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "wastage_check_notify",
            "payload": {
                "order_no": "#A-109",
                "karigar_name": "Ramesh",
                "karigar_language": "Hindi",
                "issued_grams": 20.0,
                "piece_grams": 19.2,
                "scrap_grams": 0.5,
                "agreed_wastage_pct": 2.0,
                "send_real_sms": False,
            },
        },
    )
    assert clean_resp.status_code == 200
    clean = clean_resp.json()
    assert clean["verdict"] == "clean"
    assert clean["loss_grams"] == 0.3
    assert clean["allowed_grams"] == 0.4
    assert clean["excess_grams"] == 0.0
    assert "0.30g" in clean["karigar_explanation"]

    flagged_resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "wastage_check_notify",
            "payload": {
                "order_no": "#A-110",
                "karigar_name": "Ramesh",
                "karigar_language": "English",
                "issued_grams": 20.0,
                "piece_grams": 18.5,
                "scrap_grams": 0.5,
                "agreed_wastage_pct": 2.0,
                "send_real_sms": False,
            },
        },
    )
    assert flagged_resp.status_code == 200
    flagged = flagged_resp.json()
    assert flagged["verdict"] == "flagged"
    assert flagged["loss_grams"] == 1.0
    assert flagged["excess_grams"] == 0.6
    assert "0.60g" in flagged["owner_explanation"]


def test_settlement_draft_notify(isolated_ops_env):
    client, _, _ = isolated_ops_env
    resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "settlement_draft_notify",
            "payload": {
                "karigar_name": "Suresh Das",
                "karigar_language": "English",
                "period": "December 2026",
                "opening_gold": 10.0,
                "given_gold": 25.0,
                "returned_gold": 22.5,
                "piece_grams": 21.0,
                "labour_per_gram": 400,
                "adjustments": 100,
                "flagged_excluded_grams": 0.5,
                "send_real_sms": False,
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["closing_gold"] == 12.5
    assert data["labour_due"] == 8400.0
    assert data["net_money_due"] == 8500.0
    assert data["status"] == "draft_pending_approval"
    assert "12.50g" in data["sms_text"]


def test_work_record_guard_consent_403_then_200(isolated_ops_env):
    client, _, _ = isolated_ops_env
    up = client.put(
        "/api/ops-agent/work-record/suresh",
        json={
            "karigar_name": "Suresh Das",
            "jobs_done": 14,
            "on_time_pct": 92.8,
            "avg_wastage_pct": 1.7,
            "flags": 1,
        },
    )
    assert up.status_code == 200

    blocked = client.get("/api/ops-agent/work-record/suresh/share")
    assert blocked.status_code == 403

    consent = client.post(
        "/api/ops-agent/work-record/suresh/consent",
        json={"consent_granted": True, "verification_token": "tok_abc", "masked_phone": "+91 ******3210"},
    )
    assert consent.status_code == 200
    assert consent.json()["record"]["consent_granted"] is True

    allowed = client.get("/api/ops-agent/work-record/suresh/share")
    assert allowed.status_code == 200
    assert "14 jobs done" in allowed.json()["share_summary"]


def test_translate_digit_safe(isolated_ops_env):
    client, _, _ = isolated_ops_env
    resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "translate_digit_safe",
            "payload": {
                "text": "Order #A-118 gold 12.50g due tomorrow. Balance ₹8,500 (91.6%).",
                "source_language": "English",
                "target_language": "Telugu",
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    translated = data["translated_text"]
    assert "12.50g" in translated
    assert "₹8,500" in translated
    assert "91.6%" in translated
    assert "#A-118" in translated


def test_scheduler_run_now_due_soon_and_risk(isolated_ops_env):
    client, _, _ = isolated_ops_env
    sync = client.post(
        "/api/ops-agent/scheduler/jobs",
        json={
            "jobs": [
                {
                    "order_no": "#A-201",
                    "karigar_id": "suresh",
                    "karigar_name": "Suresh Das",
                    "karigar_language": "Bengali",
                    "item_name": "Bridal Bangles",
                    "gold_grams": 18.25,
                    "due_date": "2026-12-13",
                    "wedding_date": "2026-12-14",
                    "status": "inProgress",
                }
            ]
        },
    )
    assert sync.status_code == 200

    run_resp = client.post(
        "/api/ops-agent/scheduler/run-now",
        json={"send_real_sms": False, "lead_days": 3, "reference_date": "2026-12-11"},
    )
    assert run_resp.status_code == 200
    summary = run_resp.json()
    assert summary["due_soon_count"] == 1
    assert summary["wedding_risk_count"] == 1
    assert len(summary["dispatched"]) == 1
    assert "18.25g" in summary["dispatched"][0]["sms_preview"]


def test_normalize_whatsapp_phone():
    from app.services.ops_agent.whatsapp_client import normalize_whatsapp_phone

    assert normalize_whatsapp_phone("+91 98765-43210") == "919876543210"
    assert normalize_whatsapp_phone("9876543210") == "919876543210"
    assert normalize_whatsapp_phone("09876543210") == "919876543210"
    with pytest.raises(ValueError):
        normalize_whatsapp_phone("12345")


@pytest.mark.asyncio
async def test_whatsapp_send_text_success_and_131047(monkeypatch: pytest.MonkeyPatch):
    import httpx
    from app.services.ops_agent.whatsapp_client import MetaWhatsAppClient

    client = MetaWhatsAppClient()
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "EAATestToken1234567890abcdef")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "123456789012345")

    captured_payloads = []

    class FakeResponse:
        def __init__(self, status_code: int, body: dict):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None, headers=None):
            captured_payloads.append((url, json, headers))
            if json["type"] == "text" and json["text"]["body"] == "trigger_131047":
                return FakeResponse(400, {"error": {"code": 131047, "message": "Re-engagement message"}})
            return FakeResponse(200, {"messages": [{"id": "wamid.HBgMOTE5ODc2NTQzMjEw"}]})

    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)

    ok_res = await client.send_text("+91 98765-43210", "Namaste Suresh")
    assert ok_res["ok"] is True
    assert ok_res["message_id"] == "wamid.HBgMOTE5ODc2NTQzMjEw"
    assert ok_res["needs_24h_unlock"] is False

    err_res = await client.send_text("9876543210", "trigger_131047")
    assert err_res["ok"] is False
    assert err_res["error_code"] == 131047
    assert err_res["needs_24h_unlock"] is True

    tpl_res = await client.send_template("9876543210", template_name="hello_world")
    assert tpl_res["ok"] is True
    assert captured_payloads[-1][1]["type"] == "template"
    assert captured_payloads[-1][1]["template"]["name"] == "hello_world"


def test_sync_deadline_notify_both_whatsapp_and_both_channels(isolated_ops_env, monkeypatch: pytest.MonkeyPatch):
    client, test_audit, mock_sms = isolated_ops_env
    from app.services.ops_agent import whatsapp_client as wa_mod

    mock_wa = AsyncMock(
        return_value={
            "ok": True,
            "provider": "meta_whatsapp_cloud",
            "message_id": "wamid.TEST_123",
            "error_code": None,
            "error": None,
            "needs_24h_unlock": False,
        }
    )
    monkeypatch.setattr(wa_mod.whatsapp_client, "send_text", mock_wa)

    # channel="whatsapp"
    r_wa = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "sync_deadline_notify_both",
            "payload": {
                "order_no": "#A-301",
                "item_name": "Haram",
                "gold_grams": 22.5,
                "due_date": "2026-12-15",
                "karigar_name": "Suresh",
                "karigar_phone": "9876543210",
                "karigar_language": "Telugu",
                "customer_name": "Lakshmi",
                "customer_phone": "9123456789",
                "channel": "whatsapp",
                "send_live": True,
            },
        },
    )
    assert r_wa.status_code == 200
    d_wa = r_wa.json()
    assert d_wa["both_dispatched"] is True
    assert d_wa["karigar_notification"]["delivery"]["message_id"] == "wamid.TEST_123"
    assert mock_wa.await_count == 2
    assert mock_sms.await_count == 0

    # channel="both"
    r_both = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "sync_deadline_notify_both",
            "payload": {
                "order_no": "#A-302",
                "item_name": "Bangles",
                "gold_grams": 14.0,
                "due_date": "2026-12-16",
                "karigar_name": "Ramesh",
                "karigar_phone": "9876543210",
                "karigar_language": "Hindi",
                "customer_name": "Anitha",
                "customer_phone": "9123456789",
                "channel": "both",
                "send_live": True,
            },
        },
    )
    assert r_both.status_code == 200
    d_both = r_both.json()
    assert d_both["both_dispatched"] is True
    assert d_both["karigar_notification"]["delivery"]["sms_result"]["status"] == "sent"
    assert d_both["karigar_notification"]["delivery"]["whatsapp_result"]["ok"] is True
    assert mock_wa.await_count == 4
    assert mock_sms.await_count == 2
    assert test_audit.count() == 4
