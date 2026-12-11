from __future__ import annotations

import asyncio
import logging
import os
import re
import threading
import time
from pathlib import Path
from typing import Optional, Tuple

import numpy as np

logger = logging.getLogger(__name__)

_BACKEND_DIR = Path(__file__).resolve().parents[3]
_INT8_MODEL_PATH = _BACKEND_DIR / "models" / "kokoro" / "kokoro-v1.0.int8.onnx"
_FP32_MODEL_PATH = _BACKEND_DIR / "models" / "kokoro" / "kokoro-v1.0.onnx"
_DEFAULT_MODEL_PATH = _INT8_MODEL_PATH if _INT8_MODEL_PATH.is_file() else _FP32_MODEL_PATH
_DEFAULT_VOICES_PATH = _BACKEND_DIR / "models" / "kokoro" / "voices-v1.0.bin"

# Indic Unicode blocks not natively supported by Kokoro-82M (excludes Devanagari \u0900-\u097f)
_UNSUPPORTED_INDIC_RE = re.compile(r"[\u0980-\u0dff]")
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097f]")


def _float32_to_pcm16_bytes(samples: np.ndarray) -> bytes:
    arr = np.asarray(samples, dtype=np.float32)
    if arr.size == 0:
        return b""
    clipped = np.clip(arr * 32767.0, -32767.0, 32767.0).astype(np.int16)
    return clipped.tobytes()


class KokoroTtsEngine:
    """Singleton local Kokoro-82M ONNX TTS engine with startup preload and graceful fallback."""

    def __init__(
        self,
        model_path: Optional[Path] = None,
        voices_path: Optional[Path] = None,
        speed: float = 1.15,
    ) -> None:
        self.model_path = Path(
            os.getenv("KOKORO_MODEL_PATH", str(model_path or _DEFAULT_MODEL_PATH))
        )
        self.voices_path = Path(
            os.getenv("KOKORO_VOICES_PATH", str(voices_path or _DEFAULT_VOICES_PATH))
        )
        try:
            self.speed = float(os.getenv("KOKORO_SPEED", str(speed)))
        except ValueError:
            self.speed = speed
        self._lock = threading.Lock()
        self._kokoro = None
        self._warmed_up = False
        self._load_error: Optional[str] = None

    def weights_available(self) -> bool:
        return (
            self.model_path.is_file()
            and self.voices_path.is_file()
            and self.model_path.stat().st_size > 0
            and self.voices_path.stat().st_size > 0
        )

    def select_voice_and_lang(
        self, text: str, language: Optional[str] = None
    ) -> Optional[Tuple[str, str]]:
        """Return (voice, lang) for Kokoro-82M, or None to fall back to Edge-TTS/Piper."""
        cleaned = (text or "").strip()
        if not cleaned:
            return None

        if _UNSUPPORTED_INDIC_RE.search(cleaned):
            return None

        from app.services.speech.lyzr_voice_pipeline import normalize_language_name

        norm_lang = normalize_language_name(language) if language else "English"

        if _DEVANAGARI_RE.search(cleaned):
            if norm_lang == "Marathi":
                return None
            return ("hf_alpha", "hi")

        if norm_lang == "Hindi":
            return ("hf_alpha", "hi")

        return ("af_heart", "en-us")

    def _ensure_loaded(self):
        if self._kokoro is not None:
            return self._kokoro
        if not self.weights_available():
            self._load_error = (
                f"Kokoro weights missing at {self.model_path} / {self.voices_path}"
            )
            return None
        with self._lock:
            if self._kokoro is not None:
                return self._kokoro
            try:
                import onnxruntime as ort
                from kokoro_onnx import Kokoro

                t0 = time.perf_counter()
                opts = ort.SessionOptions()
                opts.intra_op_num_threads = 4
                opts.inter_op_num_threads = 1
                sess = ort.InferenceSession(
                    str(self.model_path),
                    sess_options=opts,
                    providers=["CPUExecutionProvider"],
                )
                instance = Kokoro.from_session(sess, str(self.voices_path))
                self._kokoro = instance
                self._load_error = None
                logger.info(
                    "Kokoro-82M loaded in %.1fms (%s)",
                    (time.perf_counter() - t0) * 1000.0,
                    self.model_path.name,
                )
                return self._kokoro
            except Exception as exc:
                self._load_error = str(exc)
                logger.warning("Kokoro-82M load failed, will use fallback TTS: %s", exc)
                return None

    def preload(self) -> bool:
        """Load model once at startup and run a tiny warm-up synthesis."""
        kokoro = self._ensure_loaded()
        if kokoro is None:
            return False
        if self._warmed_up:
            return True
        with self._lock:
            if self._warmed_up:
                return True
            try:
                t0 = time.perf_counter()
                kokoro.create("Hi", voice="af_heart", speed=self.speed, lang="en-us")
                self._warmed_up = True
                logger.info(
                    "Kokoro-82M warm-up complete in %.1fms",
                    (time.perf_counter() - t0) * 1000.0,
                )
                return True
            except Exception as exc:
                logger.warning("Kokoro-82M warm-up failed: %s", exc)
                return False

    def synthesize_ulaw(
        self, text: str, language: Optional[str] = None
    ) -> Optional[bytes]:
        """Synthesize text to 8kHz G.711 u-law bytes, or return None for fallback."""
        selection = self.select_voice_and_lang(text, language)
        if selection is None:
            return None

        kokoro = self._ensure_loaded()
        if kokoro is None:
            return None

        voice, lang = selection
        cleaned = " ".join((text or "").strip().split())
        if not cleaned:
            return None

        try:
            samples, sample_rate = kokoro.create(
                cleaned,
                voice=voice,
                speed=self.speed,
                lang=lang,
            )
        except Exception as exc:
            if voice == "af_heart":
                try:
                    samples, sample_rate = kokoro.create(
                        cleaned,
                        voice="af_bella",
                        speed=self.speed,
                        lang=lang,
                    )
                except Exception as inner_exc:
                    logger.warning("Kokoro synthesis failed: %s", inner_exc)
                    return None
            else:
                logger.warning("Kokoro synthesis failed (%s/%s): %s", voice, lang, exc)
                return None

        pcm16 = _float32_to_pcm16_bytes(samples)
        if not pcm16:
            return None

        from app.services.speech.lyzr_voice_pipeline import (
            _trim_pcm16_silence,
            pcm16_to_ulaw_8k,
        )

        trimmed = _trim_pcm16_silence(pcm16, threshold=180, pad_samples=160)
        return pcm16_to_ulaw_8k(trimmed, source_rate=int(sample_rate), channels=1)

    async def synthesize_ulaw_async(
        self, text: str, language: Optional[str] = None
    ) -> Optional[bytes]:
        return await asyncio.to_thread(self.synthesize_ulaw, text, language)


kokoro_tts_engine = KokoroTtsEngine()
