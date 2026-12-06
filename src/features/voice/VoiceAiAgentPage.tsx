import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Mic,
  PhoneCall,
  PhoneOff,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

import { appWrap, AppTopBar } from '../../app/AppTopBar'
import { karigarPaths, paths } from '../../app/paths'
import {
  resolveKarigarExtension,
  triggerKarigarAiCall,
  type KarigarRtpStatsResponse,
} from '../../components/KarigarVoiceCallPanel'
import { formatCallTimestamp, useCallHistoryStore } from '../../data/callHistory'
import type { Karigar } from '../../data/models'
import { balanceOf, channelShort } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, initials } from '../../lib/format'

export function VoiceAiAgentPage() {
  const navigate = useNavigate()
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const calls = useCallHistoryStore((s) => s.calls)
  const addCall = useCallHistoryStore((s) => s.addCall)
  const updateCall = useCallHistoryStore((s) => s.updateCall)

  const [selectedExt, setSelectedExt] = useState<'1002' | '1001'>('1002')
  const [callingId, setCallingId] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<{
    recordId: string
    karigarId: string
    name: string
    extension: string
    context: string
    error: string | null
  } | null>(null)
  const [rtpStats, setRtpStats] = useState<KarigarRtpStatsResponse | null>(null)

  // Poll Asterisk ARI + RTP stats (1.5s during active call, 5s idle for health badge)
  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch('/api/karigar-voice/rtp-stats')
        if (!res.ok) return
        const json = (await res.json()) as KarigarRtpStatsResponse
        if (cancelled) return
        setRtpStats(json)
        if (activeCall) {
          const inProgress = json.active_bridges > 0 || json.rtp.packets_received > 0
          updateCall(activeCall.recordId, {
            ...(inProgress ? { status: 'In Progress' } : {}),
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
    const interval = window.setInterval(() => void poll(), activeCall ? 1500 : 5000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeCall, updateCall])

  const rows = useMemo(() => {
    return karigars.map((k) => {
      const bal = balanceOf(ledger, k.id)
      const openJobs = orders.filter((o) => o.karigarId === k.id && o.status !== 'returned').length
      const latestCall = calls.find((c) => c.karigarId === k.id) || null
      const context = `Gold balance: ${grams(bal)} • ${openJobs} open job${openJobs === 1 ? '' : 's'}${
        k.language ? ` • ${k.language}` : ''
      }`
      return { karigar: k, bal, openJobs, latestCall, context }
    })
  }, [karigars, ledger, orders, calls])

  const handleStartCall = async (k: Karigar, context: string) => {
    if (callingId || activeCall) return
    const ext = resolveKarigarExtension(k.phone, selectedExt)
    const recordId = `call-${Date.now()}`
    setCallingId(k.id)
    addCall({
      id: recordId,
      karigarId: k.id,
      karigarName: k.name,
      extension: ext,
      startedAt: new Date().toISOString(),
      context,
      callerTranscript: '',
      aiReply: '',
      turns: 0,
      creditsUsed: 0,
      status: 'Ringing',
    })
    setActiveCall({
      recordId,
      karigarId: k.id,
      name: k.name,
      extension: ext,
      context,
      error: null,
    })
    try {
      const res = await triggerKarigarAiCall({
        extension: ext,
        contactName: k.name,
        context,
      })
      if (!res.initiated) {
        setActiveCall((prev) =>
          prev ? { ...prev, error: res.detail || `Failed to ring SIP ${ext}` } : prev,
        )
      }
    } catch (err) {
      setActiveCall((prev) =>
        prev ? { ...prev, error: err instanceof Error ? err.message : 'Unable to start AI call' } : prev,
      )
    } finally {
      setCallingId(null)
    }
  }

  const handleEndCall = () => {
    if (!activeCall) return
    updateCall(activeCall.recordId, {
      status: 'Completed',
      ...(rtpStats?.rtp.last_transcript ? { callerTranscript: rtpStats.rtp.last_transcript } : {}),
      ...(rtpStats?.rtp.last_ai_reply ? { aiReply: rtpStats.rtp.last_ai_reply } : {}),
      turns: rtpStats?.rtp.turns_completed ?? 0,
      creditsUsed: rtpStats?.rtp.lyzr_calls_made ?? 0,
    })
    setActiveCall(null)
  }

  return (
    <div className="min-h-full bg-canvas font-body text-[15px] text-ink">
      <AppTopBar />
      <main className={`${appWrap} flex flex-col gap-6 py-8`}>
        {/* Header Bar */}
        <div className="flex flex-col justify-between gap-4 rounded-[20px] border border-line bg-surface p-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Link
                to={paths.home}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[12px] font-medium text-muted no-underline hover:bg-canvas hover:text-ink"
              >
                <ArrowLeft className="size-3.5" /> Home
              </Link>
              <span className="rounded-full bg-primary-tint px-2.5 py-0.5 text-[11px] font-bold text-primary">
                Asterisk ARI + Lyzr AI
              </span>
            </div>
            <h1 className="mt-2 font-heading text-[24px] font-bold tracking-tight">
              KarigarKhata Voice AI Agent
            </h1>
            <p className="mt-0.5 text-[13px] text-muted">
              One-click AI voice calls to your Karigars with live gold ledger context, STT transcripts, and call logs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1.5 text-[12px] font-medium">
              <span
                className={`size-2 rounded-full ${
                  rtpStats?.ari_ws_connected ? 'bg-success' : 'bg-gold-bright'
                }`}
              />
              ARI: {rtpStats?.ari_ws_connected ? 'Connected' : 'Connecting...'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1.5 text-[12px] font-medium">
              <Sparkles className="size-3.5 text-primary" />
              Lyzr: {rtpStats?.rtp.lyzr_configured ? 'Ready' : 'Not Configured'}
            </span>
            <select
              aria-label="Default SIP softphone"
              value={selectedExt}
              onChange={(e) => setSelectedExt(e.target.value as '1002' | '1001')}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink"
            >
              <option value="1002">Softphone SIP 1002</option>
              <option value="1001">Local SIP 1001</option>
            </select>
            <Link
              to={paths.ownerProfile}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-tint px-3 py-1.5 text-[12px] font-semibold text-primary no-underline hover:bg-primary hover:text-on-dark"
            >
              <ShieldCheck className="size-3.5" /> Super Admin
            </Link>
          </div>
        </div>

        {/* Live Active Call Panel */}
        {activeCall && (
          <section className="rounded-[20px] border-2 border-primary bg-primary-tint/40 p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary text-on-dark">
                  <Radio className="size-5 animate-pulse" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-[17px] font-bold">
                      Active AI Call — {activeCall.name}
                    </h2>
                    <span className="rounded-full border border-primary/30 bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                      SIP {activeCall.extension}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted">
                    {activeCall.context} · Turns: {rtpStats?.rtp.turns_completed ?? 0} · Lyzr Credits:{' '}
                    {rtpStats?.rtp.lyzr_calls_made ?? 0}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleEndCall}
                className="inline-flex items-center gap-1.5 rounded-chip bg-ink px-4 py-2 text-[13px] font-semibold text-on-dark hover:opacity-90"
              >
                <PhoneOff className="size-4" /> End &amp; Save Call
              </button>
            </div>

            {activeCall.error && (
              <p className="mt-3 rounded-card bg-danger-tint px-3 py-2 text-[13px] font-medium text-danger">
                {activeCall.error}
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-[16px] border border-line bg-surface p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  <Mic className="size-3.5 text-primary" /> Karigar Transcript (STT)
                </p>
                <p className="mt-2 min-h-[2.5rem] text-[14px]">
                  {rtpStats?.rtp.last_transcript || (
                    <span className="italic text-muted">
                      Waiting for speech on SIP {activeCall.extension}...
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-[16px] border border-line bg-surface p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                  <Bot className="size-3.5" /> KarigarKhata AI Reply (TTS)
                </p>
                <p className="mt-2 min-h-[2.5rem] text-[14px]">
                  {rtpStats?.rtp.last_ai_reply || (
                    <span className="italic text-muted">
                      Greeting &amp; AI responses will stream here live...
                    </span>
                  )}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Karigar Voice Calling Directory Table */}
        <section className="overflow-hidden rounded-[20px] border border-line bg-surface">
          <div className="flex flex-col justify-between gap-2 border-b border-line px-6 py-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-heading text-[16px] font-bold">Karigar Voice Calling Directory</h2>
              <p className="text-[12px] text-muted">
                Click Call to ring SIP {selectedExt} with the Karigar&apos;s live gold balance and open jobs.
              </p>
            </div>
            <Link
              to={paths.addKarigar}
              className="text-[13px] font-semibold text-primary no-underline hover:underline"
            >
              + Add Karigar
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-line bg-canvas text-[11px] font-bold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-6 py-3">Karigar Name</th>
                  <th className="px-6 py-3">Channel / SIP</th>
                  <th className="px-6 py-3">Gold &amp; Khata Context</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Last AI Summary</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ karigar, latestCall, context }) => {
                  const isThisActive = activeCall?.karigarId === karigar.id
                  const statusLabel = isThisActive
                    ? rtpStats && (rtpStats.active_bridges > 0 || rtpStats.rtp.packets_received > 0)
                      ? 'In Progress'
                      : 'Ringing'
                    : latestCall
                      ? latestCall.status
                      : 'Ready'
                  const lastSummary = latestCall?.aiReply || latestCall?.callerTranscript || '—'
                  return (
                    <tr key={karigar.id} className="transition hover:bg-canvas/70">
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => navigate(karigarPaths.account(karigar.id))}
                          className="flex items-center gap-3 text-left font-semibold text-ink hover:text-primary"
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-[12px] font-bold text-primary">
                            {initials(karigar.name)}
                          </span>
                          <span>{karigar.name}</span>
                        </button>
                      </td>
                      <td className="px-6 py-4 text-[13px] text-muted">
                        {channelShort(karigar)} · SIP {resolveKarigarExtension(karigar.phone, selectedExt)}
                      </td>
                      <td className="px-6 py-4 text-[13px] text-muted">{context}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            statusLabel === 'Completed'
                              ? 'bg-success-tint text-success'
                              : statusLabel === 'In Progress' || statusLabel === 'Ringing'
                                ? 'bg-primary-tint text-primary'
                                : 'bg-canvas text-muted'
                          }`}
                        >
                          {statusLabel === 'Completed' && <CheckCircle2 className="size-3" />}
                          {statusLabel}
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-6 py-4 text-[13px] text-muted">
                        {lastSummary}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          disabled={Boolean(activeCall || callingId)}
                          onClick={() => void handleStartCall(karigar, context)}
                          className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3.5 py-1.5 text-[12px] font-semibold text-on-dark transition hover:bg-primary-dark disabled:opacity-50"
                        >
                          <PhoneCall className="size-3.5" />
                          {isThisActive ? 'Active' : 'Call'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Call Logs */}
        <section className="rounded-[20px] border border-line bg-surface p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-heading text-[16px] font-bold">Recent Call Logs &amp; Transcripts</h2>
              <p className="text-[12px] text-muted">When called &amp; what was spoken with each Karigar</p>
            </div>
            <span className="text-[12px] font-medium text-muted tabular-nums">{calls.length} calls</span>
          </div>

          <div className="space-y-3">
            {calls.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-2 rounded-[14px] border border-line bg-canvas/50 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(karigarPaths.account(c.karigarId))}
                      className="text-[14px] font-bold text-primary hover:underline"
                    >
                      {c.karigarName}
                    </button>
                    <span className="text-[12px] text-muted">
                      SIP {c.extension} · {formatCallTimestamp(c.startedAt)}
                    </span>
                  </div>
                  <p className="text-[13px]">
                    <span className="font-semibold text-muted">Karigar:</span>{' '}
                    {c.callerTranscript || '—'}
                  </p>
                  <p className="text-[13px]">
                    <span className="font-semibold text-primary">AI Reply:</span>{' '}
                    {c.aiReply || '—'}
                  </p>
                </div>
                <span className="shrink-0 self-start rounded-full bg-success-tint px-2.5 py-1 text-[11px] font-semibold text-success sm:self-center">
                  {c.status} · {c.turns} turns
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
