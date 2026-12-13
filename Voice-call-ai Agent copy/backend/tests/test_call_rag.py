import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.rag.call_memory_rag import CallMemoryRAG
from app.services.speech.lyzr_voice_pipeline import CreditSafeLyzrBrain


def _make_rag(tmp_path: Path) -> CallMemoryRAG:
    return CallMemoryRAG(
        index_path=tmp_path / "call_rag_index.json",
        call_logs_path=tmp_path / "call_logs.json",
    )


def test_cross_karigar_isolation(tmp_path: Path) -> None:
    rag = _make_rag(tmp_path)
    rag.index_call_record(
        {
            "call_id": "c-suresh-1",
            "contact_name": "Suresh Das",
            "karigar_phone": "+919876543210",
            "order_id": "#A-118",
            "item": "Necklace",
            "weight_grams": 32.5,
            "started_at": "2026-12-10T10:00:00+00:00",
            "turns": [
                {"role": "ai", "text": "Namaste Suresh, calling from KarigarKhata."},
                {"role": "caller", "text": "Hello. Hello. Huh?"},
                {"role": "caller", "text": "Stone setting is 70% done, ready tomorrow evening."},
            ],
            "audio_url": "/api/karigar-voice/call-logs/c-suresh-1/audio",
        }
    )
    rag.index_call_record(
        {
            "call_id": "c-ramesh-1",
            "contact_name": "Ramesh M.",
            "karigar_phone": "+919111122222",
            "order_id": "#B-202",
            "item": "Bangles",
            "weight_grams": 18.0,
            "started_at": "2026-12-11T10:00:00+00:00",
            "turns": [
                {"role": "caller", "text": "Polishing is 90% done, ready Friday 5pm."},
            ],
        }
    )

    ramesh_mem = rag.get_precall_memory_brief(karigar_name="Ramesh M.", karigar_phone="9111122222")
    assert ramesh_mem["matched_calls_count"] == 1
    assert all(c["call_id"] == "c-ramesh-1" for c in ramesh_mem["retrieved_calls"])
    assert "Suresh" not in ramesh_mem["memory_brief"]
    assert "#A-118" not in ramesh_mem["memory_brief"]


def test_hybrid_ranking_and_recency_newest_order_first(tmp_path: Path) -> None:
    rag = _make_rag(tmp_path)
    # Older matching order
    rag.index_call_record(
        {
            "call_id": "c-old",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "item": "Necklace",
            "weight_grams": 32.5,
            "started_at": "2026-12-01T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Casting started 20%, ready Friday."}],
        }
    )
    # Newer non-matching order
    rag.index_call_record(
        {
            "call_id": "c-other-order",
            "contact_name": "Suresh Das",
            "order_id": "#A-999",
            "item": "Ring",
            "weight_grams": 8.0,
            "started_at": "2026-12-11T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Ring polishing done."}],
        }
    )
    # Newest matching order -> MUST rank #1
    rag.index_call_record(
        {
            "call_id": "c-newest-match",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "item": "Necklace",
            "weight_grams": 32.5,
            "started_at": "2026-12-13T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Polishing is 85% done, ready tomorrow 6pm."}],
        }
    )

    mem = rag.get_precall_memory_brief(
        karigar_name="Suresh Das",
        order_id="#A-118",
        item="Necklace",
        weight_grams=32.5,
    )
    assert mem["retrieved_calls"][0]["call_id"] == "c-newest-match"


