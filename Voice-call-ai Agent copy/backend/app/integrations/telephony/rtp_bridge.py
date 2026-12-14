import asyncio
import audioop
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import re
import struct
import time
from typing import Dict, List, Optional, Tuple
import wave

from app.core.config import settings
from app.services.speech.call_history_store import call_history_store
from app.services.speech.lyzr_voice_pipeline import CreditSafeLyzrBrain, lyzr_voice_pipeline

logger = logging.getLogger(__name__)
_RECORDINGS_DIR = Path(__file__).resolve().parents[3] / "data" / "recordings"

RTP_HEADER_SIZE = 12
SERVER_RTP_SSRC = 0x56504149  # "VPAI" distinct from Asterisk's SSRC
ULAW_FRAME_BYTES = 160  # 20ms @ 8kHz G.711 u-law
ULAW_SILENCE_BYTE = b"\xff"

VAD_RMS_THRESHOLD = 350
VAD_MIN_SPEECH_FRAMES = 12  # ~240ms
VAD_SILENCE_END_FRAMES = int(os.getenv("VOICE_VAD_SILENCE_FRAMES", "26"))  # ~520ms
VAD_POST_PLAYBACK_GUARD_SEC = 0.30  # 300ms echo guard after TTS finishes
MAX_USER_TURNS = int(os.getenv("VOICE_MAX_USER_TURNS", "7"))


@dataclass
class RtpPacketInfo:
    version: int
    payload_type: int
    sequence_number: int
    timestamp: int
    ssrc: int
    payload: bytes


def parse_rtp_packet(data: bytes) -> Optional[RtpPacketInfo]:
    """Parse a standard 12-byte RTP header + PCM payload."""
    if len(data) < RTP_HEADER_SIZE:
        return None
    b0, b1, seq, ts, ssrc = struct.unpack("!BBHII", data[:RTP_HEADER_SIZE])
    version = (b0 >> 6) & 0x03
    csrc_count = b0 & 0x0F
    has_extension = bool((b0 >> 4) & 0x01)
    payload_type = b1 & 0x7F

    offset = RTP_HEADER_SIZE + (csrc_count * 4)
    if has_extension and len(data) >= offset + 4:
        _, ext_len_words = struct.unpack("!HH", data[offset : offset + 4])
        offset += 4 + (ext_len_words * 4)

    if offset > len(data):
        return None

    return RtpPacketInfo(
        version=version,
        payload_type=payload_type,
        sequence_number=seq,
        timestamp=ts,
        ssrc=ssrc,
        payload=data[offset:],
    )


def build_rtp_packet(
    payload_type: int,
    sequence_number: int,
    timestamp: int,
    ssrc: int,
    payload: bytes,
) -> bytes:
    """Build a standard 12-byte RTP v2 header + PCM payload."""
    header = struct.pack(
        "!BBHII",
        0x80,
        payload_type & 0x7F,
        sequence_number & 0xFFFF,
        timestamp & 0xFFFFFFFF,
        ssrc & 0xFFFFFFFF,
    )
    return header + payload


class _RtpEchoProtocol(asyncio.DatagramProtocol):
    def __init__(self, server: "RtpEchoBridgeServer") -> None:
        self.server = server
        self.transport: Optional[asyncio.DatagramTransport] = None
        # Per-peer monotonic RTP sequence & timestamp state
        self._peer_state: Dict[Tuple[str, int], Tuple[int, int]] = {}

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self.transport = transport  # type: ignore[assignment]
        self.server._protocol = self

    def next_seq_ts(self, addr: Tuple[str, int], payload_type: int) -> Tuple[int, int]:
        seq, ts = self._peer_state.get(addr, (1, 0))
        ts_step = 160 if payload_type in (0, 8) else 320
        self._peer_state[addr] = ((seq + 1) & 0xFFFF, (ts + ts_step) & 0xFFFFFFFF)
        return seq, ts

    def datagram_received(self, data: bytes, addr: Tuple[str, int]) -> None:
        parsed = parse_rtp_packet(data)
        if not parsed:
            return

        self.server.packets_received += 1
        self.server.bytes_received += len(parsed.payload)
        self.server.last_peer = f"{addr[0]}:{addr[1]}"
        self.server.last_payload_type = parsed.payload_type

        if self.server.mode == "ai_voice":
            self.server.handle_ai_voice_packet(parsed.payload, parsed.payload_type, addr)
        elif self.server.echo_enabled and self.transport is not None:
            seq, ts = self.next_seq_ts(addr, parsed.payload_type)
            out_ssrc = SERVER_RTP_SSRC if parsed.ssrc != SERVER_RTP_SSRC else (SERVER_RTP_SSRC ^ 1)
            outbound = build_rtp_packet(
                payload_type=parsed.payload_type,
                sequence_number=seq,
                timestamp=ts,
                ssrc=out_ssrc,
                payload=parsed.payload,
            )
            self.transport.sendto(outbound, addr)
            self.server.packets_sent += 1

        if self.server.packets_received % 100 == 1:
            logger.info(
                "RTP %s stats | rx=%d tx=%d bytes=%d pt=%d peer=%s",
                self.server.mode,
                self.server.packets_received,
                self.server.packets_sent,
                self.server.bytes_received,
                parsed.payload_type,
                self.server.last_peer,
            )


