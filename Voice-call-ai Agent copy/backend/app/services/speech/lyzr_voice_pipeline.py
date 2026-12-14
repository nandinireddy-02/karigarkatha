from __future__ import annotations

import asyncio
import audioop
import io
import logging
import os
from collections import OrderedDict
import re
import subprocess
import tempfile
import threading
import wave
from collections import OrderedDict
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


def _trim_pcm16_silence(pcm_bytes: bytes, threshold: int = 180, pad_samples: int = 160) -> bytes:
    """Trim leading and trailing dead silence from 16-bit mono PCM while preserving a 20ms tail."""
    if len(pcm_bytes) < 64:
        return pcm_bytes
    samples = np.frombuffer(pcm_bytes, dtype=np.int16)
    active = np.flatnonzero(np.abs(samples) > threshold)
    if active.size == 0:
        return pcm_bytes
    start = max(0, int(active[0]) - pad_samples)
    end = min(len(samples), int(active[-1]) + 1 + pad_samples)
    return samples[start:end].tobytes()


def pcm16_8k_to_ulaw(pcm8k: bytes) -> bytes:
    """Encode 8kHz mono signed 16-bit PCM into G.711 u-law."""
    return pcm16_to_ulaw_8k(pcm8k, source_rate=8000, channels=1)


LANGUAGE_TO_WHISPER_CODE: dict[str, str] = {
    "english": "en",
    "telugu": "te",
    "hindi": "hi",
    "bengali": "bn",
    "tamil": "ta",
    "marathi": "mr",
    "gujarati": "gu",
    "kannada": "kn",
}

LANGUAGE_TO_EDGE_VOICE: dict[str, str] = {
    "english": "en-IN-NeerjaNeural",
    "telugu": "te-IN-ShrutiNeural",
    "hindi": "hi-IN-SwaraNeural",
    "bengali": "bn-IN-TanishaaNeural",
    "tamil": "ta-IN-PallaviNeural",
    "marathi": "mr-IN-AarohiNeural",
    "gujarati": "gu-IN-DhwaniNeural",
    "kannada": "kn-IN-SapnaNeural",
}

WHISPER_INITIAL_PROMPTS: dict[str, str] = {
    "en": "Hello, calling from KarigarKhata workshop desk about gold balance and delivery deadline.",
    "te": "హలో, కారిగర్ ఖాతా వర్క్ అప్‌డేట్. నేను రేపు సాయంత్రం ఐదు గంటలకు పూర్తి చేస్తాను.",
    "hi": "नमस्ते, कारीगर खाता काम की जानकारी। मैं कल शाम पाँच बजे तक काम पूरा कर दूँगा।",
    "bn": "নমস্কার, কারিগর খাতা কাজের আপডেট। আমি আগামীকাল সন্ধ্যা পাঁচটার মধ্যে কাজ শেষ করব।",
    "ta": "வணக்கம், காரிகர் காதா வேலை தகவல். நாளை மாலை ஐந்து மணிக்குள் முடித்துவிடுவேன்.",
    "mr": "नमस्कार, कारीगर खाता कामाची माहिती. मी उद्या संध्याकाळी पाच वाजेपर्यंत काम पूर्ण करेन.",
    "gu": "નમસ્તે, કારીગર ખાતા કામની માહિતી. હું આવતીકાલે સાંજે પાંચ વાગ્યા સુધીમાં કામ પૂરું કરીશ.",
    "kn": "ನಮಸ್ಕಾರ, ಕಾರಿಗರ್ ಖಾತಾ ಕೆಲಸದ ಮಾಹಿತಿ. ನಾನು ನಾಳೆ ಸಂಜೆ ಐದು ಗಂಟೆಯೊಳಗೆ ಕೆಲಸ ಮುಗಿಸುತ್ತೇನೆ.",
}

_CANONICAL_LANGUAGES: dict[str, str] = {
    "english": "English",
    "en": "English",
    "telugu": "Telugu",
    "te": "Telugu",
    "hindi": "Hindi",
    "hi": "Hindi",
    "bengali": "Bengali",
    "bn": "Bengali",
    "tamil": "Tamil",
    "ta": "Tamil",
    "marathi": "Marathi",
    "mr": "Marathi",
    "gujarati": "Gujarati",
    "gu": "Gujarati",
    "kannada": "Kannada",
    "kn": "Kannada",
}


