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
    assert "✨ *KarigarKhata — Karigar Work Update*" in data["karigar_notification"]["sms_text"]
    assert "_— KarigarKhata Desk_" in data["karigar_notification"]["sms_text"]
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
            if json["type"] == "text" and json["text"]["body"] == "trigger_190":
                return FakeResponse(401, {"error": {"code": 190, "message": "Invalid OAuth access token"}})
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

    exp_res = await client.send_text("9876543210", "trigger_190")
    assert exp_res["ok"] is False
    assert exp_res["error_code"] == 190
    assert "expired" in (exp_res["error"] or "").lower()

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


def test_custom_message_verbatim_newlines_and_bold(isolated_ops_env, monkeypatch: pytest.MonkeyPatch):
    client, _, _ = isolated_ops_env
    from app.services.ops_agent import whatsapp_client as wa_mod

    sent_bodies = []

    async def fake_send(to_phone: str, body: str):
        sent_bodies.append(body)
        return {
            "ok": True,
            "provider": "meta_whatsapp_cloud",
            "message_id": "wamid.CUSTOM",
            "error_code": None,
            "error": None,
            "needs_24h_unlock": False,
        }

    monkeypatch.setattr(wa_mod.whatsapp_client, "send_text", fake_send)
    custom = "Namaste *Priya*,\nYour *Bridal Necklace* (42.5g) is ready!\nVisit today."
    resp = client.post(
        "/api/ops-agent/run",
        json={
            "task_type": "customer_work_update",
            "payload": {
                "order_no": "#A-401",
                "customer_name": "Priya",
                "customer_phone": "9876543210",
                "channel": "whatsapp",
                "send_live": True,
                "custom_message": custom,
            },
        },
    )
    assert resp.status_code == 200
    assert sent_bodies[0] == custom
    assert resp.json()["sms_text"] == custom


@pytest.mark.asyncio
async def test_call_analyzer_redaction_and_wedding_risk():
    from app.services.ops_agent.call_analyzer import analyze_karigar_call

    transcript = (
        "Supplier fault and karigar excuse: labour charge ₹500 and wastage 3.5% caused an argument. "
        "Need 3 extra days to finish polishing."
    )
    ctx = {
        "order_id": "#A-501",
        "item": "Bridal Haram",
        "weight_grams": 42.5,
        "due_date": "2026-12-15",
        "wedding_date": "2026-12-17",
        "customer_name": "Kavya",
        "shop_name": "KarigarKhata",
    }
    res = await analyze_karigar_call(transcript, ctx, stage="on_deadline")
    assert res["on_track_for_deadline"] is False
    assert res["expected_ready_date"] == "2026-12-18"
    assert res["wedding_date_risk"] is True
    msg = res["customer_whatsapp_message"]
    assert "✨ *KarigarKhata — Delivery Schedule Update*" in msg
    assert "Namaste Kavya garu 🙏," in msg
    assert "🔨 *Current Stage:* Careful Handcrafting in Progress" in msg
    assert "📅 *Expected Ready:* *18 Dec 2026*" in msg
    assert "_— Team KarigarKhata_" in msg
    assert "42.5g" in msg
    # Customer-safe redaction: internal excuses, labour, wastage %, supplier fault must NOT leak
    c_low = msg.lower()
    for forbidden in ("excuse", "wastage", "labour", "₹500", "3.5%", "supplier fault", "argument"):
        assert forbidden not in c_low
    assert "ALERT" in res["owner_private_summary"]


