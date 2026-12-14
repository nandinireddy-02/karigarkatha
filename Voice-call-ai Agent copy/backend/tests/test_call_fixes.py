from datetime import date

from app.services.ops_agent.call_analyzer import _apply_commitment
from app.services.ops_agent.date_extract import extract_delivery_commitment
from app.services.rag.call_memory_rag import CallMemoryRAG
from app.services.speech.lyzr_voice_pipeline import CreditSafeLyzrBrain

TODAY = date(2026, 12, 14)


def test_extracts_exact_dates():
    assert extract_delivery_commitment("ready on 18th December", TODAY)["iso"] == "2026-12-18"
    assert extract_delivery_commitment("2026-12-18", TODAY)["iso"] == "2026-12-18"
    r = extract_delivery_commitment("tomorrow evening 5 PM", TODAY)
    assert r["iso"] == "2026-12-15" and "5 PM" in r["display"]
    assert extract_delivery_commitment("day after tomorrow", TODAY)["iso"] == "2026-12-16"
    assert extract_delivery_commitment("కల్లా రేపు సాయంత్రం 5 గంటలకు", TODAY)["iso"] == "2026-12-15"
    assert extract_delivery_commitment("no date", TODAY)["date"] is None


def test_message_contains_exact_date():
    c = extract_delivery_commitment("18 Dec at 5 pm", TODAY)
    res = _apply_commitment(
        {"customer_whatsapp_message": "hi\n📅 *Scheduled Due Date:* *10 Dec 2026*\n\n_— Team KarigarKhata_"},
        c,
        {"due_date": "2026-12-20"},
    )
    assert "18 Dec 2026, 5 PM" in res["customer_whatsapp_message"]
    assert "10 Dec" not in res["customer_whatsapp_message"]
    assert res["confirmed_deadline"] == "18 Dec 2026, 5 PM"


def test_new_call_has_no_last_call_reference():
    rag = {"matched_calls_count": 0, "last_promised_deadline": "18 Dec", "retrieved_calls": []}
    g = CreditSafeLyzrBrain.build_greeting("Suresh Das", "English", {"item": "Necklace", "order_id": "#A-1"}, rag)
    assert "last call" not in g.lower()


def test_rag_does_not_leak_other_karigar(tmp_path, monkeypatch):
    r = CallMemoryRAG.__new__(CallMemoryRAG)
    import threading

    r._lock = threading.RLock()
    r._load_index_unlocked = lambda: {
        "calls": {"c1": {"call_id": "c1", "karigar_name": "Ramesh M.", "order_id": "#A-9", "promised_deadline": "tomorrow"}},
        "chunks": [],
    }
    out = r.get_precall_memory_brief(karigar_name="Suresh Das", order_id="#A-1")
    assert out["matched_calls_count"] == 0
