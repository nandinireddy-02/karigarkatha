import { ArrowRight, Languages, Loader2, Mic, MicOff, Send, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { cn } from '../lib/cn'

const LANGUAGES = [
  'Telugu',
  'Bengali',
  'Hindi',
  'Tamil',
  'Marathi',
  'Gujarati',
  'Kannada',
  'English',
] as const

const SPEECH_LOCALE: Record<string, string> = {
  Telugu: 'te-IN',
  Bengali: 'bn-IN',
  Hindi: 'hi-IN',
  Tamil: 'ta-IN',
  Marathi: 'mr-IN',
  Gujarati: 'gu-IN',
  Kannada: 'kn-IN',
  English: 'en-IN',
}

type SpeechRecognitionCtor = new () => {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionResultEvent = {
  resultIndex: number
  results: ArrayLike<{
    isFinal: boolean
    0: { transcript: string }
  }>
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

type TranslatedItem = {
  id: string
  sourceText: string
  sourceLanguage: string
  translatedText: string
  targetLanguage: string
  spokenOnCall: boolean
  audioBase64: string
}

export async function translateAndSpeak(params: {
  text: string
  sourceLanguage: string
  targetLanguage: string
  speakOnCall?: boolean
  returnAudio?: boolean
}): Promise<{
  source_text: string
  source_language: string
  translated_text: string
  target_language: string
  spoken_on_call: boolean
  audio_base64: string
}> {
  const res = await fetch('/api/karigar-voice/translate-speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: params.text,
      source_language: params.sourceLanguage,
      target_language: params.targetLanguage,
      speak_on_call: params.speakOnCall ?? true,
      return_audio: params.returnAudio ?? true,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.detail || `Translation failed (${res.status})`)
  }
  return data
}

/**
 * Real-time Owner Voice Translator:
 * Speak or type in Telugu (or any language) -> immediately translates into the Karigar's call language
 * (e.g. Bengali, Hindi, Tamil) and speaks it onto the active SIP call + plays browser audio preview.
 */
export function LiveVoiceTranslator({
  karigarName,
  targetLanguage,
  defaultSourceLanguage = 'Telugu',
  compact = false,
}: {
  karigarName?: string
  targetLanguage: string
  defaultSourceLanguage?: string
  compact?: boolean
}) {
  const [sourceLang, setSourceLang] = useState(defaultSourceLanguage)
  const [targetLang, setTargetLang] = useState(
    LANGUAGES.includes(targetLanguage as (typeof LANGUAGES)[number]) ? targetLanguage : 'English',
  )
  const [inputText, setInputText] = useState('')
  const [interimText, setInterimText] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [playBrowserAudio, setPlayBrowserAudio] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<TranslatedItem[]>([])

  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const targetLangRef = useRef(targetLang)
  const sourceLangRef = useRef(sourceLang)
  const playBrowserRef = useRef(playBrowserAudio)

  useEffect(() => {
    targetLangRef.current = targetLang
  }, [targetLang])

  useEffect(() => {
    sourceLangRef.current = sourceLang
  }, [sourceLang])

  useEffect(() => {
    playBrowserRef.current = playBrowserAudio
  }, [playBrowserAudio])

  useEffect(() => {
    if (LANGUAGES.includes(targetLanguage as (typeof LANGUAGES)[number])) {
      setTargetLang(targetLanguage)
    }
  }, [targetLanguage])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop()
      } catch {
        // ignore
      }
    }
  }, [])

  const playAudioBase64 = (b64: string) => {
    if (!b64) return
    try {
      if (audioRef.current) {
        audioRef.current.pause()
      }
      const audio = new Audio(`data:audio/mpeg;base64,${b64}`)
      audioRef.current = audio
      void audio.play().catch(() => {
        // Autoplay may be blocked if not triggered by user gesture
      })
    } catch {
      // ignore playback error
    }
  }

  const sendPhrase = async (textToSend: string) => {
    const cleaned = textToSend.trim()
    if (!cleaned) return
    setBusy(true)
    setError(null)
    try {
      const res = await translateAndSpeak({
        text: cleaned,
        sourceLanguage: sourceLangRef.current,
        targetLanguage: targetLangRef.current,
        speakOnCall: true,
        returnAudio: true,
      })
      const entry: TranslatedItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceText: res.source_text,
        sourceLanguage: res.source_language,
        translatedText: res.translated_text,
        targetLanguage: res.target_language,
        spokenOnCall: res.spoken_on_call,
        audioBase64: res.audio_base64,
      }
      setItems((prev) => [entry, ...prev].slice(0, 12))
      if (res.audio_base64 && (!res.spoken_on_call || playBrowserRef.current)) {
        playAudioBase64(res.audio_base64)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate & speak')
    } finally {
      setBusy(false)
    }
  }

  const toggleMic = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop()
      } catch {
        // ignore
      }
      setListening(false)
      setInterimText('')
      return
    }

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError('Live microphone speech recognition is not supported in this browser. Type your message below.')
      return
    }

    setError(null)
    const rec = new Ctor()
    rec.lang = SPEECH_LOCALE[sourceLang] || 'te-IN'
    rec.continuous = true
    rec.interimResults = true

    rec.onresult = (event) => {
      let interim = ''
      let finalChunk = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const txt = res[0]?.transcript || ''
        if (res.isFinal) {
          finalChunk += txt + ' '
        } else {
          interim += txt
        }
      }
      setInterimText(interim.trim())
      if (finalChunk.trim()) {
        setInterimText('')
        void sendPhrase(finalChunk.trim())
      }
    }

    rec.onerror = (ev) => {
      if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setError(`Mic error: ${ev.error}`)
      }
      setListening(false)
    }

    rec.onend = () => {
      setListening(false)
      setInterimText('')
    }

    recognitionRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start microphone')
      setListening(false)
    }
  }

  return (
    <div
      className={cn(
        'rounded-xl border border-primary/20 bg-[#FAFAFA] p-3.5',
        compact ? 'space-y-2.5' : 'space-y-3',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-white">
            <Languages className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[12px] font-bold uppercase tracking-wider text-ink">
              Live Voice Translator ({sourceLang} → {targetLang})
            </p>
            <p className="text-[11px] text-muted">
              Speak or type in {sourceLang} — immediately converts &amp; speaks in {targetLang}
              {karigarName ? ` to ${karigarName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          <select
            aria-label="Your speaking language"
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            className="rounded-lg border border-line bg-white px-2 py-1 font-semibold text-ink focus:border-primary focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                You: {l}
              </option>
            ))}
          </select>
          <ArrowRight className="size-3.5 text-muted" aria-hidden="true" />
          <select
            aria-label="Karigar call language"
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-[#B45309] focus:border-primary focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                Call: {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mic + Input bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!inputText.trim() || busy) return
          const text = inputText
          setInputText('')
          void sendPhrase(text)
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleMic}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold transition-colors',
            listening
              ? 'bg-danger text-white animate-pulse'
              : 'bg-primary !text-white hover:bg-primary-dark',
          )}
        >
          {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
          {listening ? `Listening (${sourceLang})… Stop` : `Speak in ${sourceLang}`}
        </button>

        <input
          type="text"
          value={interimText || inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={`Type or speak in ${sourceLang} (e.g. నెక్లెస్ ఎప్పుడు రెడీ అవుతుంది?)…`}
          className="min-w-[200px] flex-1 rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none"
        />

        <button
          type="submit"
          disabled={busy || !inputText.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-[12px] font-semibold text-ink transition hover:bg-canvas disabled:opacity-45"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5 text-primary" />}
          Translate &amp; Speak
        </button>
      </form>

      <div className="flex items-center justify-between text-[11px] text-muted">
        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={playBrowserAudio}
            onChange={(e) => setPlayBrowserAudio(e.target.checked)}
            className="rounded border-line accent-primary"
          />
          Play translated voice preview in browser
        </label>
        {interimText && <span className="italic text-primary">Hearing: “{interimText}”</span>}
      </div>

      {error && (
        <p className="rounded-lg bg-danger-tint px-2.5 py-1.5 text-[12px] font-medium text-danger">
          {error}
        </p>
      )}

      {/* Live translated feed */}
      {items.length > 0 && (
        <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-line bg-white px-3 py-2 text-[12px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">
                  <strong className="text-ink">You ({item.sourceLanguage}):</strong> {item.sourceText}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                      item.spokenOnCall
                        ? 'bg-success-tint text-success'
                        : 'bg-amber-50 text-[#B45309]',
                    )}
                  >
                    {item.spokenOnCall ? 'Spoken on Call' : 'Voice Preview'}
                  </span>
                  {item.audioBase64 && (
                    <button
                      type="button"
                      onClick={() => playAudioBase64(item.audioBase64)}
                      aria-label="Replay translated voice"
                      className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-ink hover:bg-canvas"
                    >
                      <Volume2 className="size-3 text-primary" />
                      Play
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-1 font-semibold text-primary">
                → {item.targetLanguage}: {item.translatedText}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