def test_autopilot_analyze_and_followup_endpoints(isolated_ops_env, tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    client, _, _ = isolated_ops_env
    from app.services.ops_agent import autonomous_loop, whatsapp_client as wa_mod
    import httpx

    monkeypatch.setattr(autonomous_loop, "AUTOPILOT_STATE_FILE", tmp_path / "ops_autopilot_state.json")
    monkeypatch.setattr(autonomous_loop, "ops_audit_store", isolated_ops_env[1])

    monkeypatch.setattr(
        wa_mod.whatsapp_client,
        "send_text",
        AsyncMock(
            return_value={
                "ok": True,
                "provider": "meta_whatsapp_cloud",
                "message_id": "wamid.AP_1",
                "error_code": None,
                "error": None,
                "needs_24h_unlock": False,
            }
        ),
    )

    r1 = client.post(
        "/api/ops-agent/autopilot/analyze-and-notify",
        json={
            "order_id": "#A-601",
            "item": "Gold Bangles",
            "weight_grams": 28.0,
            "due_date": "2026-12-18",
            "karigar_name": "Suresh Das",
            "customer_name": "Meera",
            "customer_phone": "9876543210",
            "stage": "pre_deadline",
            "channel": "whatsapp",
            "auto_send": True,
            "call_transcript": "Polishing is 80% done, 28g bangles will be ready on time.",
        },
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["stage_status"] == "pre_deadline_sent"
    assert d1["delivery"]["sent"] is True
    assert d1["delivery"]["message_id"] == "wamid.AP_1"
    assert "✨ *KarigarKhata — Live Craftsmanship Update*" in d1["analysis"]["customer_whatsapp_message"]
    assert "Fine Polishing & Buffing (80% complete)" in d1["analysis"]["customer_whatsapp_message"]
    assert "_— Team KarigarKhata_" in d1["analysis"]["customer_whatsapp_message"]

    st = client.get("/api/ops-agent/autopilot/state/%23A-601")
    assert st.status_code == 200
    assert st.json()["stage_status"] == "pre_deadline_sent"

    # Mock outbound HTTP call to Voice Call Agent (zero direct imports)
    posted_urls = []

    class FakeVoiceResp:
        status_code = 200

        def json(self):
            return {"initiated": True, "call_id": "voice_call_99"}

    class FakeVoiceClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None):
            posted_urls.append((url, json))
            return FakeVoiceResp()

    monkeypatch.setattr(httpx, "AsyncClient", FakeVoiceClient)

    r2 = client.post(
        "/api/ops-agent/autopilot/deadline-followup",
        json={
            "order_id": "#A-601",
            "item": "Gold Bangles",
            "weight_grams": 28.0,
            "due_date": "2026-12-18",
            "karigar_name": "Suresh Das",
            "karigar_language": "Bengali",
            "customer_name": "Meera",
            "customer_phone": "9876543210",
            "channel": "whatsapp",
            "auto_send": True,
        },
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["call_initiated"] is True
    assert d2["stage_status"] == "followup_call_in_progress"
    assert posted_urls[0][0].endswith("/api/karigar-voice/local-call")


def test_autopilot_latest_call_and_preview_no_send(isolated_ops_env, tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    import json
    client, _, mock_sms = isolated_ops_env
    from app.services.ops_agent import autonomous_loop, whatsapp_client as wa_mod

    fake_calls_file = tmp_path / "call_logs.json"
    fake_calls_file.write_text(
        json.dumps(
            [
                {
                    "call_id": "call_phone_1",
                    "contact_name": "Chandu",
                    "karigar_phone": "+91 98765 43210",
                    "context": "Order #A-777",
                    "ended_at": "2026-12-11T18:00:00Z",
                    "duration_seconds": 45,
                    "status": "Completed",
                    "turns": [
                        {"role": "caller", "text": "Polishing is 80% done, necklace will be ready tomorrow."}
                    ],
                },
                {
                    "call_id": "call_name_2",
                    "contact_name": "Suresh Das",
                    "context": "Order #A-118",
                    "ended_at": "2026-12-11T18:10:00Z",
                    "duration_seconds": 30,
                    "status": "Completed",
                    "turns": [
                        {"role": "caller", "text": "Bangles finishing is at 90%, ready on time."}
                    ],
                },
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(autonomous_loop, "CALL_LOGS_FILE", fake_calls_file)
    monkeypatch.setattr(autonomous_loop, "AUTOPILOT_STATE_FILE", tmp_path / "ops_autopilot_state.json")

    # 1. Match by 10-digit phone
    r_phone = client.get("/api/ops-agent/autopilot/latest-call?karigar_phone=9876543210")
    assert r_phone.status_code == 200
    d_phone = r_phone.json()
    assert d_phone["found"] is True
    assert d_phone["call_id"] == "call_phone_1"
    assert "Polishing is 80% done" in d_phone["transcript"]

    # 2. Match by karigar_name fallback
    r_name = client.get("/api/ops-agent/autopilot/latest-call?karigar_name=Suresh%20Das")
    assert r_name.status_code == 200
    d_name = r_name.json()
    assert d_name["found"] is True
    assert d_name["call_id"] == "call_name_2"

    # 3. No match returns found=False cleanly
    r_none = client.get("/api/ops-agent/autopilot/latest-call?karigar_name=UnknownKarigar")
    assert r_none.status_code == 200
    assert r_none.json()["found"] is False

    # 4. No real call for Chandu -> returns no_call_found=True and empty customer_message (zero dummy fallback)
    mock_wa = AsyncMock()
    monkeypatch.setattr(wa_mod.whatsapp_client, "send_text", mock_wa)
    r_empty = client.post(
        "/api/ops-agent/autopilot/analyze-and-notify",
        json={
            "order_id": "#A-777",
            "item": "Bridal Necklace",
            "weight_grams": 32.0,
            "due_date": "2026-12-15",
            "karigar_name": "NoCallsKarigar",
            "karigar_phone": "9999900000",
            "customer_name": "Priya",
            "customer_phone": "9123456789",
            "stage": "pre_deadline",
            "channel": "whatsapp",
            "auto_send": True,
        },
    )
    assert r_empty.status_code == 200
    empty_res = r_empty.json()
    assert empty_res["no_call_found"] is True
    assert empty_res["customer_message"] == ""
    assert empty_res["delivery"] is None
    assert mock_wa.await_count == 0
    assert mock_sms.await_count == 0

    # 5. auto_send=False preview with real call for Suresh Das returns branded message without sending
    r_prev = client.post(
        "/api/ops-agent/autopilot/analyze-and-notify",
        json={
            "order_id": "#A-777",
            "item": "Bridal Necklace",
            "weight_grams": 32.0,
            "due_date": "2026-12-15",
            "karigar_name": "Suresh Das",
            "karigar_phone": "9876543210",
            "customer_name": "Priya",
            "customer_phone": "9123456789",
            "stage": "pre_deadline",
            "channel": "whatsapp",
            "auto_send": False,
        },
    )
    assert r_prev.status_code == 200
    prev = r_prev.json()
    assert prev["no_call_found"] is False
    assert prev["delivery"] is None
    assert "✨ *KarigarKhata — Live Craftsmanship Update*" in prev["customer_message"]
    assert "_— Team KarigarKhata_" in prev["customer_message"]
    assert mock_wa.await_count == 0
    assert mock_sms.await_count == 0



@pytest.mark.asyncio
async def test_call_analyzer_strict_zero_hallucination():
    from app.services.ops_agent.call_analyzer import analyze_karigar_call

    order_ctx = {
        "order_id": "#A-118",
        "item": "Bridal Necklace",
        "weight_grams": 32.5,
        "due_date": "2026-12-15",
        "customer_name": "Priya",
    }

    # 1. Vague transcript: must NEVER invent "setting", "65%", or "date_confirmed_in_call=True"
    vague_res = await analyze_karigar_call(
        "Coordinator: How is your work coming along?\nKarigar: yeah my work is going good",
        order_ctx,
        stage="pre_deadline",
    )
    assert vague_res["work_stage"] == "in_progress"
    assert vague_res["completion_pct"] is None
    assert vague_res["date_confirmed_in_call"] is False
    assert "setting" not in vague_res["customer_whatsapp_message"].lower()
    assert "65%" not in vague_res["customer_whatsapp_message"]
    assert "specific work stage" in vague_res["missing_details"]
    assert "completion %" in vague_res["missing_details"]
    assert "confirmed ready date" in vague_res["missing_details"]
    assert "32.5g" in vague_res["customer_whatsapp_message"]

    # 2. Explicit transcript: must capture spoken stage, %, and date accurately
    explicit_res = await analyze_karigar_call(
        "Coordinator: Status?\nKarigar: Polishing is 80% done, will be ready by tomorrow.",
        order_ctx,
        stage="pre_deadline",
    )
    assert explicit_res["work_stage"] == "polishing"
    assert explicit_res["completion_pct"] == 80
    assert explicit_res["date_confirmed_in_call"] is True
    assert "Polishing" in explicit_res["customer_whatsapp_message"]
    assert "80%" in explicit_res["customer_whatsapp_message"]
    assert "32.5g" in explicit_res["customer_whatsapp_message"]



@pytest.mark.asyncio
async def test_call_completion_watcher_auto_dispatches_once_and_respects_auto_send_flag(
    isolated_ops_env, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    import json
    from unittest.mock import AsyncMock
    import app.services.ops_agent.autonomous_loop as auto_mod
    import app.services.ops_agent.whatsapp_client as wa_mod

    client, _, _ = isolated_ops_env
    fake_logs = tmp_path / "call_logs.json"
    fake_logs.write_text(
        json.dumps(
            {
                "calls": [
                    {
                        "call_id": "hist_1",
                        "contact_name": "Suresh Das",
                        "status": "completed",
                        "turns": [{"role": "caller", "text": "Old historical call"}],
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(auto_mod, "CALL_LOGS_FILE", fake_logs)
    monkeypatch.setattr(auto_mod, "AUTOPILOT_STATE_FILE", tmp_path / "ops_autopilot_state.json")

    # Seed historical call IDs on startup so hist_1 is NOT re-sent
    seeded_count = auto_mod.seed_processed_call_ids_if_needed()
    assert seeded_count == 1

    mock_wa = AsyncMock(
        return_value={
            "ok": True,
            "provider": "meta_whatsapp_cloud",
            "message_id": "wamid.AUTO_1",
            "error_code": None,
            "error": None,
            "needs_24h_unlock": False,
        }
    )
    monkeypatch.setattr(wa_mod.whatsapp_client, "send_text", mock_wa)

    # 1. Save watch-config with auto_send=True
    wc_resp = client.post(
        "/api/ops-agent/autopilot/watch-config",
        json={
            "order_id": "#A-901",
            "item": "Kundan Choker",
            "weight_grams": 40.0,
            "due_date": "2026-12-20",
            "karigar_name": "Suresh Das",
            "karigar_phone": "9876543210",
            "customer_name": "Ananya",
            "customer_phone": "9123456789",
            "channel": "whatsapp",
            "auto_send": True,
            "stage": "pre_deadline",
        },
    )
    assert wc_resp.status_code == 200
    assert wc_resp.json()["watch_config"]["auto_send"] is True

    # 2. Append a newly completed call -> watcher tick auto-dispatches ONCE
    fake_logs.write_text(
        json.dumps(
            {
                "calls": [
                    {
                        "call_id": "hist_1",
                        "contact_name": "Suresh Das",
                        "status": "completed",
                        "turns": [{"role": "caller", "text": "Old historical call"}],
                    },
                    {
                        "call_id": "new_call_101",
                        "contact_name": "Suresh Das",
                        "karigar_phone": "+919876543210",
                        "status": "completed",
                        "turns": [
                            {"role": "ai", "text": "How is the Kundan Choker progressing?"},
                            {"role": "caller", "text": "Polishing is 80% done, ready tomorrow."},
                        ],
                    },
                ]
            }
        ),
        encoding="utf-8",
    )

    dispatched_1 = await auto_mod.process_new_completed_calls()
    assert len(dispatched_1) == 1
    assert dispatched_1[0]["delivery"]["sent"] is True
    assert dispatched_1[0]["state"]["auto_dispatched"] is True
    assert mock_wa.await_count == 1

    # 3. Second tick on same call_id must NOT duplicate
    dispatched_2 = await auto_mod.process_new_completed_calls()
    assert len(dispatched_2) == 0
    assert mock_wa.await_count == 1

    # 4. Disable auto_send=False -> new completed call must NOT auto-send
    client.post(
        "/api/ops-agent/autopilot/watch-config",
        json={
            "order_id": "#A-901",
            "item": "Kundan Choker",
            "weight_grams": 40.0,
            "due_date": "2026-12-20",
            "karigar_name": "Suresh Das",
            "karigar_phone": "9876543210",
            "customer_name": "Ananya",
            "customer_phone": "9123456789",
            "channel": "whatsapp",
            "auto_send": False,
            "stage": "pre_deadline",
        },
    )
    fake_logs.write_text(
        json.dumps(
            {
                "calls": [
                    {
                        "call_id": "new_call_102",
                        "contact_name": "Suresh Das",
                        "status": "completed",
                        "turns": [{"role": "caller", "text": "Polishing 90% done."}],
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    dispatched_3 = await auto_mod.process_new_completed_calls()
    assert len(dispatched_3) == 0
    assert mock_wa.await_count == 1



@pytest.mark.asyncio
async def test_real_call_logs_newest_first_single_watcher_and_stt_noise_stripping(
    isolated_ops_env, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    import json
    from unittest.mock import AsyncMock
    import app.services.ops_agent.autonomous_loop as auto_mod
    import app.services.ops_agent.whatsapp_client as wa_mod
    from app.services.ops_agent.call_analyzer import analyze_karigar_call

    client, _, _ = isolated_ops_env
    fake_logs = tmp_path / "call_logs.json"
    # Newest call at index 0, older call at index 1 (matching real call_logs.json layout)
    fake_logs.write_text(
        json.dumps(
            {
                "calls": [
                    {
                        "call_id": "1797059999.1",
                        "contact_name": "Local Caller",
                        "extension": "1002",
                        "status": "Completed",
                        "ended_at": "2026-12-12T05:10:00+00:00",
                        "turns": [
                            {"role": "ai", "text": "Hello Suresh, how is your work coming along?"},
                            {"role": "caller", "text": "Hello. Hello. Huh? Yeah, it's your buddy. Polishing is 85% done, ready tomorrow."},
                        ],
                    },
                    {
                        "call_id": "1796620907.3",
                        "contact_name": "Suresh Das",
                        "extension": "1002",
                        "status": "Completed",
                        "ended_at": "2026-12-07T05:22:38+00:00",
                        "turns": [
                            {"role": "caller", "text": "yeah my work is going good"},
                        ],
                    },
                ]
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(auto_mod, "CALL_LOGS_FILE", fake_logs)
    monkeypatch.setattr(auto_mod, "AUTOPILOT_STATE_FILE", tmp_path / "ops_autopilot_state.json")

    # 1. latest-call MUST return the genuinely newest Suresh Das call (2026-12-07) not fail, and newest overall if matched
    latest = client.get("/api/ops-agent/autopilot/latest-call?karigar_name=Suresh%20Das")
    assert latest.status_code == 200
    assert latest.json()["call_id"] == "1796620907.3"

    # 2. STT noise stripping removes "Hello. Hello. Huh?" and "it's your buddy"
    clean_res = await analyze_karigar_call(
        "Karigar: Hello. Hello. Huh? Yeah, it's your buddy. Polishing is 85% done, ready tomorrow.",
        {"order_id": "#A-118", "item": "Necklace", "weight_grams": 32.45, "due_date": "2026-12-15", "customer_name": "Nandini"},
    )
    assert "huh" not in clean_res["extracted_work_facts"].lower()
    assert "buddy" not in clean_res["extracted_work_facts"].lower()
    assert "Polishing" in clean_res["customer_safe_work_summary"]
    assert "85%" in clean_res["customer_safe_work_summary"]

    # 3. Single-active-watcher fallback matches SIP 1002 "Local Caller" call and dispatches ONCE
    mock_wa = AsyncMock(
        return_value={
            "ok": True,
            "provider": "meta_whatsapp_cloud",
            "message_id": "wamid.SIP_1",
            "error_code": None,
            "error": None,
            "needs_24h_unlock": False,
        }
    )
    monkeypatch.setattr(wa_mod.whatsapp_client, "send_text", mock_wa)
    client.post(
        "/api/ops-agent/autopilot/watch-config",
        json={
            "order_id": "#A-118",
            "item": "Necklace",
            "weight_grams": 32.45,
            "due_date": "2026-12-15",
            "karigar_name": "Suresh Das",
            "customer_name": "Nandini",
            "customer_phone": "+91 7893088895",
            "channel": "whatsapp",
            "auto_send": True,
            "stage": "pre_deadline",
        },
    )
    dispatched = await auto_mod.process_new_completed_calls()
    assert len(dispatched) == 2  # both unseen completed calls processed once, newest Local Caller matched via SIP 1002 fallback
    assert mock_wa.await_count == 2
