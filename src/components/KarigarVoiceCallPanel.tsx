import { useEffect, useState } from 'react'
import { Bot, CheckCircle2, Clock, Loader2, Mic, PhoneCall, PhoneOff, Radio, Sparkles } from 'lucide-react'

import { formatCallTimestamp, useCallHistoryStore, type KarigarCallRecord } from '../data/callHistory'
import type { Karigar } from '../data/models'
import { Card } from './Card'

export interface KarigarRtpStatsResponse {
  ari_ws_connected: boolean
  active_bridges: number
  rtp: {
    listening: boolean
    mode: string
    lyzr_configured: boolean
    turns_completed: number
    lyzr_calls_made: number
    last_transcript: string | null
    last_ai_reply: string | null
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
}): Promise<LocalCallResponse> {
  const res = await fetch('/api/karigar-voice/local-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      extension: params.extension,
      mode: 'ai_voice',
      contact_name: params.contactName,
      context: params.context,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.detail || `Call failed (${res.status})`)
  }
  return data as LocalCallResponse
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
          updateCall(callRecordId, {
            ...(active ? { status: 'In Progress' } : {}),
            ...(json.rtp.last_transcript ? { callerTranscript: json.rtp.last_transcript } : {}),
            ...(json.rtp.last_ai_reply ? { aiReply: json.rtp.last_ai_reply } : {}),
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

  const handleClose = () => {
    if (callRecordId) {
      updateCall(callRecordId, {
        status: 'Completed',
        ...(stats?.rtp.last_transcript ? { callerTranscript: stats.rtp.last_transcript } : {}),
        ...(stats?.rtp.last_ai_reply ? { aiReply: stats.rtp.last_ai_reply } : {}),
        turns: stats?.rtp.turns_completed ?? 0,
        creditsUsed: stats?.rtp.lyzr_calls_made ?? 0,
      })
    }
    onClose()
  }

  const inProgress = Boolean(stats && (stats.active_bridges > 0 || stats.rtp.packets_received > 0))

  return (
    <Card tone="selected" padding="md" gap={8}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-dark">
            <Radio className="size-4 animate-pulse" />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">
              AI Voice Call · {karigar.name}
            </p>
            <p className="text-[12px] text-muted">
              SIP {extension} · {inProgress ? 'In Progress' : 'Ringing...'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="inline-flex shrink-0 items-center gap-1 rounded-chip bg-ink px-2.5 py-1.5 text-[12px] font-semibold text-on-dark hover:opacity-90"
        >
          <PhoneOff className="size-3.5" />
          End &amp; Save
        </button>
      </div>

      <p className="text-[12px] text-muted">{contextSummary}</p>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-muted">
        <span className="inline-flex items-center gap-1">
          <span
            className={`size-2 rounded-full ${
              stats?.ari_ws_connected ? 'bg-success' : 'bg-gold-bright'
            }`}
          />
          ARI: {stats?.ari_ws_connected ? 'Connected' : 'Connecting...'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Sparkles className="size-3 text-primary" />
          Lyzr AI: {stats?.rtp.lyzr_configured ? 'Ready' : 'Not Configured'}
        </span>
        <span className="tabular-nums">Turns: {stats?.rtp.turns_completed ?? 0}</span>
        <span className="tabular-nums">Credits: {stats?.rtp.lyzr_calls_made ?? 0}</span>
      </div>

      {callError && (
        <p className="rounded-chip bg-danger-tint px-2.5 py-1.5 text-[12px] font-medium text-danger">
          {callError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2">
        <div className="rounded-card border border-line bg-surface p-2.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <Mic className="size-3 text-primary" /> Caller Transcript
          </p>
          <p className="mt-1 text-[13px]">
            {stats?.rtp.last_transcript || (
              <span className="italic text-muted">
                Waiting for {karigar.name} on SIP {extension}...
              </span>
            )}
          </p>
        </div>

        <div className="rounded-card border border-line bg-surface p-2.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <Bot className="size-3 text-primary" /> KarigarKhata AI Reply
          </p>
          <p className="mt-1 text-[13px]">
            {stats?.rtp.last_ai_reply || (
              <span className="italic text-muted">
                Greeting &amp; AI responses will appear here live...
              </span>
            )}
          </p>
        </div>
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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#18181B] px-3.5 py-1.5 text-[12px] font-semibold !text-white transition hover:bg-[#27272A] disabled:opacity-50"
    >
      {calling ? <Loader2 className="size-3.5 animate-spin text-white" /> : <PhoneCall className="size-3.5 text-white" />}
      <span>{active ? 'Active' : label}</span>
    </button>
  )
}

export function KarigarCallHistoryList({
  calls,
  showKarigarName = false,
  emptyLabel = 'No AI voice calls recorded yet.',
  onSelectKarigar,
}: {
  calls: KarigarCallRecord[]
  showKarigarName?: boolean
  emptyLabel?: string
  onSelectKarigar?: (karigarId: string) => void
}) {
  if (calls.length === 0) {
    return (
      <Card tone="neutral" padding="md">
        <p className="text-[13px] text-muted">{emptyLabel}</p>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-2.5">
      {calls.map((c) => (
        <Card key={c.id} padding="md" gap={8}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {showKarigarName && onSelectKarigar ? (
                <button
                  type="button"
                  onClick={() => onSelectKarigar(c.karigarId)}
                  className="text-[14px] font-semibold text-primary hover:underline"
                >
                  {c.karigarName}
                </button>
              ) : (
                <span className="text-[13px] font-semibold">SIP {c.extension}</span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">
                <Clock className="size-3" />
                {formatCallTimestamp(c.startedAt)}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                c.status === 'Completed'
                  ? 'bg-success-tint text-success'
                  : 'bg-primary-tint text-primary'
              }`}
            >
              {c.status === 'Completed' && <CheckCircle2 className="size-3" />}
              {c.status} · {c.turns} turn{c.turns === 1 ? '' : 's'}
            </span>
          </div>

          <p className="text-[12px] text-muted">{c.context}</p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-card border border-line bg-canvas p-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Karigar Said
              </p>
              <p className="mt-0.5 text-[13px]">
                {c.callerTranscript || <span className="italic text-muted">No speech captured</span>}
              </p>
            </div>
            <div className="rounded-card border border-line bg-primary-tint/50 p-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                KarigarKhata AI Replied
              </p>
              <p className="mt-0.5 text-[13px]">
                {c.aiReply || <span className="italic text-muted">Static greeting played</span>}
              </p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  )
}
