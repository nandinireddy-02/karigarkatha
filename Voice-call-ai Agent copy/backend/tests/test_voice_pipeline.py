import asyncio
import math
import struct
from unittest.mock import AsyncMock, patch

import pytest

from app.core.config import settings
from app.integrations.lyzr.schemas import LyzrChatResponse
from app.integrations.telephony.asterisk import AsteriskTelephonyProvider
from app.integrations.telephony.rtp_bridge import (
    RtpEchoBridgeServer,
    VAD_MIN_SPEECH_FRAMES,
    VAD_SILENCE_END_FRAMES,
)
from app.services.speech.lyzr_voice_pipeline import (
    CreditSafeLyzrBrain,
    pcm16_8k_to_ulaw,
    pcm16_to_ulaw_8k,
    ulaw_to_pcm16_16k,
    ulaw_to_pcm16_8k,
)


def _make_ulaw_tone(samples: int = 160, amplitude: int = 12000) -> bytes:
    pcm = b"".join(
        struct.pack("<h", int(amplitude * math.sin(2 * math.pi * 440 * i / 8000)))
        for i in range(samples)
    )
    return pcm16_8k_to_ulaw(pcm)


def _make_ulaw_silence(samples: int = 160) -> bytes:
    return b"\xff" * samples


def test_ulaw_pcm16_roundtrip_lengths():
    ulaw_in = _make_ulaw_tone(160)
    assert len(ulaw_in) == 160

    pcm8k = ulaw_to_pcm16_8k(ulaw_in)
    assert len(pcm8k) == 320

    pcm16k = ulaw_to_pcm16_16k(ulaw_in)
    assert 636 <= len(pcm16k) <= 640
    assert len(pcm16k) % 2 == 0

    ulaw_out = pcm16_to_ulaw_8k(pcm8k, source_rate=8000, channels=1)
    assert len(ulaw_out) == 160


def test_vad_ignores_short_noise_burst():
    srv = RtpEchoBridgeServer()
    srv.configure_session(mode="ai_voice", call_id="test-short")
    srv._greeted = True
    scheduled = []
    srv._schedule_turn = lambda buf: scheduled.append(buf)

    loud = _make_ulaw_tone(160, amplitude=10000)
    quiet = _make_ulaw_silence(160)

    for _ in range(5):
        srv.handle_ai_voice_packet(loud, 0, ("127.0.0.1", 10000))
    for _ in range(VAD_SILENCE_END_FRAMES):
        srv.handle_ai_voice_packet(quiet, 0, ("127.0.0.1", 10000))

    assert scheduled == []


def test_vad_triggers_turn_after_speech_and_silence():
    srv = RtpEchoBridgeServer()
    srv.configure_session(mode="ai_voice", call_id="test-turn")
    srv._greeted = True
    scheduled = []
    srv._schedule_turn = lambda buf: scheduled.append(buf)

    loud = _make_ulaw_tone(160, amplitude=10000)
    quiet = _make_ulaw_silence(160)

    for _ in range(VAD_MIN_SPEECH_FRAMES + 3):
        srv.handle_ai_voice_packet(loud, 0, ("127.0.0.1", 10000))
    for _ in range(VAD_SILENCE_END_FRAMES):
        srv.handle_ai_voice_packet(quiet, 0, ("127.0.0.1", 10000))

    assert len(scheduled) == 1
    assert len(scheduled[0]) == (VAD_MIN_SPEECH_FRAMES + 3 + VAD_SILENCE_END_FRAMES) * 160


@pytest.mark.asyncio
async def test_half_duplex_echo_protection_preserves_playback():
    srv = RtpEchoBridgeServer()
    srv.configure_session(mode="ai_voice", call_id="test-half-duplex")
    srv._greeted = True
    srv._ai_speaking = True

    async def dummy_playback():
        await asyncio.sleep(5)

    task = asyncio.create_task(dummy_playback())
    srv._playback_task = task

    loud = _make_ulaw_tone(160, amplitude=12000)
    for _ in range(15):
        srv.handle_ai_voice_packet(loud, 0, ("127.0.0.1", 10000))

    await asyncio.sleep(0)
    assert not task.cancelled() and task.cancelling() == 0
    assert srv._speech_frames == 0
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)


