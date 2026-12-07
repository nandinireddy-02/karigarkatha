from __future__ import annotations

import asyncio
import audioop
import io
import logging
import os
import re
import subprocess
import tempfile
import threading
import wave
from pathlib import Path
from typing import Optional, Tuple

import numpy as np

from app.core.config import settings
from app.integrations.lyzr.voice_agent import lyzr_voice_service

logger = logging.getLogger(__name__)

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_FILLER_WORDS = {
    "um",
    "uh",
    "ah",
    "er",
    "hmm",
    "hm",
    "mhm",
    "uhh",
    "umm",
    "oh",
}
_GREETING_WORDS = {"hi", "hello", "hey", "namaste", "helo"}


def ulaw_to_pcm16_8k(ulaw_bytes: bytes) -> bytes:
    """Decode 8kHz G.711 u-law bytes into signed 16-bit linear PCM at 8kHz."""
    if not ulaw_bytes:
        return b""
    return audioop.ulaw2lin(ulaw_bytes, 2)


def ulaw_to_pcm16_16k(ulaw_bytes: bytes) -> bytes:
    """Decode 8kHz G.711 u-law bytes and resample to 16kHz mono 16-bit PCM for Whisper."""
    pcm8k = ulaw_to_pcm16_8k(ulaw_bytes)
    if not pcm8k:
        return b""
    pcm16k, _ = audioop.ratecv(pcm8k, 2, 1, 8000, 16000, None)
    return pcm16k


def _normalize_pcm16_rms(
    pcm_bytes: bytes,
    min_rms: int = 2500,
    max_rms: int = 6500,
    target_rms: int = 4000,
) -> bytes:
    """Ensure 8kHz mono PCM16 has clean, audible speech RMS between min_rms and max_rms."""
    if len(pcm_bytes) < 4:
        return pcm_bytes
    rms = audioop.rms(pcm_bytes, 2)
    if rms <= 0:
        return pcm_bytes
    if min_rms <= rms <= max_rms:
        return pcm_bytes
    samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32)
    desired = float(target_rms if rms < min_rms else max_rms - 500)
    scale = desired / float(rms)
    scaled = np.clip(samples * scale, -32767.0, 32767.0).astype(np.int16)
    return scaled.tobytes()


def pcm16_to_ulaw_8k(pcm_bytes: bytes, source_rate: int = 8000, channels: int = 1) -> bytes:
    """Convert signed 16-bit PCM at `source_rate` to 8kHz mono G.711 u-law with anti-alias smoothing."""
    if not pcm_bytes:
        return b""
    mono_pcm = audioop.tomono(pcm_bytes, 2, 0.5, 0.5) if channels == 2 else pcm_bytes
    if source_rate != 8000:
        if source_rate > 8000 and len(mono_pcm) >= 16:
            # Gentle 5-tap low-pass + soft headroom normalization to prevent harsh 8kHz aliasing/clipping
            samples = np.frombuffer(mono_pcm, dtype=np.int16).astype(np.float32)
            kernel = np.array([0.1, 0.2, 0.4, 0.2, 0.1], dtype=np.float32)
            filtered = np.convolve(samples, kernel, mode="same")
            peak = float(np.max(np.abs(filtered))) if filtered.size else 0.0
            if peak > 24000.0:
                filtered = filtered * (24000.0 / peak)
            mono_pcm = np.clip(filtered, -32767.0, 32767.0).astype(np.int16).tobytes()
        mono_pcm, _ = audioop.ratecv(mono_pcm, 2, 1, source_rate, 8000, None)
    mono_pcm = _normalize_pcm16_rms(mono_pcm)
    return audioop.lin2ulaw(mono_pcm, 2)


def pcm16_8k_to_ulaw(pcm8k: bytes) -> bytes:
    """Encode 8kHz mono signed 16-bit PCM into G.711 u-law."""
    return pcm16_to_ulaw_8k(pcm8k, source_rate=8000, channels=1)


