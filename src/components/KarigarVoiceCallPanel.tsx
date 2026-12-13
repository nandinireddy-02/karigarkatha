import { useEffect, useState } from 'react'
import { Bot, CheckCircle2, ChevronDown, ChevronUp, Clock, Loader2, Mic, PhoneCall, PhoneOff, Radio, Sparkles, Volume2 } from 'lucide-react'

import {
  formatCallTimestamp,
  useCallHistoryStore,
  type ConversationTurn,
  type KarigarCallRecord,
} from '../data/callHistory'
import type { Karigar } from '../data/models'
import { fetchSignedMediaUrl } from '../services/opsAgentApi'
import { Card } from './Card'

export type LiveCallState = 'idle' | 'greeting' | 'listening' | 'analyzing' | 'speaking'

export interface KarigarRtpStatsResponse {
  ari_ws_connected: boolean
  active_bridges: number
  rtp: {
    listening: boolean
    mode: string
    call_id?: string
    contact_name?: string | null
    call_state?: LiveCallState
    call_turns?: ConversationTurn[]
    lyzr_configured: boolean
    turns_completed: number
    lyzr_calls_made: number
    last_lyzr_error?: string | null
    last_transcript: string | null
    last_ai_reply: string | null
    confirmed_deadline?: string | null
    active_language?: string | null
    packets_received: number
    packets_sent: number
  }
}

export interface LocalCallResponse {
  initiated: boolean
  extension: string
  mode: string
  channel_id: string | null
  status_code: number
  detail: string
}

export function formatCallStateLabel(state?: LiveCallState): { label: string; tone: string } {
  switch (state) {
    case 'greeting':
      return { label: 'Speaking Welcome Greeting...', tone: 'bg-[#FEF7E6] text-[#7A4A06]' }
    case 'listening':
      return { label: 'Listening to Karigar...', tone: 'bg-success-tint text-success' }
    case 'analyzing':
      return { label: 'Ananya AI Analyzing...', tone: 'bg-[#F4F4F5] text-[#18181B]' }
    case 'speaking':
      return { label: 'Ananya Speaking...', tone: 'bg-primary text-on-dark' }
    default:
      return { label: 'Ringing...', tone: 'bg-[#F4F4F5] text-[#71717A]' }
  }
}

export function resolveKarigarExtension(phone: string | null | undefined, fallback = '1002'): string {
  const trimmed = (phone || '').trim()
  if (trimmed === '1001' || trimmed === '1002') {
    return trimmed
  }
  return fallback
}

export async function triggerKarigarAiCall(params: {
  extension: string
  contactName: string
  context: string
  language?: string | null
  orderId?: string
  item?: string
  goldWeightGrams?: number
  dueDate?: string
  weddingDate?: string
  currentStage?: string
}): Promise<LocalCallResponse> {
  const res = await fetch('/api/karigar-voice/local-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      extension: params.extension,
      mode: 'ai_voice',
      contact_name: params.contactName,
      context: params.context,
      language: params.language || 'English',
      ...(params.orderId ? { order_id: params.orderId } : {}),
      ...(params.item ? { item: params.item } : {}),
      ...(params.goldWeightGrams !== undefined ? { gold_weight_grams: params.goldWeightGrams } : {}),
      ...(params.dueDate ? { due_date: params.dueDate } : {}),
      ...(params.weddingDate ? { wedding_date: params.weddingDate } : {}),
      ...(params.currentStage ? { current_stage: params.currentStage } : {}),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.detail || `Call failed (${res.status})`)
  }
  return data as LocalCallResponse
}

export async function persistCallLogToBackend(payload: {
  call_id: string
  contact_name: string
  extension: string
  context: string
  started_at: string
  turns: ConversationTurn[]
  turns_completed: number
  lyzr_calls_made: number
  confirmed_deadline?: string
  language?: string
}) {
  try {
    await fetch('/api/karigar-voice/call-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, ended_at: new Date().toISOString(), status: 'Completed' }),
    })
  } catch {
    // ignore transient save error
  }
}

type KarigarVoiceCallPanelProps = {
  karigar: Karigar
  extension: string
  contextSummary: string
  callError: string | null
  callRecordId?: string | null
  onClose: () => void
}