@pytest.mark.asyncio
async def test_credit_safe_lyzr_brain_guards_and_turn_flow(monkeypatch):
    brain = CreditSafeLyzrBrain()
    monkeypatch.setattr(settings, "LYZR_API_KEY", "test-key")
    monkeypatch.setattr(settings, "LYZR_AGENT_ID", "6b157282906b7e7b383facfb")

    mock_turn = AsyncMock(
        return_value=LyzrChatResponse(
            success=True,
            response_text="**Sure!** We can book that for you. - Item 1. Extra third sentence.",
        )
    )

    with patch("app.services.speech.lyzr_voice_pipeline.lyzr_voice_service.run_conversation_turn", new=mock_turn):
        # Empty, noise, and 1-word filler must NOT spend a Lyzr credit
        for noise in ("", "   ", "...", "um", "uhh"):
            res = await brain.generate_reply(call_id="c1", user_text=noise)
            assert res is None
        # Real short greeting routes directly to Lyzr (no local "hear you clearly" loop)
        greet_reply = await brain.generate_reply(call_id="c1", user_text="Hello.")
        assert greet_reply == "Sure! We can book that for you."
        assert brain.lyzr_calls_made == 1
        assert mock_turn.await_count == 1

        # Meaningful utterance calls Lyzr with scoped session and plain-text 2-sentence reply
        reply = await brain.generate_reply(
            call_id="c1",
            user_text="Can you tell me your pricing?",
            detected_language="en",
        )
        assert brain.lyzr_calls_made == 2
        assert mock_turn.await_count == 2
        assert mock_turn.await_args.kwargs["call_id"] == "6b157282906b7e7b383facfb-c1"
        assert "*" not in reply
        assert reply == "Sure! We can book that for you."

    assert (
        CreditSafeLyzrBrain.extract_deadline_from_turns(
            [{"role": "caller", "text": "I will finish it tomorrow evening by 5 PM"}]
        )
        == "tomorrow evening by 5 PM"
    )


