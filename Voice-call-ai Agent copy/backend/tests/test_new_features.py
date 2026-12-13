from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.ops_agent.audit_store import OpsAuditStore
from app.services.rag.call_memory_rag import CallMemoryRAG


def test_order_progress_endpoint_syncs_rag_stage_pct_and_delays(tmp_path: Path) -> None:
    rag = CallMemoryRAG(
        index_path=tmp_path / "call_rag_index.json",
        call_logs_path=tmp_path / "call_logs.json",
    )
    rag.index_call_record(
        {
            "call_id": "p-1",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-10T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Slight delay, stone setting 60%, ready 2026-12-14."}],
        }
    )
    rag.index_call_record(
        {
            "call_id": "p-2",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-12T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Pushed again, polishing 85% done, ready 2026-12-16."}],
        }
    )

    with patch("app.api.routes.ops_agent.call_memory_rag", rag):
        client = TestClient(app)
        resp = client.get("/api/ops-agent/order-progress")
        assert resp.status_code == 200
        orders = resp.json()["orders"]
        assert "#A-118" in orders
        item = orders["#A-118"]
        assert item["work_stage"] == "polishing"
        assert item["completion_pct"] == 85
        assert item["promised_deadline"] == "2026-12-16"
        assert item["delay_count"] == 2
        assert item["ai_verified"] is True


def test_morning_briefing_dry_run_includes_due_wedding_and_rag_delays(tmp_path: Path) -> None:
    rag = CallMemoryRAG(
        index_path=tmp_path / "call_rag_index.json",
        call_logs_path=tmp_path / "call_logs.json",
    )
    rag.index_call_record(
        {
            "call_id": "mb-1",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-10T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Delayed, ready 2026-12-14."}],
        }
    )
    rag.index_call_record(
        {
            "call_id": "mb-2",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-12T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Pending again, ready 2026-12-16."}],
        }
    )

    ist = timezone(timedelta(hours=5, minutes=30))
    today_str = datetime.now(ist).date().isoformat()
    wedding_str = (datetime.now(ist).date() + timedelta(days=1)).isoformat()

    with patch("app.services.ops_agent.morning_briefing.call_memory_rag", rag):
        client = TestClient(app)
        resp = client.post(
            "/api/ops-agent/morning-briefing/send",
            json={
                "dry_run": True,
                "orders": [
                    {
                        "order_no": "#A-118",
                        "karigar_name": "Suresh Das",
                        "due_date": today_str,
                        "wedding_date": wedding_str,
                        "status": "inProgress",
                    }
                ],
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["dry_run"] is True
        assert data["due_count"] == 1
        assert data["wedding_risk_count"] == 1
        assert len(data["rag_delay_alerts"]) == 1
        assert data["rag_delay_alerts"][0]["delay_count"] == 2
        assert "Owner Briefing" in data["message"]
        assert "2x delays" in data["message"]


def test_settlement_statement_generates_valid_pdf_and_logs_whatsapp(tmp_path: Path) -> None:
    audit_store = OpsAuditStore(path=tmp_path / "ops_audit.json")
    stmt_dir = tmp_path / "statements"
    captured_calls: list[dict] = []

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self) -> dict:
            return self._payload

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url: str, **kwargs):
            captured_calls.append({"url": url, **kwargs})
            if url.endswith("/media"):
                return _FakeResp(200, {"id": "media_pdf_987"})
            return _FakeResp(200, {"messages": [{"id": "wamid.doc123"}]})

    with (
        patch("app.services.ops_agent.settlement_pdf.STATEMENTS_DIR", stmt_dir),
        patch("app.api.routes.ops_agent.STATEMENTS_DIR", stmt_dir),
        patch("app.api.routes.ops_agent.ops_audit_store", audit_store),
        patch("app.services.ops_agent.whatsapp_client.whatsapp_client.is_configured", return_value=True),
        patch("app.services.ops_agent.whatsapp_client.whatsapp_client._token", return_value="test-wa-token-123456"),
        patch("app.services.ops_agent.whatsapp_client.whatsapp_client._phone_number_id", return_value="1044314008771667"),
        patch("app.services.ops_agent.whatsapp_client.httpx.AsyncClient", _FakeAsyncClient),
    ):
        client = TestClient(app)
        resp = client.post(
            "/api/ops-agent/settlement/statement",
            json={
                "karigar_name": "Suresh Das",
                "karigar_phone": "+919876543210",
                "order_id": "November",
                "pieces_returned": 2,
                "gold_issued_g": 40.0,
                "gold_returned_g": 35.12,
                "wastage_pct": 2.0,
                "pure_gold_balance_g": 4.08,
                "labour_inr": 17560,
                "otp_id": "otp_test_001",
                "send_whatsapp": True,
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["delivery_mode"] == "pdf_document"
        assert data["media_id"] == "media_pdf_987"
        assert data["whatsapp_sent"] is True
        assert data["whatsapp_message_id"] == "wamid.doc123"
        assert len(captured_calls) == 2
        assert captured_calls[0]["url"].endswith("/media")
        assert captured_calls[0]["files"]["file"][0] == "KarigarKhata_Settlement_November.pdf"
        assert captured_calls[1]["url"].endswith("/messages")
        assert captured_calls[1]["json"]["type"] == "document"
        assert captured_calls[1]["json"]["document"]["id"] == "media_pdf_987"
        pdf_file = stmt_dir / data["filename"]
        assert pdf_file.exists()
        raw_bytes = pdf_file.read_bytes()
        assert raw_bytes.startswith(b"%PDF-")
        assert len(raw_bytes) > 500

        dl = client.get(data["pdf_url"])
        assert dl.status_code == 200
        assert dl.headers["content-type"] == "application/pdf"
        assert dl.content.startswith(b"%PDF-")

        audits = audit_store.list_recent()
        assert len(audits) == 1
        assert audits[0]["task_type"] == "settlement_pdf_statement"