class LocalWhisperStt:
    """Local offline STT backed by faster-whisper (CTranslate2 int8 CPU)."""

    def __init__(self, model_size: Optional[str] = None) -> None:
        self.model_size = model_size or settings.WHISPER_MODEL_SIZE or "base"
        self._model = None
        self._lock = threading.Lock()

    def _get_model(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from faster_whisper import WhisperModel

                    self._model = WhisperModel(
                        self.model_size,
                        device="cpu",
                        compute_type="int8",
                    )
        return self._model

    def transcribe_ulaw(self, ulaw_bytes: bytes, language: Optional[str] = None) -> Tuple[str, str]:
        """Transcribe 8kHz u-law audio bytes into (transcript, detected_language)."""
        pcm16k = ulaw_to_pcm16_16k(ulaw_bytes)
        if len(pcm16k) < 3200:  # < 100ms at 16kHz 16-bit
            return ("", "en")
        audio_float = np.frombuffer(pcm16k, dtype=np.int16).astype(np.float32) / 32768.0
        peak = float(np.max(np.abs(audio_float))) if audio_float.size else 0.0
        if 0.005 < peak < 0.35:
            audio_float = np.clip(audio_float * min(6.0, 0.5 / peak), -1.0, 1.0)
        model = self._get_model()
        segments, info = model.transcribe(
            audio_float,
            language=language or "en",
            beam_size=1,
            best_of=1,
            vad_filter=True,
            condition_on_previous_text=False,
        )
        text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
        if not text and peak > 0.01:
            # Retry without Silero VAD filter so short or quiet spoken answers are never dropped
            segments, info = model.transcribe(
                audio_float,
                language=language or "en",
                beam_size=1,
                best_of=1,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
        detected_lang = getattr(info, "language", None) or "en"
        return (text, detected_lang)

    async def transcribe_ulaw_async(
        self, ulaw_bytes: bytes, language: Optional[str] = None
    ) -> Tuple[str, str]:
        return await asyncio.to_thread(self.transcribe_ulaw, ulaw_bytes, language)


class CreditSafeLyzrBrain:
    """Wraps LyzrVoiceAgentService with strict credit-saving guards."""

    STATIC_GREETING = "Hello! Calling from KarigarKhata workshop desk. How are you doing today?"

    def __init__(self) -> None:
        self.lyzr_calls_made: int = 0
        self.last_lyzr_error: Optional[str] = None
        self._caller_names: dict[str, str] = {}

    @classmethod
    def build_greeting(cls, contact_name: Optional[str] = None) -> str:
        """Return a warm, realistic coordinator opening personalized by first name when available."""
        cleaned = (contact_name or "").strip()
        if cleaned:
            first = cleaned.split()[0]
            return f"Hello {first}, calling from KarigarKhata. How are you doing, and how is your current work coming along?"
        return cls.STATIC_GREETING

    @staticmethod
    def _extract_intro_name(text: str) -> tuple[Optional[str], bool]:
        """Extract caller's first name from intros like 'Hi this is Arun'. Returns (name, is_pure_intro)."""
        cleaned = (text or "").strip()
        m = re.match(
            r"^(?:hi|hello|hey|namaste)[,!\s]+(?:this\s+is|i\s+am|i'm|im|my\s+name\s+is)\s+([A-Za-z]{2,20})(?:[.!\s,]*)$",
            cleaned,
            flags=re.IGNORECASE,
        )
        if m:
            return (m.group(1).capitalize(), True)
        m2 = re.search(
            r"\b(?:this\s+is|i\s+am|i'm|my\s+name\s+is)\s+([A-Za-z]{2,20})\b",
            cleaned,
            flags=re.IGNORECASE,
        )
        if m2:
            return (m2.group(1).capitalize(), False)
        return (None, False)

    @staticmethod
    def is_meaningful_utterance(text: str) -> bool:
        """Reject empty strings, non-speech noise, and pure filler words; allow real short answers like 'Yes'/'No'."""
        cleaned = (text or "").strip()
        if not cleaned or len(cleaned) < 2:
            return False
        alnum_chars = re.sub(r"[^A-Za-z0-9]", "", cleaned)
        if len(alnum_chars) < 2:
            return False
        words = re.findall(r"[A-Za-z0-9']+", cleaned.lower())
        meaningful_words = [w for w in words if w not in _FILLER_WORDS]
        return len(meaningful_words) >= 1

    @staticmethod
    def sanitize_spoken_reply(text: str) -> str:
        """Strip markdown/bullets and keep replies to 1-2 concise spoken sentences."""
        cleaned = (text or "").strip()
        if not cleaned:
            return ""
        cleaned = re.sub(r"[`*_#]+", "", cleaned)
        cleaned = re.sub(r"^\s*[-•\d.]+\s+", "", cleaned, flags=re.MULTILINE)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        sentences = re.split(r"(?<=[.!?])\s+", cleaned)
        if len(sentences) > 2:
            cleaned = " ".join(sentences[:2]).strip()
        return cleaned

    @staticmethod
    def extract_deadline_from_turns(turns: Optional[list[dict]]) -> Optional[str]:
        """Extract the latest spoken delivery/completion deadline from caller turns."""
        if not turns:
            return None
        patterns = (
            r"\b((?:today|tonight|tomorrow|day after tomorrow|next\s+\w+|this\s+(?:morning|afternoon|evening|week)|"
            r"monday|tuesday|wednesday|thursday|friday|saturday|sunday)"
            r"(?:\s+(?:morning|afternoon|evening|night))?"
            r"(?:\s+(?:by|at|around|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)\b",
            r"\b((?:by|at|around|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
            r"\b(in\s+\d+\s+(?:hours?|hrs?|days?|minutes?|mins?))\b",
            r"\b((?:evening|morning|afternoon)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b",
            r"\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
        )
        latest: Optional[str] = None
        for turn in turns:
            if turn.get("role") != "caller":
                continue
            text = str(turn.get("text") or "").strip()
            if not text:
                continue
            for pat in patterns:
                m = re.search(pat, text, flags=re.IGNORECASE)
                if m:
                    latest = re.sub(r"\s+", " ", m.group(1)).strip()
                    break
        return latest

    @classmethod
    def detect_coordinator_stage(cls, turns: Optional[list[dict]], user_text: str) -> str:
        """Build a deterministic [COORDINATOR STAGE] directive from conversation turns."""
        combined = list(turns or []) + [{"role": "caller", "text": user_text}]
        deadline = cls.extract_deadline_from_turns(combined)
        lower = (user_text or "").strip().lower()
        is_closing = bool(
            re.search(
                r"\b(nothing else|that's all|thats all|no thanks|thank you|thanks|bye|goodbye|all good|done)\b",
                lower,
            )
        )
        if deadline and is_closing:
            return (
                f"[COORDINATOR STAGE 3 - CLOSING]: The caller confirmed the deadline '{deadline}' "
                f"and is wrapping up. Give a warm, polite 1-sentence goodbye mentioning the confirmed deadline '{deadline}'."
            )
        if deadline:
            return (
                f"[COORDINATOR STAGE 2 - CONFIRM DEADLINE]: The caller stated a deadline ('{deadline}'). "
                f"Clearly confirm that exact deadline ('{deadline}') in a warm, natural way and ask if they need anything else."
            )
        return (
            "[COORDINATOR STAGE 1 - CHECK WORK & ASK DEADLINE]: No delivery or completion deadline has been given yet. "
            "Respond naturally to what the caller just said and politely ask when they expect to finish or deliver the work."
        )

    async def generate_reply(
        self,
        *,
        call_id: str,
        user_text: str,
        detected_language: Optional[str] = None,
        contact_name: Optional[str] = None,
        context: Optional[str] = None,
        conversation_history: Optional[list[dict]] = None,
    ) -> Optional[str]:
        """Call LyzrVoiceAgentService for every real spoken utterance; return plain-text reply."""
        intro_name, _ = self._extract_intro_name(user_text)
        if intro_name:
            self._caller_names[call_id] = intro_name

        if not self.is_meaningful_utterance(user_text):
            logger.info("Credit guard skipped non-meaningful transcript: %r", user_text)
            return None

        if not settings.is_lyzr_configured:
            self.last_lyzr_error = "lyzr_not_configured"
            return "Sorry, I missed that for a second—could you repeat that once more?"

        agent_id = settings.LYZR_AGENT_ID.strip()
        scoped_session = f"{agent_id}-{call_id}"
        caller_name = (
            self._caller_names.get(call_id)
            or (contact_name or "").strip()
            or "Local Caller"
        )
        context_note = (context or "").strip()
        stage_directive = self.detect_coordinator_stage(conversation_history, user_text)
        base_prompt = (
            f"You are Ananya, a warm, smart, natural human workshop coordinator at KarigarKhata on a phone call with {caller_name}. "
            "Respond directly to what they just said in 1 to 2 short, natural spoken sentences using contractions like I'll or that's. "
            "Remember earlier turns in the conversation. "
            "Say gold weights in easy spoken form (e.g. '32.45 grams' instead of '32.450 grams'). "
            "Never use robotic IVR phrases like 'How may I assist you', and never output markdown, asterisks, or bullet points. "
            f"{stage_directive}"
        )
        if context_note:
            base_prompt = f"{base_prompt} Karigar khata context: {context_note}."
        if conversation_history:
            history_lines = []
            for turn in conversation_history:
                role_label = "Caller" if turn.get("role") == "caller" else "Coordinator"
                text_val = str(turn.get("text") or "").strip()
                if text_val:
                    history_lines.append(f"{role_label}: {text_val}")
            if history_lines:
                base_prompt = f"{base_prompt}\nComplete call transcript so far:\n" + "\n".join(history_lines)

        self.lyzr_calls_made += 1
        try:
            resp = await lyzr_voice_service.run_conversation_turn(
                call_id=scoped_session,
                customer_name=caller_name,
                customer_utterance=user_text.strip(),
                business_name="KarigarKhata",
                call_purpose="Worker & Contractor Khata Assistant",
                base_prompt=base_prompt,
                agent_id_override=agent_id,
                current_language=detected_language or "en-IN",
            )
            if resp.success and resp.response_text and resp.response_text.strip():
                self.last_lyzr_error = None
                return self.sanitize_spoken_reply(resp.response_text)
            self.last_lyzr_error = resp.error_message or "empty_lyzr_response"
            logger.warning("Lyzr turn returned empty/error: %s", self.last_lyzr_error)
            return "Sorry, I missed that for a second—could you repeat that once more?"
        except Exception as exc:
            self.last_lyzr_error = f"exception:{type(exc).__name__}"
            logger.warning("Lyzr turn failed: %s", exc)
            return "Sorry, I missed that for a second—could you repeat that once more?"


class LocalPiperTts:
    """Expressive neural Indian-English TTS (`edge-tts` NeerjaNeural) with local Piper & macOS `say` fallback."""

    _EDGE_VOICE = "en-IN-NeerjaNeural"
    _EDGE_RATE = "+3%"
    _EDGE_PITCH = "+1Hz"
    _PREFERRED_MACOS_VOICES = ("Isha", "Lekha", "Samantha")

    def __init__(self, model_path: Optional[str] = None) -> None:
        amy_path = _BACKEND_ROOT / "models/piper/en_US-amy-medium.onnx"
        raw_path = model_path or settings.PIPER_MODEL_PATH or "models/piper/en_US-amy-medium.onnx"
        if not model_path and amy_path.exists() and "lessac" in raw_path:
            raw_path = "models/piper/en_US-amy-medium.onnx"
        candidate = Path(raw_path)
        if not candidate.is_absolute():
            candidate = _BACKEND_ROOT / candidate
        self.model_path = candidate
        self._voice = None
        self._lock = threading.Lock()
        self._macos_voice: Optional[str] = None

    def _get_voice(self):
        if self._voice is None and self.model_path.exists():
            with self._lock:
                if self._voice is None and self.model_path.exists():
                    from piper import PiperVoice

                    self._voice = PiperVoice.load(str(self.model_path))
        return self._voice

    async def _synthesize_edge_tts_ulaw_async(self, text: str) -> bytes:
        import edge_tts

        with tempfile.TemporaryDirectory() as tmpdir:
            mp3_path = os.path.join(tmpdir, "tts.mp3")
            wav_path = os.path.join(tmpdir, "tts.wav")
            comm = edge_tts.Communicate(
                text,
                voice=self._EDGE_VOICE,
                rate=self._EDGE_RATE,
                pitch=self._EDGE_PITCH,
            )
            await asyncio.wait_for(comm.save(mp3_path), timeout=8.0)
            await asyncio.to_thread(
                subprocess.run,
                ["afconvert", "-f", "WAVE", "-d", "LEI16@8000", "-c", "1", mp3_path, wav_path],
                check=True,
                timeout=10,
            )
            with wave.open(wav_path, "rb") as wav_read:
                frames = wav_read.readframes(wav_read.getnframes())
            return pcm16_8k_to_ulaw(frames)

    def _synthesize_local_ulaw(self, text: str) -> bytes:
        """Offline fallback using local Piper ONNX (`en_US-amy-medium`) or macOS `say`."""
        cleaned = (text or "").strip()
        if not cleaned:
            return b""

        voice = None
        try:
            voice = self._get_voice()
        except Exception as exc:
            logger.warning("Failed to load Piper voice (%s); using macOS say fallback", exc)

        if voice is not None:
            try:
                if hasattr(voice, "synthesize_wav"):
                    from piper_tts.config import SynthesisConfig

                    syn_cfg = SynthesisConfig(
                        length_scale=1.08,
                        noise_scale=0.45,
                        noise_w_scale=0.65,
                        normalize_audio=True,
                        volume=0.9,
                        sentence_silence=0.18,
                    )
                    wav_buf = io.BytesIO()
                    with wave.open(wav_buf, "wb") as wav_file:
                        voice.synthesize_wav(cleaned, wav_file, syn_config=syn_cfg)
                    wav_buf.seek(0)
                    with wave.open(wav_buf, "rb") as wav_read:
                        rate = wav_read.getframerate()
                        channels = wav_read.getnchannels()
                        frames = wav_read.readframes(wav_read.getnframes())
                    return pcm16_to_ulaw_8k(frames, source_rate=rate, channels=channels)

                rate = getattr(getattr(voice, "config", None), "sample_rate", 22050)
                pcm_chunks = []
                for chunk in voice.synthesize(cleaned):
                    if isinstance(chunk, (bytes, bytearray)):
                        pcm_chunks.append(bytes(chunk))
                    elif hasattr(chunk, "audio_int16_bytes"):
                        pcm_chunks.append(bytes(chunk.audio_int16_bytes))
                frames = b"".join(pcm_chunks)
                if frames:
                    return pcm16_to_ulaw_8k(frames, source_rate=rate, channels=1)
            except Exception as exc:
                logger.warning("Piper synthesis failed (%s); using macOS say fallback", exc)

        return self._synthesize_macos_say_ulaw(cleaned)

    def synthesize_ulaw(self, text: str) -> bytes:
        """Synthesize `text` into 8kHz G.711 u-law bytes (Edge-TTS NeerjaNeural -> Piper -> macOS say)."""
        cleaned = (text or "").strip()
        if not cleaned:
            return b""
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            try:
                edge_bytes = asyncio.run(self._synthesize_edge_tts_ulaw_async(cleaned))
                if edge_bytes:
                    return edge_bytes
            except Exception as exc:
                logger.warning("Edge-TTS failed (%s); falling back to local Piper/say", exc)
        return self._synthesize_local_ulaw(cleaned)

    def _pick_macos_voice(self) -> Optional[str]:
        if self._macos_voice is not None:
            return self._macos_voice or None
        try:
            out = subprocess.check_output(["say", "-v", "?"], text=True, timeout=5)
            available = {line.split()[0] for line in out.splitlines() if line.strip()}
            for v in self._PREFERRED_MACOS_VOICES:
                if v in available:
                    self._macos_voice = v
                    return v
        except Exception:
            pass
        self._macos_voice = ""
        return None

    def _synthesize_macos_say_ulaw(self, text: str) -> bytes:
        with tempfile.TemporaryDirectory() as tmpdir:
            aiff_path = os.path.join(tmpdir, "tts.aiff")
            wav_path = os.path.join(tmpdir, "tts.wav")
            cmd = ["say", "-r", "168"]
            voice_name = self._pick_macos_voice()
            if voice_name:
                cmd.extend(["-v", voice_name])
            cmd.extend(["-o", aiff_path, text])
            subprocess.run(cmd, check=True, timeout=15)
            subprocess.run(
                ["afconvert", "-f", "WAVE", "-d", "LEI16@8000", "-c", "1", aiff_path, wav_path],
                check=True,
                timeout=15,
            )
            with wave.open(wav_path, "rb") as wav_read:
                frames = wav_read.readframes(wav_read.getnframes())
            return pcm16_8k_to_ulaw(frames)

    async def synthesize_ulaw_async(self, text: str) -> bytes:
        cleaned = (text or "").strip()
        if not cleaned:
            return b""
        try:
            edge_bytes = await self._synthesize_edge_tts_ulaw_async(cleaned)
            if edge_bytes:
                return edge_bytes
        except Exception as exc:
            logger.warning("Edge-TTS failed (%s); falling back to local Piper/say", exc)
        return await asyncio.to_thread(self._synthesize_local_ulaw, cleaned)


class LyzrVoicePipeline:
    """Unified Phase 13.2 local speech + credit-safe Lyzr voice pipeline."""

    def __init__(self) -> None:
        self.stt = LocalWhisperStt()
        self.brain = CreditSafeLyzrBrain()
        self.tts = LocalPiperTts()


lyzr_voice_pipeline = LyzrVoicePipeline()