@pytest.mark.asyncio
async def test_originate_local_extension_ai_voice_app_args(monkeypatch):
    monkeypatch.setattr(settings, "ASTERISK_ARI_URL", "http://127.0.0.1:8088/ari")
    monkeypatch.setattr(settings, "ASTERISK_ARI_USERNAME", "voicepulse")
    monkeypatch.setattr(settings, "ASTERISK_ARI_PASSWORD", "secret")
    monkeypatch.setattr(settings, "ASTERISK_APP_NAME", "voicepulse")

    captured = {}

    class FakeResp:
        status_code = 200
        headers = {"content-type": "application/json"}

        def json(self):
            return {"id": "chan-1002"}

    async def fake_post(url, params=None, auth=None):
        captured["url"] = url
        captured["params"] = params
        return FakeResp()

    with patch("app.integrations.telephony.asterisk.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.post.side_effect = fake_post
        mock_client_cls.return_value.__aenter__.return_value = mock_client

        res = await AsteriskTelephonyProvider().originate_local_extension("1002", mode="ai_voice")
        assert res["initiated"] is True
        assert res["mode"] == "ai_voice"
        assert captured["params"]["appArgs"] == "ai_voice"
        assert captured["params"]["endpoint"] == "PJSIP/1002"


def test_flush_recording_writes_valid_wav(tmp_path, monkeypatch):
    import wave
    import app.integrations.telephony.rtp_bridge as rtp_mod

    monkeypatch.setattr(rtp_mod, "_RECORDINGS_DIR", tmp_path)
    srv = RtpEchoBridgeServer()
    srv.configure_session(mode="ai_voice", call_id="rec-test-1")
    srv._recording_pcm.extend(b"\x01\x00" * 1600)

    url = srv.flush_recording()
    assert url == "/api/karigar-voice/call-logs/rec-test-1/audio"
    wav_path = tmp_path / "rec-test-1.wav"
    assert wav_path.exists()
    with wave.open(str(wav_path), "rb") as wf:
        assert wf.getnchannels() == 1
        assert wf.getsampwidth() == 2
        assert wf.getframerate() == 8000
        assert wf.getnframes() == 1600


def test_multilingual_greetings_voice_map_and_unicode_guards():
    from app.services.speech.lyzr_voice_pipeline import (
        resolve_edge_voice_for_language,
        resolve_whisper_language_code,
    )

    assert resolve_edge_voice_for_language("Telugu") == "te-IN-ShrutiNeural"
    assert resolve_edge_voice_for_language("Hindi") == "hi-IN-SwaraNeural"
    assert resolve_edge_voice_for_language("Bengali") == "bn-IN-TanishaaNeural"
    assert resolve_whisper_language_code("Telugu") == "te"
    assert resolve_whisper_language_code("Hindi") == "hi"

    te_greeting = CreditSafeLyzrBrain.build_greeting("Arun", "Telugu")
    assert "Arun" in te_greeting and "కారిగర్ ఖాతా" in te_greeting

    hi_greeting = CreditSafeLyzrBrain.build_greeting("Ramesh", "Hindi")
    assert "Ramesh" in hi_greeting and "कारीगर खाता" in hi_greeting

    assert CreditSafeLyzrBrain.is_meaningful_utterance("రేపు సాయంత్రం 5 గంటలకు")
    assert CreditSafeLyzrBrain.is_meaningful_utterance("कल शाम 5 बजे")
    assert (
        CreditSafeLyzrBrain.extract_deadline_from_turns(
            [{"role": "caller", "text": "నేను రేపు సాయంత్రం 5 గంటలకు పూర్తి చేస్తాను"}]
        )
        is not None
    )


@pytest.mark.asyncio
async def test_pin_to_pin_gold_record_tts_speed_and_auto_hangup(tmp_path, monkeypatch):
    from app.integrations.telephony import asterisk_ari_listener, rtp_bridge
    from app.services.speech.call_history_store import CallHistoryStore
    from app.services.speech.lyzr_voice_pipeline import LocalPiperTts, lyzr_voice_pipeline

    # 1. Verify faster 1.18x female TTS speed setting
    assert LocalPiperTts._EDGE_RATE == "+18%"

    # 2. Verify pin-to-pin greeting & LLM prompt include exact gold_weight_grams, item, order_id, due_date
    order_record = {
        "order_id": "#A-118",
        "item": "Bridal Necklace",
        "gold_weight_grams": 32.5,
        "due_date": "2026-12-15",
    }
    greeting_te = CreditSafeLyzrBrain.build_greeting("Suresh Das", "Telugu", order_record=order_record)
    assert "32.5g" in greeting_te
    assert "Bridal Necklace" in greeting_te
    assert "#A-118" in greeting_te
    assert "2026-12-15" in greeting_te

    brain = CreditSafeLyzrBrain()
    monkeypatch.setattr(settings, "LYZR_API_KEY", "test-key")
    monkeypatch.setattr(settings, "LYZR_AGENT_ID", "6b157282906b7e7b383facfb")

    captured_prompts = []

    async def fake_turn(**kwargs):
        captured_prompts.append(kwargs["base_prompt"])
        return LyzrChatResponse(
            success=True,
            response_text="Thank you, noted for tomorrow evening. Goodbye! [END_CALL]",
        )

    with patch("app.services.speech.lyzr_voice_pipeline.lyzr_voice_service.run_conversation_turn", new=fake_turn):
        reply = await brain.generate_reply(
            call_id="c-pin",
            user_text="Polishing 80% done, ready tomorrow evening.",
            contact_name="Suresh Das",
            language="English",
            order_record=order_record,
        )

    assert "32.50g" in captured_prompts[0]
    assert "Bridal Necklace" in captured_prompts[0]
    assert "#A-118" in captured_prompts[0]
    assert "2026-12-15" in captured_prompts[0]
    # [END_CALL] stripped cleanly before TTS, and last_should_end_call flagged
    assert reply == "Thank you, noted for tomorrow evening. Goodbye!"
    assert "[END_CALL]" not in reply
    assert brain.last_should_end_call is True

    # 3. Verify _speak_text(end_call_after=True) triggers ARI hangup & saves status="completed"
    test_history = CallHistoryStore(path=tmp_path / "call_logs.json")
    monkeypatch.setattr(rtp_bridge, "call_history_store", test_history)
    monkeypatch.setattr(
        lyzr_voice_pipeline.tts,
        "synthesize_ulaw_async",
        AsyncMock(return_value=b"\x7f" * 320),
    )
    mock_hangup = AsyncMock(return_value=1)
    monkeypatch.setattr(asterisk_ari_listener.ari_event_manager, "hangup_active_calls", mock_hangup)

    srv = RtpEchoBridgeServer()
    srv.configure_session(
        mode="ai_voice",
        call_id="call-auto-end",
        contact_name="Suresh Das",
        language="English",
        order_record=order_record,
    )
    srv.call_turns.append({"role": "ai", "text": reply, "timestamp": "2026-12-11T18:30:00Z"})

    await srv._speak_text(reply, language="English", end_call_after=True)

    assert mock_hangup.await_count == 1
    assert srv.call_state == "idle"
    saved = test_history.list_call_logs()
    assert len(saved) == 1
    assert saved[0]["call_id"] == "call-auto-end"
    assert saved[0]["status"] == "completed"



@pytest.mark.asyncio
async def test_kokoro_tts_voice_selection_conversion_and_fallback(monkeypatch):
    import numpy as np
    from app.services.speech.kokoro_tts import KokoroTtsEngine, _float32_to_pcm16_bytes
    from app.services.speech.lyzr_voice_pipeline import LocalPiperTts

    engine = KokoroTtsEngine()

    # 1. Voice selection: English & Teluglish -> af_heart/en-us; Hindi -> hf_alpha/hi; Telugu script -> None
    assert engine.select_voice_and_lang("Hello Suresh, how is the necklace?", "English") == (
        "af_heart",
        "en-us",
    )
    assert engine.select_voice_and_lang("Namaste Ramesh garu, work entha varaku ayyindi?", "Telugu") == (
        "af_heart",
        "en-us",
    )
    assert engine.select_voice_and_lang("नमस्ते जी, आपका काम कहाँ तक पहुँचा?", "Hindi") == (
        "hf_alpha",
        "hi",
    )
    assert engine.select_voice_and_lang("హలో సురేష్ గారు, వర్క్ ఎంతవరకు వచ్చింది?", "Telugu") is None

    # 2. Silence trimming & 24kHz float32 -> 8kHz u-law conversion
    silence = np.zeros(4800, dtype=np.float32)  # 200ms leading/trailing silence at 24kHz
    t = np.linspace(0, 0.2, 4800, endpoint=False)
    tone = (0.3 * np.sin(2 * np.pi * 440.0 * t)).astype(np.float32)
    samples_24k = np.concatenate([silence, tone, silence])
    pcm16_24k = _float32_to_pcm16_bytes(samples_24k)
    assert len(pcm16_24k) == len(samples_24k) * 2

    class FakeKokoro:
        def create(self, text, voice, speed, lang):
            assert speed == 1.15
            return samples_24k, 24000

    monkeypatch.setattr(engine, "_ensure_loaded", lambda: FakeKokoro())
    ulaw = engine.synthesize_ulaw("Work update please.", language="English")
    assert ulaw is not None
    # Trimmed 200ms tone at 8kHz (~1600 bytes + small 20ms pads) < full 600ms (4800 bytes)
    assert 1200 < len(ulaw) < 2500

    # 3. LocalPiperTts falls back cleanly to Edge-TTS when Kokoro returns None (e.g., Telugu script)
    monkeypatch.setenv("TTS_PROVIDER", "kokoro")
    tts = LocalPiperTts()
    fallback_called = []

    async def fake_edge(text, voice_name=None):
        fallback_called.append((text, voice_name))
        return b"\x7f" * 160

    monkeypatch.setattr(tts, "_synthesize_edge_tts_ulaw_async", fake_edge)
    out = await tts.synthesize_ulaw_async("హలో సురేష్ గారు", language="Telugu")
    assert out == b"\x7f" * 160
    assert fallback_called == [("హలో సురేష్ గారు", "te-IN-ShrutiNeural")]