def test_temporal_delay_count_and_unresolved_gap_detection(tmp_path: Path) -> None:
    rag = _make_rag(tmp_path)
    # Call 1: initial deadline
    rag.index_call_record(
        {
            "call_id": "c-1",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-10T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Setting 50% done, will deliver 2026-12-11."}],
        }
    )
    # Call 2: pushed deadline #1 + delay keyword
    rag.index_call_record(
        {
            "call_id": "c-2",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-11T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Slight delay, pushed to 2026-12-13."}],
        }
    )
    # Call 3: pushed deadline #2 + vague update ("work is going good")
    rag.index_call_record(
        {
            "call_id": "c-3",
            "contact_name": "Suresh Das",
            "order_id": "#A-118",
            "started_at": "2026-12-12T10:00:00+00:00",
            "turns": [{"role": "caller", "text": "Need more time, work is going good."}],
        }
    )

    mem = rag.get_precall_memory_brief(karigar_name="Suresh Das", order_id="#A-118")
    assert mem["delay_count"] == 2
    assert len(mem["unresolved_questions"]) == 3  # missing stage, %, and ready date on vague c-3
    assert "Delays" in mem["memory_brief"]


def test_idempotent_indexing_and_precall_injection(tmp_path: Path) -> None:
    logs_path = tmp_path / "call_logs.json"
    logs_path.write_text(
        json.dumps(
            [
                {
                    "call_id": "c-idem-1",
                    "contact_name": "Suresh Das",
                    "order_id": "#A-118",
                    "item": "Necklace",
                    "weight_grams": 32.5,
                    "started_at": "2026-12-12T09:00:00+00:00",
                    "turns": [
                        {"role": "ai", "text": "Namaste Suresh, calling from KarigarKhata."},
                        {"role": "caller", "text": "Hello. Hello. Huh?"},
                        {"role": "caller", "text": "Polishing 80% done, ready tomorrow 5pm."},
                    ],
                }
            ]
        ),
        encoding="utf-8",
    )
    rag = CallMemoryRAG(index_path=tmp_path / "call_rag_index.json", call_logs_path=logs_path)
    first = rag.backfill_from_call_logs()
    second = rag.backfill_from_call_logs()
    assert first["total_indexed_calls"] == 1
    assert second["total_indexed_calls"] == 1

    raw_idx = json.loads((tmp_path / "call_rag_index.json").read_text(encoding="utf-8"))
    assert len(raw_idx["calls"]) == 1
    assert len(raw_idx["chunks"]) == 1  # STT filler turn was stripped

    mem = rag.get_precall_memory_brief(karigar_name="Suresh Das", order_id="#A-118")
    greeting = CreditSafeLyzrBrain.build_greeting(
        contact_name="Suresh Das",
        language="English",
        order_record={"order_id": "#A-118", "item": "Necklace"},
        rag_memory=mem,
    )
    assert "tomorrow 5pm" in greeting

    # Verify generate_reply injects [PRE-CALL MEMORY BRIEF] into base_prompt
    brain = CreditSafeLyzrBrain()
    captured = {}

    async def _fake_turn(**kwargs):
        captured["base_prompt"] = kwargs.get("base_prompt", "")

        class _R:
            success = True
            response_text = "Got it, thank you. [END_CALL]"
            error_message = None

        return _R()

    import asyncio

    with (
        patch("app.services.speech.lyzr_voice_pipeline.settings.LYZR_API_KEY", "test-key"),
        patch("app.services.speech.lyzr_voice_pipeline.settings.LYZR_AGENT_ID", "test-agent"),
        patch("app.services.speech.lyzr_voice_pipeline.lyzr_voice_service.run_conversation_turn", side_effect=_fake_turn),
    ):
        reply = asyncio.run(
            brain.generate_reply(
                call_id="c-live-1",
                user_text="It is almost ready.",
                contact_name="Suresh Das",
                language="English",
                rag_memory=mem,
            )
        )
    assert reply == "Got it, thank you."
    assert "[PRE-CALL MEMORY BRIEF]:" in captured["base_prompt"]

    # Verify HTTP endpoints exist & respond 200
    client = TestClient(app)
    resp = client.get("/api/karigar-voice/rag-memory?karigar_name=Suresh")
    assert resp.status_code == 200
    assert "total_indexed_calls" in resp.json()