/** Live KarigarKhata Voice AI Call panel polling Asterisk ARI + RTP + Lyzr stats every 1.5s. */
export function KarigarVoiceCallPanel({
  karigar,
  extension,
  contextSummary,
  callError,
  callRecordId,
  onClose,
}: KarigarVoiceCallPanelProps) {
  const [stats, setStats] = useState<KarigarRtpStatsResponse | null>(null)
  const updateCall = useCallHistoryStore((s) => s.updateCall)

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch('/api/karigar-voice/rtp-stats')
        if (!res.ok) return
        const json = (await res.json()) as KarigarRtpStatsResponse
        if (cancelled) return
        setStats(json)
        if (callRecordId) {
          const active = json.active_bridges > 0 || json.rtp.packets_received > 0
          const turnsList = json.rtp.call_turns || []
          updateCall(callRecordId, {
            ...(json.rtp.call_id ? { callId: json.rtp.call_id } : {}),
            ...(active ? { status: 'In Progress' } : {}),
            ...(json.rtp.last_transcript ? { callerTranscript: json.rtp.last_transcript } : {}),
            ...(json.rtp.last_ai_reply ? { aiReply: json.rtp.last_ai_reply } : {}),
            ...(turnsList.length > 0 ? { conversationTurns: turnsList } : {}),
            turns: json.rtp.turns_completed,
            creditsUsed: json.rtp.lyzr_calls_made,
          })
        }
      } catch {
        // ignore transient polling errors
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [karigar.id, callRecordId, updateCall])

  const handleClose = async () => {
    const turnsList = stats?.rtp.call_turns || []
    const resolvedCallId = stats?.rtp.call_id || callRecordId || `call-${Date.now()}`
    if (callRecordId) {
      updateCall(callRecordId, {
        callId: resolvedCallId,
        status: 'Completed',
        ...(stats?.rtp.last_transcript ? { callerTranscript: stats.rtp.last_transcript } : {}),
        ...(stats?.rtp.last_ai_reply ? { aiReply: stats.rtp.last_ai_reply } : {}),
        ...(turnsList.length > 0 ? { conversationTurns: turnsList } : {}),
        ...(stats?.rtp.confirmed_deadline ? { confirmedDeadline: stats.rtp.confirmed_deadline } : {}),
        language: stats?.rtp.active_language || karigar.language || 'English',
        turns: stats?.rtp.turns_completed ?? 0,
        creditsUsed: stats?.rtp.lyzr_calls_made ?? 0,
      })
    }
    if (turnsList.length > 0) {
      await persistCallLogToBackend({
        call_id: resolvedCallId,
        contact_name: karigar.name,
        extension,
        context: contextSummary,
        started_at: turnsList[0]?.timestamp || new Date().toISOString(),
        turns: turnsList,
        turns_completed: stats?.rtp.turns_completed ?? 0,
        lyzr_calls_made: stats?.rtp.lyzr_calls_made ?? 0,
        confirmed_deadline: stats?.rtp.confirmed_deadline || '',
        language: stats?.rtp.active_language || karigar.language || 'English',
      })
    }
    onClose()
  }

  const stateBadge = formatCallStateLabel(stats?.rtp.call_state)
  const liveTurns = stats?.rtp.call_turns || []

  return (
    <Card tone="selected" padding="md" gap={8}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-dark">
            <Radio className="size-4 animate-pulse" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[14px] font-semibold text-[#18181B]">
                AI Voice Call · {karigar.name}
              </p>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${stateBadge.tone}`}>
                {stateBadge.label}
              </span>
            </div>
            <p className="text-[12px] text-[#71717A] tabular-nums">
              SIP {extension} · Turns: {stats?.rtp.turns_completed ?? 0} · Credits:{' '}
              {stats?.rtp.lyzr_calls_made ?? 0}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleClose()}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-[12px] font-semibold !text-white hover:bg-primary-dark"
        >
          <PhoneOff className="size-3.5 text-white" />
          End &amp; Save
        </button>
      </div>

      <p className="text-[12px] text-[#71717A]">{contextSummary}</p>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#71717A]">
        <span className="inline-flex items-center gap-1">
          <span
            className={`size-2 rounded-full ${
              stats?.ari_ws_connected ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
            }`}
          />
          ARI: {stats?.ari_ws_connected ? 'Connected' : 'Connecting...'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Sparkles className="size-3 text-[#18181B]" />
          Lyzr AI: {stats?.rtp.lyzr_configured ? 'Ready' : 'Not Configured'}
        </span>
        {stats?.rtp.last_lyzr_error && (
          <span className="text-danger">({stats.rtp.last_lyzr_error})</span>
        )}
      </div>

      {callError && (
        <p className="rounded-xl bg-danger-tint px-2.5 py-1.5 text-[12px] font-medium text-danger">
          {callError}
        </p>
      )}

      {/* Turn-by-turn Live Conversation Transcript */}
      <div className="rounded-xl border border-[#E4E4E7] bg-white p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
          Live Conversation Transcript
        </p>
        {liveTurns.length === 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-2.5">
              <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                <Mic className="size-3 text-[#18181B]" /> You / Karigar
              </p>
              <p className="mt-1 text-[13px] italic text-[#71717A]">
                Waiting for speech on SIP {extension}...
              </p>
            </div>
            <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-2.5">
              <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#18181B]">
                <Bot className="size-3 text-[#18181B]" /> KarigarKhata AI
              </p>
              <p className="mt-1 text-[13px] italic text-[#71717A]">
                Welcome greeting &amp; replies will appear here live...
              </p>
            </div>
          </div>
        ) : (
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {liveTurns.map((t, idx) => (
              <div
                key={`${t.timestamp}-${idx}`}
                className={`rounded-lg border px-3 py-2 text-[13px] ${
                  t.role === 'caller'
                    ? 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B]'
                    : 'border-primary/15 bg-primary-tint/50 text-ink'
                }`}
              >
                <span className="font-semibold">
                  {t.role === 'caller' ? 'You / Karigar: ' : 'KarigarKhata AI: '}
                </span>
                <span>{t.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

type CallButtonProps = {
  calling?: boolean
  active?: boolean
  label?: string
  onClick: () => void
}

export function KarigarAiCallButton({ calling, active, label = 'AI Call', onClick }: CallButtonProps) {
  return (
    <button
      type="button"
      disabled={calling}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-[12px] font-semibold !text-white transition hover:bg-primary-dark disabled:opacity-50"
    >
      {calling ? <Loader2 className="size-3.5 animate-spin text-white" /> : <PhoneCall className="size-3.5 text-white" />}
      <span>{active ? 'Active' : label}</span>
    </button>
  )
}

export function KarigarCallHistoryList({
  calls,
  showKarigarName = false,
  compactByDefault = false,
  emptyLabel = 'No AI voice calls recorded yet.',
  onSelectKarigar,
}: {
  calls: KarigarCallRecord[]
  showKarigarName?: boolean
  compactByDefault?: boolean
  emptyLabel?: string
  onSelectKarigar?: (karigarId: string) => void
}) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

  if (calls.length === 0) {
    return (
      <Card tone="neutral" padding="md">
        <p className="text-[13px] text-[#71717A]">{emptyLabel}</p>
      </Card>
    )
  }

  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))

  return (
    <div className="flex flex-col gap-3">
      {calls.map((c) => {
        const turnsList = c.conversationTurns || []
        const isExpanded = !compactByDefault || Boolean(expandedIds[c.id])
        const summaryLine =
          c.aiReply || c.callerTranscript || turnsList[turnsList.length - 1]?.text || ''
        return (
          <Card key={c.id} padding="md" gap={8}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {showKarigarName && onSelectKarigar && c.karigarId ? (
                  <button
                    type="button"
                    onClick={() => onSelectKarigar(c.karigarId)}
                    className="text-[14px] font-semibold text-[#18181B] hover:underline"
                  >
                    {c.karigarName}
                  </button>
                ) : (
                  <span className="text-[14px] font-semibold text-[#18181B]">
                    {showKarigarName ? c.karigarName : `SIP ${c.extension}`}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2 py-0.5 text-[11px] font-medium text-[#71717A]">
                  <Clock className="size-3" />
                  {formatCallTimestamp(c.startedAt)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {c.language && (
                  <span className="inline-flex items-center rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#18181B]">
                    {c.language}
                  </span>
                )}
                {c.confirmedDeadline && (
                  <span className="inline-flex items-center rounded-full bg-[#FEF7E6] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A4A06]">
                    Deadline: {c.confirmedDeadline}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    c.status === 'Completed'
                      ? 'bg-success-tint text-success'
                      : 'bg-[#F4F4F5] text-[#18181B]'
                  }`}
                >
                  {c.status === 'Completed' && <CheckCircle2 className="size-3" />}
                  {c.status} · {c.turns} turn{c.turns === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {c.context && <p className="text-[12px] text-[#71717A]">{c.context}</p>}

            {c.audioUrl && <SignedAudioPlayer callId={c.id} fallbackUrl={c.audioUrl} />}

            {compactByDefault && turnsList.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2">
                <p className="min-w-0 flex-1 truncate text-[12px] text-[#52525B]">
                  <span className="font-semibold text-[#18181B]">Summary: </span>
                  {summaryLine || 'Welcome greeting played'}
                </p>
                <button
                  type="button"
                  onClick={() => toggleExpand(c.id)}
                  className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[#1B4332] hover:underline"
                >
                  {isExpanded ? (
                    <>
                      <span>Hide Transcript</span>
                      <ChevronUp className="size-3.5" />
                    </>
                  ) : (
                    <>
                      <span>View Transcript ({turnsList.length})</span>
                      <ChevronDown className="size-3.5" />
                    </>
                  )}
                </button>
              </div>
            )}

            {isExpanded &&
              (turnsList.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                {turnsList.map((t, i) => (
                  <div
                    key={`${t.timestamp}-${i}`}
                    className={`rounded-lg border px-3 py-2 text-[13px] ${
                      t.role === 'caller'
                        ? 'border-[#E4E4E7] bg-white text-[#18181B]'
                        : 'border-primary/10 bg-primary-tint/50 text-ink'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#71717A]">
                      <span className="text-[#18181B]">
                        {t.role === 'caller' ? 'Karigar / You' : 'Ananya AI'}
                      </span>
                      {t.timestamp && <span>{formatCallTimestamp(t.timestamp)}</span>}
                    </div>
                    <p className="text-[#18181B]">{t.text}</p>
                  </div>
                ))}
              </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#71717A]">
                      You / Karigar Said
                    </p>
                    <p className="mt-0.5 text-[13px] text-[#18181B]">
                      {c.callerTranscript || <span className="italic text-[#71717A]">No speech captured</span>}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E7] bg-[#F4F4F5] p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#18181B]">
                      KarigarKhata AI Replied
                    </p>
                    <p className="mt-0.5 text-[13px] text-[#18181B]">
                      {c.aiReply || <span className="italic text-[#71717A]">Welcome greeting played</span>}
                    </p>
                  </div>
                </div>
              ))}
          </Card>
        )
      })}
    </div>
  )
}

function SignedAudioPlayer({ callId, fallbackUrl }: { callId: string; fallbackUrl: string }) {
  const [signedSrc, setSignedSrc] = useState<string | null>(null)

  const handleLoadSigned = async () => {
    if (signedSrc) return
    try {
      const res = await fetchSignedMediaUrl('recording', `${callId}.wav`)
      setSignedSrc(res.url)
    } catch {
      setSignedSrc(fallbackUrl)
    }
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-[#18181B]">
        <Volume2 className="size-4 shrink-0 text-[#18181B]" />
        <span>Voice Call Recording</span>
      </div>
      {signedSrc ? (
        <audio controls autoPlay preload="none" src={signedSrc} className="h-8 w-full sm:max-w-sm" />
      ) : (
        <button
          type="button"
          onClick={() => void handleLoadSigned()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11.5px] font-semibold text-on-dark hover:bg-primary-dark"
        >
          <Volume2 className="size-3.5" />
          Decrypt &amp; Play Audio
        </button>
      )}
    </div>
  )
}