def normalize_language_name(language: Optional[str]) -> str:
    key = (language or "English").strip().lower()
    return _CANONICAL_LANGUAGES.get(key, "English")


def resolve_whisper_language_code(language: Optional[str]) -> str:
    canonical = normalize_language_name(language).lower()
    return LANGUAGE_TO_WHISPER_CODE.get(canonical, "en")


def resolve_edge_voice_for_language(language: Optional[str]) -> str:
    canonical = normalize_language_name(language).lower()
    return LANGUAGE_TO_EDGE_VOICE.get(canonical, "en-IN-NeerjaNeural")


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
        whisper_lang = resolve_whisper_language_code(language) if language else "en"
        initial_prompt = WHISPER_INITIAL_PROMPTS.get(whisper_lang)
        segments, info = model.transcribe(
            audio_float,
            language=whisper_lang,
            initial_prompt=initial_prompt,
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
                language=whisper_lang,
                initial_prompt=initial_prompt,
                beam_size=1,
                best_of=1,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
        if not text and peak > 0.01 and whisper_lang != "en":
            # Safe fallback to auto-detect if regional language hint returned empty
            segments, info = model.transcribe(
                audio_float,
                language=None,
                beam_size=1,
                best_of=1,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
        detected_lang = getattr(info, "language", None) or whisper_lang
        return (text, detected_lang)

    async def transcribe_ulaw_async(
        self, ulaw_bytes: bytes, language: Optional[str] = None
    ) -> Tuple[str, str]:
        return await asyncio.to_thread(self.transcribe_ulaw, ulaw_bytes, language)


class CreditSafeLyzrBrain:
    """Wraps LyzrVoiceAgentService with strict credit-saving guards."""

    STATIC_GREETING = "Hello! Calling from KarigarKhata workshop desk. How are you doing today?"

    _NATIVE_GREETINGS: dict[str, tuple[str, str]] = {
        "English": (
            "Hello {first}, calling from KarigarKhata. How are you doing, and how is your current work coming along?",
            "Hello! Calling from KarigarKhata workshop desk. How are you doing today?",
        ),
        "Telugu": (
            "హలో {first} గారు, కారిగర్ ఖాతా నుండి మాట్లాడుతున్నాను. ఎలా ఉన్నారు, మీ వర్క్ ఎంతవరకు వచ్చింది?",
            "హలో, కారిగర్ ఖాతా నుండి మాట్లాడుతున్నాను. ఎలా ఉన్నారు, మీ వర్క్ ఎంతవరకు వచ్చింది?",
        ),
        "Hindi": (
            "नमस्ते {first} जी, कारीगर खाता से बोल रही हूँ। कैसे हैं आप, और आपका काम कहाँ तक पहुँचा है?",
            "नमस्ते जी, कारीगर खाता से बोल रही हूँ। कैसे हैं आप, और आपका काम कहाँ तक पहुँचा है?",
        ),
        "Bengali": (
            "নমস্কার {first} দা, কারিগর খাতা থেকে বলছি। কেমন আছেন, আপনার কাজ কতদূর এগোলো?",
            "নমস্কার, কারিগর খাতা থেকে বলছি। কেমন আছেন, আপনার কাজ কতদূর এগোলো?",
        ),
        "Tamil": (
            "வணக்கம் {first}, காரிகர் காதாவிலிருந்து பேசுகிறேன். எப்படி இருக்கீங்க, உங்க வேலை எவ்வளவு முடிஞ்சிருக்கு?",
            "வணக்கம், காரிகர் காதாவிலிருந்து பேசுகிறேன். எப்படி இருக்கீங்க, உங்க வேலை எவ்வளவு முடிஞ்சிருக்கு?",
        ),
        "Marathi": (
            "नमस्कार {first}, कारीगर खात्यातून बोलतेय. कसे आहात, तुमचं काम कुठपर्यंत आलं आहे?",
            "नमस्कार, कारीगर खात्यातून बोलतेय. कसे आहात, तुमचं काम कुठपर्यंत आलं आहे?",
        ),
        "Gujarati": (
            "નમસ્તે {first} ભાઈ, કારીગર ખાતામાંથી બોલું છું. કેમ છો, તમારું કામ ક્યાં સુધી પહોંચ્યું?",
            "નમસ્તે, કારીગર ખાતામાંથી બોલું છું. કેમ છો, તમારું કામ ક્યાં સુધી પહોંચ્યું?",
        ),
        "Kannada": (
            "ನಮಸ್ಕಾರ {first}, ಕಾರಿಗರ್ ಖಾತಾದಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ಹೇಗಿದ್ದೀರಾ, ನಿಮ್ಮ ಕೆಲಸ ಎಲ್ಲಿಯವರೆಗೆ ಬಂದಿದೆ?",
            "ನಮಸ್ಕಾರ, ಕಾರಿಗರ್ ಖಾತಾದಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ಹೇಗಿದ್ದೀರಾ, ನಿಮ್ಮ ಕೆಲಸ ಎಲ್ಲಿಯವರೆಗೆ ಬಂದಿದೆ?",
        ),
    }

    _LOCALIZED_FALLBACKS: dict[str, str] = {
        "English": "Sorry, I missed that for a second—could you repeat that once more?",
        "Telugu": "క్షమించండి, నాకు సరిగ్గా వినిపించలేదు. ఒక్కసారి మళ్ళీ చెప్పగలరా?",
        "Hindi": "माफ़ कीजिए, मुझे ठीक से सुनाई नहीं दिया। क्या आप एक बार फिर से बोल सकते हैं?",
        "Bengali": "দুঃখিত, ঠিকমতো শুনতে পাইনি। অনুগ্রহ করে আরেকবার বলবেন?",
        "Tamil": "மன்னிக்கவும், சரியாகக் கேட்கவில்லை. தயவுசெய்து மீண்டும் ஒருமுறை சொல்ல முடியுமா?",
        "Marathi": "माफ करा, मला नीट ऐकू आलं नाही. कृपया पुन्हा एकदा सांगाल का?",
        "Gujarati": "માફ કરજો, મને બરાબર સંભળાયું નહીં. ફરી એકવાર કહેશો?",
        "Kannada": "ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಇನ್ನೊಮ್ಮೆ ಹೇಳಬಹುದಾ?",
    }

    _LOCALIZED_GOODBYE: dict[str, str] = {
        "English": "Thank you, I've noted your update. Goodbye!",
        "Telugu": "ధన్యవాదాలు, మీ అప్‌డేట్ నోట్ చేసుకున్నాను. బై!",
        "Hindi": "धन्यवाद, मैंने आपका अपडेट नोट कर लिया है। नमस्ते!",
        "Bengali": "ধন্যবাদ, আপনার আপডেট নোট করে নিয়েছি। নমস্কার!",
        "Tamil": "நன்றி, உங்கள் தகவலை குறித்துக்கொண்டேன். வணக்கம்!",
        "Marathi": "धन्यवाद, तुमचा अपडेट नोंदवला आहे. नमस्कार!",
        "Gujarati": "આભાર, તમારું અપડેટ નોંધ્યું છે. નમસ્તે!",
        "Kannada": "ಧನ್ಯವಾದಗಳು, ನಿಮ್ಮ ಅಪ್‌ಡೇಟ್ ನೋಟ್ ಮಾಡಿಕೊಂಡಿದ್ದೇನೆ. ನಮಸ್ಕಾರ!",
    }

    def __init__(self) -> None:
        self.lyzr_calls_made: int = 0
        self.last_lyzr_error: Optional[str] = None
        self.last_should_end_call: bool = False
        self._caller_names: OrderedDict[str, str] = OrderedDict()

    @staticmethod
    def _format_order_record_line(order_record: Optional[dict]) -> str:
        if not order_record or not isinstance(order_record, dict):
            return ""
        parts = []
        if order_record.get("gold_weight_grams") is not None:
            parts.append(f"{float(order_record['gold_weight_grams']):.2f}g")
        if order_record.get("item"):
            parts.append(str(order_record["item"]))
        if order_record.get("order_id"):
            parts.append(f"Order {order_record['order_id']}")
        if order_record.get("due_date"):
            parts.append(f"due {order_record['due_date']}")
        if order_record.get("wedding_date"):
            parts.append(f"wedding {order_record['wedding_date']}")
        if order_record.get("current_stage"):
            parts.append(f"stage {order_record['current_stage']}")
        if order_record.get("active_orders"):
            parts.append(f"active_orders={order_record['active_orders']}")
        return " | ".join(parts)

    @classmethod
    def build_greeting(
        cls,
        contact_name: Optional[str] = None,
        language: Optional[str] = None,
        order_record: Optional[dict] = None,
        rag_memory: Optional[dict] = None,
    ) -> str:
        """Return a fast, direct pin-to-pin opening in the Karigar's assigned language."""
        lang_name = normalize_language_name(language)
        cleaned = (contact_name or "").strip()
        first = cleaned.split()[0] if cleaned else ""

        if (
            rag_memory
            and int(rag_memory.get("matched_calls_count") or 0) > 0
            and (rag_memory.get("last_promised_deadline") or rag_memory.get("last_stated_progress"))
            and (rag_memory.get("retrieved_calls") or [])
        ):
            name_part = f"{first} " if first else ""
            item_str = str((order_record or {}).get("item") or "work")
            oid = str((order_record or {}).get("order_id") or "")
            oid_part = f" (Order {oid})" if oid else ""
            last_dl = rag_memory.get("last_promised_deadline")
            last_prog = rag_memory.get("last_stated_progress")
            if lang_name == "Telugu":
                ref = f"చివరి కాల్‌లో {last_dl}కి ఇస్తానని చెప్పారు" if last_dl else f"చివరి కాల్‌లో {last_prog} అని చెప్పారు"
                return f"నమస్తే {name_part}గారు, కారిగర్ ఖాతా నుండి మాట్లాడుతున్నాను — {item_str}{oid_part} గురించి {ref}. ఇప్పుడు వర్క్ ఎంతవరకు అయ్యింది?"
            if lang_name == "Hindi":
                ref = f"पिछली कॉल में आपने {last_dl} तक देने को कहा था" if last_dl else f"पिछली कॉल में आपने {last_prog} बताया था"
                return f"नमस्ते {name_part}जी, कारीगर खाता से बोल रही हूँ — {item_str}{oid_part} पर {ref}। अभी काम कितना हुआ है?"
            if lang_name == "Bengali":
                ref = f"গত কলে আপনি {last_dl} বলেছিলেন" if last_dl else f"গত কলে আপনি {last_prog} বলেছিলেন"
                return f"নমস্কার {name_part}দা, কারিগর খাতা থেকে বলছি — {item_str}{oid_part} নিয়ে {ref}। এখন কাজ কতদূর হলো?"
            if lang_name == "Tamil":
                ref = f"கடந்த அழைப்பில் {last_dl} என்று சொன்னீர்கள்" if last_dl else f"கடந்த அழைப்பில் {last_prog} என்று சொன்னீர்கள்"
                return f"வணக்கம் {name_part}, காரிகர் காதாவிலிருந்து பேசுகிறேன் — {item_str}{oid_part} பற்றி {ref}. இப்போது வேலை எவ்வளவு முடிந்துள்ளது?"
            ref = f"last call you mentioned ready by {last_dl}" if last_dl else f"last call you noted {last_prog}"
            return (
                f"Namaste {first or 'there'}, calling from KarigarKhata — for your {item_str}{oid_part}, {ref}. "
                "What stage is it at now and when will it be ready?"
            )

        if order_record and (order_record.get("gold_weight_grams") or order_record.get("order_id") or order_record.get("item")):
            w = order_record.get("gold_weight_grams")
            w_str = f"{float(w):.1f}g " if w is not None else ""
            item = str(order_record.get("item") or "work")
            oid = str(order_record.get("order_id") or "")
            due = str(order_record.get("due_date") or "soon")
            oid_part = f"Order {oid}, " if oid else ""
            name_part = f"{first} " if first else ""
            if lang_name == "Telugu":
                return (
                    f"నమస్తే {name_part}గారు, కారిగర్ ఖాతా నుండి మాట్లాడుతున్నాను — మీ దగ్గర {w_str}{item} "
                    f"({oid_part}డ్యూ {due}) ఉంది. వర్క్ ఇప్పటివరకు ఎంతవరకు అయ్యింది?"
                )
            if lang_name == "Hindi":
                return (
                    f"नमस्ते {name_part}जी, कारीगर खाता से बोल रही हूँ — आपके पास {w_str}{item} "
                    f"({oid_part}ड्यू {due}) है। काम अभी तक कितना हुआ है?"
                )
            if lang_name == "Bengali":
                return (
                    f"নমস্কার {name_part}দা, কারিগর খাতা থেকে বলছি — আপনার কাছে {w_str}{item} "
                    f"({oid_part}জমা {due}) আছে। কাজ কতদূর এগিয়েছে?"
                )
            if lang_name == "Tamil":
                return (
                    f"வணக்கம் {name_part}, காரிகர் காதாவிலிருந்து பேசுகிறேன் — உங்களிடம் {w_str}{item} "
                    f"({oid_part}கடைசி தேதி {due}) உள்ளது. வேலை எவ்வளவு முடிந்திருக்கிறது?"
                )
            return (
                f"Namaste {first or 'there'}, calling from KarigarKhata — you have {w_str}{item} "
                f"({oid_part}due {due}). How far is the work done so far?"
            )

        named_tpl, default_tpl = cls._NATIVE_GREETINGS.get(
            lang_name, cls._NATIVE_GREETINGS["English"]
        )
        if first:
            return named_tpl.format(first=first)
        return default_tpl

    @staticmethod
    def extract_end_call_and_clean(text: str) -> tuple[str, bool]:
        """Strip hidden [END_CALL] control marker before TTS and return (cleaned_text, should_end_call)."""
        raw = (text or "").strip()
        should_end = bool(re.search(r"\[END_CALL\]", raw, flags=re.IGNORECASE))
        cleaned = re.sub(r"\[END_CALL\]", "", raw, flags=re.IGNORECASE).strip()
        return cleaned, should_end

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
        """Reject empty strings, non-speech noise, and pure filler words; allow Unicode regional speech."""
        cleaned = (text or "").strip()
        if not cleaned or len(cleaned) < 2:
            return False
        non_punct = re.sub(r"[\s.,!?;:'\"`~@#$%^&*()\-_=+\[\]{}\\|/<>]+", "", cleaned)
        if len(non_punct) < 2:
            return False
        words = re.findall(r"[^\s.,!?;:'\"`]+", cleaned.lower())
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
            r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|repu|ellundi|kal|parso|aaj)"
            r"(?:\s+(?:morning|afternoon|evening|night|shaam|subah))?"
            r"(?:\s+(?:by|at|around|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)\b",
            r"((?:రేపు|ఎల్లుండి|ఈరోజు|రేపు\s+సాయంత్రం|రేపు\s+ఉదయం|ఈరోజు\s+సాయంత్రం|సాయంత్రం|ఉదయం|రాత్రి|మధ్యాహ్నం)(?:\s+\d{1,2}(?::\d{2})?\s*(?:గంటలకు|am|pm)?)?)",
            r"((?:कल|परसों|आज|कल\s+शाम|कल\s+सुबह|आज\s+शाम|शाम|सुबह|रात)(?:\s+\d{1,2}(?::\d{2})?\s*(?:बजे|am|pm)?)?)",
            r"((?:আগামীকাল|আজ|সন্ধ্যা|সকাল)(?:\s+\d{1,2}(?::\d{2})?\s*(?:টায়|am|pm)?)?)",
            r"\b((?:by|at|around|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
            r"\b(in\s+\d+\s+(?:hours?|hrs?|days?|minutes?|mins?))\b",
            r"\b((?:evening|morning|afternoon)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b",
            r"\b(\d{1,2}(?::\d{2})?\s*(?:am|pm|గంటలకు|बजे))\b",
        )
        latest: Optional[str] = None
        from app.services.ops_agent.date_extract import extract_delivery_commitment

        for turn in turns:
            if turn.get("role") != "caller":
                continue
            text = str(turn.get("text") or "").strip()
            if not text:
                continue
            commitment = extract_delivery_commitment(text)
            if commitment.get("date"):
                latest = str(commitment["display"])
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
                f"and is wrapping up. Give a crisp, warm 1-sentence goodbye mentioning '{deadline}', "
                "and append [END_CALL] at the very end."
            )
        if deadline:
            return (
                f"[COORDINATOR STAGE 2 - CONFIRM DEADLINE]: The caller stated a deadline ('{deadline}'). "
                f"Confirm '{deadline}' concisely in 1 sentence; if work stage is also known, say goodbye and append [END_CALL]."
            )
        return (
            "[COORDINATOR STAGE 1 - CHECK WORK & ASK DEADLINE]: Ask concisely for (1) work stage/% completed "
            "and (2) exact delivery readiness/date. Keep it to 1-2 crisp sentences."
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
        language: Optional[str] = None,
        order_record: Optional[dict] = None,
        rag_memory: Optional[dict] = None,
    ) -> Optional[str]:
        """Call LyzrVoiceAgentService for every real spoken utterance in the Karigar's language."""
        self.last_should_end_call = False
        intro_name, _ = self._extract_intro_name(user_text)
        if intro_name:
            self._caller_names[call_id] = intro_name
            self._caller_names.move_to_end(call_id)
            while len(self._caller_names) > 500:
                self._caller_names.popitem(last=False)

        if not self.is_meaningful_utterance(user_text):
            logger.info("Credit guard skipped non-meaningful transcript: %r", user_text)
            return None

        lang_name = normalize_language_name(language)
        fallback_reply = self._LOCALIZED_FALLBACKS.get(lang_name, self._LOCALIZED_FALLBACKS["English"])

        if not settings.is_lyzr_configured:
            self.last_lyzr_error = "lyzr_not_configured"
            return fallback_reply

        agent_id = settings.LYZR_AGENT_ID.strip()
        scoped_session = f"{agent_id}-{call_id}"
        caller_name = (
            self._caller_names.get(call_id)
            or (contact_name or "").strip()
            or "Local Caller"
        )
        context_note = (context or "").strip()
        record_line = self._format_order_record_line(order_record)
        stage_directive = self.detect_coordinator_stage(conversation_history, user_text)
        language_requirement = (
            f"[LANGUAGE REQUIREMENT]: The Karigar's call language is {lang_name}. "
            f"Reply naturally in everyday spoken {lang_name} written in native {lang_name} script "
            "(1–2 crisp, direct sentences max, under 24 words, zero filler pleasantries)."
        )
        pin_to_pin = (
            f"[GOLD LEDGER RECORD]: {record_line}. "
            "You ALREADY know these exact gold ledger facts. NEVER ask how much gold they hold. "
            "Ask ONLY for missing details: (1) current work stage/% completed, and (2) delivery readiness/date. "
            if record_line
            else ""
        )
        end_call_rule = (
            "Once BOTH work stage/progress AND delivery readiness/date are confirmed (or if Karigar says goodbye/busy), "
            "give a 1-sentence goodbye and append [END_CALL] at the very end."
        )
        base_prompt = (
            f"You are Ananya, a crisp, smart workshop coordinator at KarigarKhata on a call with {caller_name}. "
            "Remember earlier turns. Say gold weights cleanly (e.g. '32.4 grams'). "
            "Never output markdown, asterisks, or bullet points. "
            f"{pin_to_pin}{language_requirement} {stage_directive} {end_call_rule}"
        )
        if context_note:
            base_prompt = f"{base_prompt} Context: {context_note}."
        if rag_memory and rag_memory.get("memory_brief"):
            brief = str(rag_memory["memory_brief"]).replace("\n", " ")
            base_prompt = f"{base_prompt} [PRE-CALL MEMORY BRIEF]: {brief}"
            gaps = rag_memory.get("unresolved_questions") or []
            if gaps:
                base_prompt = f"{base_prompt} [UNRESOLVED GAPS TO CONFIRM]: {' '.join(gaps)}"
        if conversation_history:
            history_lines = []
            for turn in conversation_history:
                role_label = "Caller" if turn.get("role") == "caller" else "Coordinator"
                text_val = str(turn.get("text") or "").strip()
                if text_val:
                    history_lines.append(f"{role_label}: {text_val}")
            if history_lines:
                base_prompt = f"{base_prompt}\nTranscript so far:\n" + "\n".join(history_lines)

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
                current_language=lang_name,
            )
            if resp.success and resp.response_text and resp.response_text.strip():
                self.last_lyzr_error = None
                cleaned_raw, should_end = self.extract_end_call_and_clean(resp.response_text)
                self.last_should_end_call = should_end
                return self.sanitize_spoken_reply(cleaned_raw)
            self.last_lyzr_error = resp.error_message or "empty_lyzr_response"
            logger.warning("Lyzr turn returned empty/error: %s", self.last_lyzr_error)
            return fallback_reply
        except Exception as exc:
            self.last_lyzr_error = f"exception:{type(exc).__name__}"
            logger.warning("Lyzr turn failed: %s", exc)
            return fallback_reply