class RtpEchoBridgeServer:
    """Local UDP RTP server for Asterisk externalMedia (echo & Phase 13.2 AI voice)."""

    def __init__(self, listen_host: str = "0.0.0.0", listen_port: int = 40000) -> None:
        self.listen_host = listen_host
        self.listen_port = listen_port
        self.echo_enabled = True
        self.mode: str = "echo"
        self.call_id: str = "local-call"
        self.extension: str = "1002"
        self.contact_name: Optional[str] = None
        self.context: Optional[str] = None
        self.order_record: Optional[dict] = None
        self.active_language: str = "English"
        self.call_state: str = "idle"
        self.call_turns: List[Dict[str, str]] = []
        self.confirmed_deadline: Optional[str] = None
        self.rag_memory: Optional[dict] = None
        self.call_started_at: Optional[str] = None
        self.turns_completed: int = 0
        self.last_transcript: Optional[str] = None
        self.last_ai_reply: Optional[str] = None

        self.packets_received = 0
        self.packets_sent = 0
        self.bytes_received = 0
        self.last_peer: Optional[str] = None
        self.last_payload_type: Optional[int] = None
        self._transport: Optional[asyncio.DatagramTransport] = None
        self._protocol: Optional[_RtpEchoProtocol] = None

        # Per-call AI voice session state
        self._active_peer: Optional[Tuple[str, int]] = None
        self._active_pt: int = 0
        self._greeted: bool = False
        self._ai_speaking: bool = False
        self._ignore_mic_until: float = 0.0
        self._speech_buffer = bytearray()
        self._speech_frames: int = 0
        self._silence_frames: int = 0
        self._in_speech: bool = False
        self._allow_barge_in: bool = False
        self._playback_task: Optional[asyncio.Task] = None
        self._turn_task: Optional[asyncio.Task] = None
        self._recording_pcm = bytearray()

    def configure_session(
        self,
        mode: str = "echo",
        call_id: Optional[str] = None,
        contact_name: Optional[str] = None,
        context: Optional[str] = None,
        extension: Optional[str] = None,
        language: Optional[str] = None,
        order_record: Optional[dict] = None,
        rag_memory: Optional[dict] = None,
    ) -> None:
        next_contact_name = (
            contact_name.strip() or None if contact_name is not None else self.contact_name
        )
        next_context = context.strip() or None if context is not None else self.context
        next_extension = extension.strip() or "1002" if extension is not None else self.extension
        next_language = language.strip() or "English" if language is not None else self.active_language
        next_order_record = order_record if order_record is not None else self.order_record
        next_rag_memory = rag_memory if rag_memory is not None else self.rag_memory
        self.end_session()
        self.mode = mode if mode in ("echo", "ai_voice") else "echo"
        self.call_id = call_id or "local-call"
        self.extension = next_extension
        self.contact_name = next_contact_name
        self.context = next_context
        self.order_record = next_order_record
        self.rag_memory = next_rag_memory
        self.active_language = next_language
        if self.mode == "ai_voice":
            self.turns_completed = 0
            self.last_transcript = None
            self.last_ai_reply = None
            self.call_turns = []
            self.confirmed_deadline = None
            self.call_started_at = datetime.now(timezone.utc).isoformat()
            self.call_state = "listening"
            self._greeted = False
            self._ai_speaking = False
            self._ignore_mic_until = 0.0
            self._recording_pcm.clear()
        logger.info(
            "Configured RTP bridge session | mode=%s lyzr_configured=%s call_id=%s contact_name=%s",
            self.mode,
            settings.is_lyzr_configured,
            self.call_id,
            self.contact_name,
        )

    def flush_recording(self, call_id: Optional[str] = None) -> str:
        """Write buffered 8kHz mono PCM16 call audio to WAV and return its playback URL."""
        if not self._recording_pcm:
            return ""
        raw_id = (call_id or self.call_id or "local-call").strip()
        safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", raw_id) or "local-call"
        try:
            _RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)
            wav_path = _RECORDINGS_DIR / f"{safe_id}.wav"
            with wave.open(str(wav_path), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(8000)
                wf.writeframes(bytes(self._recording_pcm))
            if not os.getenv("PYTEST_CURRENT_TEST"):
                from app.services.security.vault_crypto import encrypt_file_in_place

                encrypt_file_in_place(wav_path)
            return f"/api/karigar-voice/call-logs/{safe_id}/audio"
        except Exception as exc:
            logger.warning("Failed to save WAV recording for %s: %s", safe_id, exc)
            return ""

    def _persist_active_call_log(self) -> None:
        if self.mode != "ai_voice" or not self.call_turns:
            return
        ended_at = datetime.now(timezone.utc)
        started_iso = self.call_started_at or ended_at.isoformat()
        try:
            started_dt = datetime.fromisoformat(started_iso)
            duration_sec = max(0, int((ended_at - started_dt).total_seconds()))
        except Exception:
            duration_sec = 0
        try:
            ai_turns = [t for t in self.call_turns if t.get("role") == "ai"]
            summary_text = ai_turns[-1]["text"] if ai_turns else (self.last_ai_reply or "")
            audio_url = self.flush_recording()
            call_history_store.upsert_call_log(
                {
                    "call_id": self.call_id,
                    "contact_name": self.contact_name or "Local Caller",
                    "extension": self.extension or "1002",
                    "context": self.context or "",
                    "started_at": started_iso,
                    "ended_at": ended_at.isoformat(),
                    "duration_seconds": duration_sec,
                    "turns": list(self.call_turns),
                    "turns_completed": self.turns_completed,
                    "lyzr_calls_made": lyzr_voice_pipeline.brain.lyzr_calls_made,
                    "confirmed_deadline": self.confirmed_deadline or "",
                    "language": self.active_language or "English",
                    "audio_url": audio_url,
                    "summary": summary_text,
                    "status": "completed",
                }
            )
        except Exception as exc:
            logger.warning("Failed to persist call log for %s: %s", self.call_id, exc)

    def end_session(self) -> None:
        self._persist_active_call_log()
        self.cancel_playback()
        if self._turn_task and not self._turn_task.done():
            self._turn_task.cancel()
        self._turn_task = None
        self._active_peer = None
        self.contact_name = None
        self.context = None
        self.order_record = None
        self.rag_memory = None
        self.active_language = "English"
        self.confirmed_deadline = None
        self.call_state = "idle"
        self._greeted = False
        self._ai_speaking = False
        self._ignore_mic_until = 0.0
        self._speech_buffer.clear()
        self._recording_pcm.clear()
        self.call_turns.clear()
        self.turns_completed = 0
        self.call_started_at = None
        self.mode = "echo"
        self._speech_frames = 0
        self._silence_frames = 0
        self._in_speech = False

    def cancel_playback(self) -> bool:
        if self._playback_task and not self._playback_task.done():
            self._playback_task.cancel()
            self._playback_task = None
            return True
        return False

    def handle_ai_voice_packet(self, payload: bytes, payload_type: int, addr: Tuple[str, int]) -> None:
        self._active_peer = addr
        self._active_pt = payload_type

        if not self._greeted:
            self._greeted = True
            self._schedule_greeting()

        # Half-duplex echo protection: never let speaker bleed cancel TTS or pollute STT
        if self._ai_speaking or time.monotonic() < self._ignore_mic_until:
            if self._speech_buffer or self._in_speech:
                self._speech_buffer.clear()
                self._speech_frames = 0
                self._silence_frames = 0
                self._in_speech = False
            return

        if not payload:
            return

        pcm = audioop.ulaw2lin(payload, 2)
        rms = audioop.rms(pcm, 2)

        if rms >= VAD_RMS_THRESHOLD:
            self._speech_buffer.extend(payload)
            self._speech_frames += 1
            self._silence_frames = 0
            self._in_speech = True
        elif self._in_speech:
            self._speech_buffer.extend(payload)
            self._silence_frames += 1
            if self._silence_frames >= VAD_SILENCE_END_FRAMES:
                utterance = bytes(self._speech_buffer)
                speech_frames = self._speech_frames
                self._speech_buffer.clear()
                self._speech_frames = 0
                self._silence_frames = 0
                self._in_speech = False
                if speech_frames >= VAD_MIN_SPEECH_FRAMES:
                    logger.info(
                        "VAD speech segment captured | frames=%d bytes=%d",
                        speech_frames,
                        len(utterance),
                    )
                    self._schedule_turn(utterance)

    async def prewarm_greeting(self) -> None:
        """Pre-synthesize the pin-to-pin opening greeting while Asterisk rings."""
        try:
            greeting = CreditSafeLyzrBrain.build_greeting(
                self.contact_name,
                self.active_language,
                order_record=self.order_record,
                rag_memory=self.rag_memory,
            )
            await lyzr_voice_pipeline.tts.synthesize_ulaw_async(
                greeting,
                language=self.active_language,
            )
        except Exception as exc:
            logger.debug("Greeting pre-warm skipped: %s", exc)

    def _schedule_greeting(self) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        self.cancel_playback()
        self._allow_barge_in = False
        self._ai_speaking = True
        self.call_state = "greeting"
        greeting = CreditSafeLyzrBrain.build_greeting(
            self.contact_name,
            self.active_language,
            order_record=self.order_record,
            rag_memory=self.rag_memory,
        )
        self.last_ai_reply = greeting
        self.call_turns.append(
            {"role": "ai", "text": greeting, "timestamp": datetime.now(timezone.utc).isoformat()}
        )
        self._playback_task = loop.create_task(
            self._speak_text(greeting, allow_barge_in=False, is_greeting=True, language=self.active_language)
        )

    def _schedule_turn(self, ulaw_utterance: bytes) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if self._turn_task and not self._turn_task.done():
            self._turn_task.cancel()
        self._turn_task = loop.create_task(self._process_turn(ulaw_utterance))

    async def _process_turn(self, ulaw_utterance: bytes) -> None:
        try:
            turn_t0 = time.perf_counter()
            self.call_state = "analyzing"
            t_stt0 = time.perf_counter()
            transcript, detected_lang = await lyzr_voice_pipeline.stt.transcribe_ulaw_async(
                ulaw_utterance,
                language=self.active_language,
            )
            stt_ms = (time.perf_counter() - t_stt0) * 1000.0
            if not transcript:
                logger.info("STT returned empty transcript for %d bytes", len(ulaw_utterance))
                self.call_state = "listening"
                return
            logger.info("STT transcript=%r lang=%s", transcript, detected_lang)
            self._recording_pcm.extend(audioop.ulaw2lin(ulaw_utterance, 2))
            self._recording_pcm.extend(b"\x00" * 2400)
            self.last_transcript = transcript
            self.call_turns.append(
                {
                    "role": "caller",
                    "text": transcript,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
            )
            deadline = CreditSafeLyzrBrain.extract_deadline_from_turns(self.call_turns)
            if deadline:
                self.confirmed_deadline = deadline
            t_llm0 = time.perf_counter()
            reply = await lyzr_voice_pipeline.brain.generate_reply(
                call_id=self.call_id,
                user_text=transcript,
                detected_language=detected_lang,
                contact_name=self.contact_name,
                context=self.context,
                conversation_history=self.call_turns,
                language=self.active_language,
                order_record=self.order_record,
                rag_memory=self.rag_memory,
            )
            llm_ms = (time.perf_counter() - t_llm0) * 1000.0
            if not reply:
                self.call_state = "listening"
                return
            self.last_ai_reply = reply
            self.turns_completed += 1
            should_end = lyzr_voice_pipeline.brain.last_should_end_call or (
                self.turns_completed >= MAX_USER_TURNS
            )
            self.call_turns.append(
                {
                    "role": "ai",
                    "text": reply,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
            )

            self.cancel_playback()
            loop = asyncio.get_running_loop()
            self._playback_task = loop.create_task(
                self._speak_text(
                    reply,
                    allow_barge_in=False,
                    language=self.active_language,
                    end_call_after=should_end,
                    stt_ms=stt_ms,
                    llm_ms=llm_ms,
                    turn_t0=turn_t0,
                )
            )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self.call_state = "listening"
            logger.exception("AI voice turn failed: %s", exc)

    async def _speak_text(
        self,
        text: str,
        allow_barge_in: bool = False,
        is_greeting: bool = False,
        language: str = "English",
        end_call_after: bool = False,
        stt_ms: Optional[float] = None,
        llm_ms: Optional[float] = None,
        turn_t0: Optional[float] = None,
    ) -> None:
        try:
            self._allow_barge_in = False
            self._ai_speaking = True
            self.call_state = "greeting" if is_greeting else "speaking"

            # Sentence-chunked TTS: split multi-sentence replies and pre-synthesize sentence 2+ while playing sentence 1
            chunks = [c.strip() for c in re.split(r"(?<=[.!?।])\s+", (text or "").strip()) if c.strip()]
            if not chunks:
                chunks = [text]

            t_tts0 = time.perf_counter()
            synth_tasks = [
                asyncio.create_task(lyzr_voice_pipeline.tts.synthesize_ulaw_async(chunk, language=language))
                for chunk in chunks
            ]
            for idx, task in enumerate(synth_tasks):
                ulaw_audio = await task
                if idx == 0 and not is_greeting and stt_ms is not None and llm_ms is not None:
                    tts_ms = (time.perf_counter() - t_tts0) * 1000.0
                    total_ms = (
                        (time.perf_counter() - turn_t0) * 1000.0
                        if turn_t0 is not None
                        else (stt_ms + llm_ms + tts_ms)
                    )
                    provider = getattr(lyzr_voice_pipeline.tts, "last_provider", "unknown")
                    logger.info(
                        "[VOICE_LATENCY] stt_ms=%.1f llm_ms=%.1f tts_ms=%.1f total_ms=%.1f provider=%s",
                        stt_ms,
                        llm_ms,
                        tts_ms,
                        total_ms,
                        provider,
                    )
                if ulaw_audio:
                    rms = audioop.rms(audioop.ulaw2lin(ulaw_audio, 2), 2)
                    before_tx = self.packets_sent
                    logger.info(
                        "Queuing AI voice TTS chunk %d/%d | bytes=%d rms=%d peer=%s text=%r",
                        idx + 1,
                        len(synth_tasks),
                        len(ulaw_audio),
                        rms,
                        self._active_peer,
                        chunks[idx][:60],
                    )
                    await self._stream_ulaw_audio(ulaw_audio)
                    logger.info(
                        "Finished AI voice TTS chunk %d/%d | packets_sent=%d total_tx=%d",
                        idx + 1,
                        len(synth_tasks),
                        self.packets_sent - before_tx,
                        self.packets_sent,
                    )
                else:
                    logger.warning("AI voice TTS produced 0 bytes for text=%r", chunks[idx][:60])

            if end_call_after:
                await asyncio.sleep(0.35)
                self._persist_active_call_log()
                from app.integrations.telephony.asterisk_ari_listener import ari_event_manager

                await ari_event_manager.hangup_active_calls()
                self.end_session()
                return
        except asyncio.CancelledError:
            logger.info("AI voice playback cancelled (hangup or new session)")
            raise
        except Exception as exc:
            logger.exception("AI voice TTS playback failed: %s", exc)
        finally:
            self._allow_barge_in = False
            self._ai_speaking = False
            self._ignore_mic_until = time.monotonic() + VAD_POST_PLAYBACK_GUARD_SEC
            self._speech_buffer.clear()
            self._speech_frames = 0
            self._silence_frames = 0
            self._in_speech = False
            if self.mode == "ai_voice" and not end_call_after:
                self.call_state = "listening"

    async def _stream_ulaw_audio(self, ulaw_bytes: bytes) -> None:
        if not ulaw_bytes or self._transport is None or self._protocol is None or self._active_peer is None:
            return
        loop = asyncio.get_running_loop()
        next_tick = loop.time()
        for offset in range(0, len(ulaw_bytes), ULAW_FRAME_BYTES):
            if self._active_peer is None or self._transport is None:
                break
            chunk = ulaw_bytes[offset : offset + ULAW_FRAME_BYTES]
            if len(chunk) < ULAW_FRAME_BYTES:
                chunk = chunk + (ULAW_SILENCE_BYTE * (ULAW_FRAME_BYTES - len(chunk)))
            self._recording_pcm.extend(audioop.ulaw2lin(chunk, 2))
            seq, ts = self._protocol.next_seq_ts(self._active_peer, self._active_pt)
            packet = build_rtp_packet(
                payload_type=self._active_pt,
                sequence_number=seq,
                timestamp=ts,
                ssrc=SERVER_RTP_SSRC,
                payload=chunk,
            )
            self._transport.sendto(packet, self._active_peer)
            self.packets_sent += 1
            next_tick += 0.020
            delay = next_tick - loop.time()
            if delay > 0:
                await asyncio.sleep(delay)
        self._recording_pcm.extend(b"\x00" * 2400)

    async def speak_translated_owner_message(
        self,
        source_text: str,
        source_language: str = "Telugu",
        target_language: Optional[str] = None,
        speak_on_call: bool = True,
        return_audio: bool = True,
    ) -> dict:
        """Translate owner's spoken/typed message (e.g. Telugu) into the Karigar's language and speak it on the live call."""
        import base64
        from datetime import datetime, timezone
        from app.services.speech.lyzr_voice_pipeline import (
            normalize_language_name,
            translate_text_async,
        )

        src_lang = normalize_language_name(source_language or "Telugu")
        tgt_lang = normalize_language_name(target_language or self.active_language or "English")
        translated = await translate_text_async(source_text, src_lang, tgt_lang)

        spoken_on_call = False
        if speak_on_call and self.mode == "ai_voice" and self.last_peer is not None:
            self.cancel_playback()
            self.call_turns.append(
                {
                    "role": "ai",
                    "text": f"[Owner {src_lang}→{tgt_lang}] {translated}",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
            )
            self.last_ai_reply = translated
            self._playback_task = asyncio.create_task(
                self._speak_text(translated, allow_barge_in=False, language=tgt_lang)
            )
            spoken_on_call = True

        audio_b64 = ""
        if return_audio and translated:
            mp3_bytes = await lyzr_voice_pipeline.tts.synthesize_mp3_async(translated, language=tgt_lang)
            if mp3_bytes:
                audio_b64 = base64.b64encode(mp3_bytes).decode("ascii")

        return {
            "source_text": source_text,
            "source_language": src_lang,
            "translated_text": translated,
            "target_language": tgt_lang,
            "spoken_on_call": spoken_on_call,
            "active_call_id": self.call_id if spoken_on_call else None,
            "audio_base64": audio_b64,
        }

    async def start(self) -> None:
        if self._transport is not None:
            return
        loop = asyncio.get_running_loop()
        transport, _ = await loop.create_datagram_endpoint(
            lambda: _RtpEchoProtocol(self),
            local_addr=(self.listen_host, self.listen_port),
        )
        self._transport = transport

    def stop(self) -> None:
        self.end_session()
        if self._transport is not None:
            self._transport.close()
            self._transport = None

    def stats(self) -> dict:
        return {
            "listening": self._transport is not None,
            "listen_host": self.listen_host,
            "listen_port": self.listen_port,
            "echo_enabled": self.echo_enabled,
            "mode": self.mode,
            "call_id": self.call_id,
            "contact_name": self.contact_name,
            "call_state": self.call_state,
            "call_turns": self.call_turns,
            "confirmed_deadline": self.confirmed_deadline,
            "active_language": self.active_language,
            "lyzr_configured": settings.is_lyzr_configured,
            "turns_completed": self.turns_completed,
            "lyzr_calls_made": lyzr_voice_pipeline.brain.lyzr_calls_made,
            "last_lyzr_error": lyzr_voice_pipeline.brain.last_lyzr_error,
            "last_transcript": self.last_transcript,
            "last_ai_reply": self.last_ai_reply,
            "packets_received": self.packets_received,
            "packets_sent": self.packets_sent,
            "bytes_received": self.bytes_received,
            "last_peer": self.last_peer,
            "last_payload_type": self.last_payload_type,
        }


rtp_echo_server = RtpEchoBridgeServer()
