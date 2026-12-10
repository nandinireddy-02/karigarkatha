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