class LocalPiperTts:
    """Expressive neural Indian-English TTS (`edge-tts` NeerjaNeural) with LRU cache, PyAV in-memory decode, Piper & macOS `say` fallback."""

    _EDGE_VOICE = "en-IN-NeerjaNeural"
    _EDGE_RATE = "+18%"
    _EDGE_PITCH = "+2Hz"
    _PHRASE_CACHE_MAX = 128
    _PREWARM_PHRASES = (
        "Okay, got it.",
        "Thank you, update noted. Bye!",
        "One moment please.",
    )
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
        self._phrase_cache: OrderedDict[Tuple[str, str, str], bytes] = OrderedDict()
        self.last_provider: str = "edge"

    def _get_voice(self):
        if self._voice is None and self.model_path.exists():
            with self._lock:
                if self._voice is None and self.model_path.exists():
                    from piper import PiperVoice

                    self._voice = PiperVoice.load(str(self.model_path))
        return self._voice

    async def _stream_edge_mp3_bytes(self, text: str, voice_name: str) -> bytes:
        import edge_tts

        comm = edge_tts.Communicate(
            text,
            voice=voice_name,
            rate=self._EDGE_RATE,
            pitch=self._EDGE_PITCH,
        )
        chunks = bytearray()

        async def _collect() -> bytes:
            async for item in comm.stream():
                if item.get("type") == "audio":
                    data = item.get("data")
                    if data:
                        chunks.extend(data)
            return bytes(chunks)

        return await asyncio.wait_for(_collect(), timeout=8.0)

    @staticmethod
    def _decode_mp3_bytes_to_ulaw_8k(mp3_bytes: bytes) -> bytes:
        import av

        container = av.open(io.BytesIO(mp3_bytes), format="mp3")
        resampler = av.AudioResampler(format="s16", layout="mono", rate=8000)
        pcm_chunks = []
        for frame in container.decode(audio=0):
            for rframe in resampler.resample(frame):
                pcm_chunks.append(rframe.to_ndarray().tobytes())
        for rframe in resampler.resample(None):
            pcm_chunks.append(rframe.to_ndarray().tobytes())
        pcm8k = b"".join(pcm_chunks)
        trimmed = _trim_pcm16_silence(pcm8k)
        return pcm16_8k_to_ulaw(trimmed)

    async def _synthesize_edge_tts_ulaw_async(
        self, text: str, voice_name: Optional[str] = None
    ) -> bytes:
        selected_voice = voice_name or self._EDGE_VOICE
        mp3_bytes = await self._stream_edge_mp3_bytes(text, selected_voice)
        if not mp3_bytes:
            return b""
        return await asyncio.to_thread(self._decode_mp3_bytes_to_ulaw_8k, mp3_bytes)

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
                        length_scale=0.85,
                        noise_scale=0.45,
                        noise_w_scale=0.65,
                        normalize_audio=True,
                        volume=0.9,
                        sentence_silence=0.12,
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
            cmd = ["say", "-r", "198"]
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
            frames = _trim_pcm16_silence(frames)
            return pcm16_8k_to_ulaw(frames)

    def _cache_key(self, voice_name: str, text: str) -> Tuple[str, str, str]:
        normalized = " ".join((text or "").split()).lower()
        return (voice_name, self._EDGE_RATE, normalized)

    def _cache_get(self, key: Tuple[str, str, str]) -> Optional[bytes]:
        with self._lock:
            val = self._phrase_cache.get(key)
            if val is not None:
                self._phrase_cache.move_to_end(key)
            return val

    def _cache_put(self, key: Tuple[str, str, str], audio: bytes) -> None:
        if not audio:
            return
        with self._lock:
            self._phrase_cache[key] = audio
            self._phrase_cache.move_to_end(key)
            while len(self._phrase_cache) > self._PHRASE_CACHE_MAX:
                self._phrase_cache.popitem(last=False)

    async def prewarm_phrase_cache(self) -> int:
        """Pre-warm common short acknowledgement/closing lines in memory."""
        results = await asyncio.gather(
            *(self.synthesize_ulaw_async(phrase, language="English") for phrase in self._PREWARM_PHRASES),
            return_exceptions=True,
        )
        warmed = sum(1 for r in results if isinstance(r, (bytes, bytearray)) and len(r) > 0)
        logger.info("Edge-TTS phrase cache pre-warmed (%d/%d phrases)", warmed, len(self._PREWARM_PHRASES))
        return warmed

    async def synthesize_ulaw_async(self, text: str, language: Optional[str] = None) -> bytes:
        cleaned = (text or "").strip()
        if not cleaned:
            return b""

        tts_provider = os.getenv("TTS_PROVIDER", "edge").strip().lower()
        if tts_provider == "kokoro":
            try:
                from app.services.speech.kokoro_tts import kokoro_tts_engine

                kokoro_bytes = await kokoro_tts_engine.synthesize_ulaw_async(
                    cleaned, language=language
                )
                if kokoro_bytes:
                    self.last_provider = "kokoro"
                    return kokoro_bytes
            except Exception as exc:
                logger.warning("Kokoro TTS failed (%s); falling back to Edge-TTS/Piper", exc)

        if tts_provider == "piper":
            self.last_provider = "piper"
            return await asyncio.to_thread(self._synthesize_local_ulaw, cleaned)

        voice_name = resolve_edge_voice_for_language(language)
        key = self._cache_key(voice_name, cleaned)
        cached = self._cache_get(key)
        if cached is not None:
            self.last_provider = "edge-cache"
            return cached

        try:
            edge_bytes = await self._synthesize_edge_tts_ulaw_async(cleaned, voice_name=voice_name)
            if edge_bytes:
                self._cache_put(key, edge_bytes)
                self.last_provider = "edge"
                return edge_bytes
        except Exception as exc:
            logger.warning("Edge-TTS (%s) failed (%s); falling back to local Piper/say", voice_name, exc)
        self.last_provider = "piper"
        return await asyncio.to_thread(self._synthesize_local_ulaw, cleaned)

    async def synthesize_mp3_async(self, text: str, language: str = "English") -> bytes:
        """Synthesize natural Edge-TTS MP3 audio for browser playback in the target language."""
        cleaned = (text or "").strip()
        if not cleaned:
            return b""
        voice_name = resolve_edge_voice_for_language(language)
        try:
            return await self._stream_edge_mp3_bytes(cleaned, voice_name)
        except Exception as exc:
            logger.warning("Edge-TTS MP3 (%s) failed: %s", voice_name, exc)
            return b""


async def translate_text_async(
    text: str,
    source_language: str = "Telugu",
    target_language: str = "English",
) -> str:
    """Translate text immediately from source_language (e.g. Telugu) to target_language (e.g. Bengali)."""
    cleaned = (text or "").strip()
    if not cleaned:
        return ""
    src_name = normalize_language_name(source_language)
    tgt_name = normalize_language_name(target_language)
    if src_name == tgt_name:
        return cleaned

    src_code = resolve_whisper_language_code(src_name)
    tgt_code = resolve_whisper_language_code(tgt_name)

    try:
        import httpx

        async with httpx.AsyncClient(timeout=3.5) as client:
            resp = await client.get(
                "https://translate.googleapis.com/translate_a/single",
                params={
                    "client": "gtx",
                    "sl": src_code,
                    "tl": tgt_code,
                    "dt": "t",
                    "q": cleaned,
                },
            )
            if resp.status_code == 200:
                payload = resp.json()
                if isinstance(payload, list) and payload and isinstance(payload[0], list):
                    translated = "".join(
                        str(seg[0]) for seg in payload[0] if isinstance(seg, list) and seg and seg[0]
                    ).strip()
                    if translated:
                        return translated
    except Exception as exc:
        logger.warning("Fast translate (%s->%s) failed: %s", src_code, tgt_code, exc)

    if settings.is_lyzr_configured:
        try:
            agent_id = settings.LYZR_AGENT_ID.strip()
            prompt = (
                f"Translate ONLY the following {src_name} message into natural spoken {tgt_name} "
                f"written in native {tgt_name} script. Output ONLY the translated text, nothing else."
            )
            resp = await lyzr_voice_service.run_conversation_turn(
                call_id=f"{agent_id}-translate-{src_code}-{tgt_code}",
                customer_name="Owner",
                customer_utterance=cleaned,
                business_name="KarigarKhata",
                call_purpose="Live Call Translation",
                base_prompt=prompt,
                agent_id_override=agent_id,
                current_language=tgt_name,
            )
            if resp.success and resp.response_text and resp.response_text.strip():
                return resp.response_text.strip()
        except Exception as exc:
            logger.warning("Lyzr translate fallback failed: %s", exc)

    return cleaned


class LyzrVoicePipeline:
    """Unified Phase 13.2 local speech + credit-safe Lyzr voice pipeline."""

    def __init__(self) -> None:
        self.stt = LocalWhisperStt()
        self.brain = CreditSafeLyzrBrain()
        self.tts = LocalPiperTts()


lyzr_voice_pipeline = LyzrVoicePipeline()
