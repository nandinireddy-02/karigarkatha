import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bot,
  CheckCircle2,
  Mic,
  PhoneCall,
  PhoneOff,
  Radio,
  Search,
  Sparkles,
} from 'lucide-react'

import { karigarPaths, paths } from '../../app/paths'
import {
  formatCallStateLabel,
  KarigarCallHistoryList,
  persistCallLogToBackend,
  resolveKarigarExtension,
  triggerKarigarAiCall,
  type KarigarRtpStatsResponse,
} from '../../components/KarigarVoiceCallPanel'
import { LiveVoiceTranslator } from '../../components/LiveVoiceTranslator'
import { useCallHistoryStore } from '../../data/callHistory'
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
  const syncFromBackend = useCallHistoryStore((s) => s.syncFromBackend)

  useEffect(() => {
    void syncFromBackend(karigars)
  }, [karigars, syncFromBackend])

  const [extMode, setExtMode] = useState<'1002' | '1001' | 'custom'>('1002')
  const [customExt, setCustomExt] = useState('1002')
  const [query, setQuery] = useState('')
  const [callingId, setCallingId] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<{
    recordId: string
    karigarId: string
    name: string
    extension: string
    context: string
    language?: string
    error: string | null
  } | null>(null)
  const [rtpStats, setRtpStats] = useState<KarigarRtpStatsResponse | null>(null)

  const effectiveExt =
    extMode === 'custom' ? (/^\d{4}$/.test(customExt.trim()) ? customExt.trim() : '1002') : extMode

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
          const turnsList = json.rtp.call_turns || []
          updateCall(activeCall.recordId, {
            ...(json.rtp.call_id ? { callId: json.rtp.call_id } : {}),
            ...(inProgress ? { status: 'In Progress' } : {}),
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
    const interval = window.setInterval(() => void poll(), activeCall ? 1500 : 5000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeCall, updateCall])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return karigars
      .filter(
        (k) =>
          !q ||
          k.name.toLowerCase().includes(q) ||
          (k.language || '').toLowerCase().includes(q),
      )
      .map((k) => {
        const bal = balanceOf(ledger, k.id)
        const openJobs = orders.filter((o) => o.karigarId === k.id && o.status !== 'returned').length
        const latestCall = calls.find((c) => c.karigarId === k.id) || null
        const context = `Gold balance: ${grams(bal)} • ${openJobs} open job${
          openJobs === 1 ? '' : 's'
        }${k.language ? ` • ${k.language}` : ''}`
        return { karigar: k, bal, openJobs, latestCall, context }
      })
  }, [karigars, ledger, orders, calls, query])

  const handleStartCall = async (k: Karigar, context: string) => {
    if (callingId || activeCall) return
    const ext = resolveKarigarExtension(k.phone, effectiveExt)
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
      language: k.language || 'English',
      error: null,
    })
    try {
      const res = await triggerKarigarAiCall({
        extension: ext,
        contactName: k.name,
        context,
        language: k.language || 'English',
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

  const handleEndCall = async () => {
    if (!activeCall) return
    const turnsList = rtpStats?.rtp.call_turns || []
    const resolvedCallId = rtpStats?.rtp.call_id || activeCall.recordId
    const confirmedDeadline = rtpStats?.rtp.confirmed_deadline || ''
    const activeLang = rtpStats?.rtp.active_language || activeCall.language || 'English'
    updateCall(activeCall.recordId, {
      callId: resolvedCallId,
      status: 'Completed',
      ...(rtpStats?.rtp.last_transcript ? { callerTranscript: rtpStats.rtp.last_transcript } : {}),
      ...(rtpStats?.rtp.last_ai_reply ? { aiReply: rtpStats.rtp.last_ai_reply } : {}),
      ...(turnsList.length > 0 ? { conversationTurns: turnsList } : {}),
      ...(confirmedDeadline ? { confirmedDeadline } : {}),
      language: activeLang,
      turns: rtpStats?.rtp.turns_completed ?? 0,
      creditsUsed: rtpStats?.rtp.lyzr_calls_made ?? 0,
    })
    if (turnsList.length > 0) {
      await persistCallLogToBackend({
        call_id: resolvedCallId,
        contact_name: activeCall.name,
        extension: activeCall.extension,
        context: activeCall.context,
        started_at: turnsList[0]?.timestamp || new Date().toISOString(),
        turns: turnsList,
        turns_completed: rtpStats?.rtp.turns_completed ?? 0,
        lyzr_calls_made: rtpStats?.rtp.lyzr_calls_made ?? 0,
        confirmed_deadline: confirmedDeadline,
        language: activeLang,
      })
    }
    setActiveCall(null)
    void syncFromBackend(karigars)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Live Engine Telemetry & Target Bar */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E4E4E7] bg-white p-5 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#18181B]">
            <span
              className={`size-2 rounded-full ${
                rtpStats?.ari_ws_connected ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
              }`}
            />
            Asterisk ARI: {rtpStats?.ari_ws_connected ? 'Connected' : 'Connecting...'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#18181B]">
            <Sparkles className="size-3.5 text-[#18181B]" />
            Lyzr AI (gpt-4o-mini): {rtpStats?.rtp.lyzr_configured ? 'Ready' : 'Not Configured'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-medium text-[#71717A]">
            Codec: G.711 ulaw 8kHz
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-[#71717A]">Target SIP:</span>
          <select
            aria-label="Target SIP extension"
            value={extMode}
            onChange={(e) => setExtMode(e.target.value as '1002' | '1001' | 'custom')}
            className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[13px] font-semibold text-[#18181B] focus:border-primary focus:outline-none"
          >
            <option value="1002">1002 (Softphone)</option>
            <option value="1001">1001 (Local)</option>
            <option value="custom">Custom SIP...</option>
          </select>
          {extMode === 'custom' && (
            <input
              type="text"
              value={customExt}
              onChange={(e) => setCustomExt(e.target.value)}
              placeholder="1002"
              maxLength={4}
              className="w-20 rounded-xl border border-[#E6DFD1] bg-white px-2.5 py-1.5 text-[13px] font-semibold tabular-nums text-ink focus:border-[#1B4332] focus:outline-none"
            />
          )}
        </div>
      </section>

      {/* Live Active Call Studio Panel */}
      {activeCall && (
        <section className="rounded-2xl border-2 border-[#1B4332] bg-white p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-[#E6DFD1] pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-[#1B4332] text-[#E5B84B]">
                <Radio className="size-5 animate-pulse" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-[18px] font-bold">
                    Active AI Call — {activeCall.name}
                  </h2>
                  <span className="rounded-full bg-[#1B4332]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#1B4332] tabular-nums">
                    SIP {activeCall.extension}
                  </span>
                  <span className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#18181B]">
                    {rtpStats?.rtp.active_language || activeCall.language || 'English'}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      formatCallStateLabel(rtpStats?.rtp.call_state).tone
                    }`}
                  >
                    {formatCallStateLabel(rtpStats?.rtp.call_state).label}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-[#71717A] tabular-nums">
                  {activeCall.context} · Turns Completed: {rtpStats?.rtp.turns_completed ?? 0} · Lyzr
                  Credits Used: {rtpStats?.rtp.lyzr_calls_made ?? 0}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleEndCall()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold !text-white hover:bg-primary-dark"
            >
              <PhoneOff className="size-4 text-white" /> End &amp; Save Call
            </button>
          </div>

          {activeCall.error && (
            <p className="mt-3 rounded-xl bg-danger-tint px-3.5 py-2 text-[13px] font-medium text-danger">
              {activeCall.error}
            </p>
          )}

          {(rtpStats?.rtp.call_turns?.length ?? 0) > 0 ? (
            <div className="mt-4 max-h-60 space-y-2 overflow-y-auto rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
              {rtpStats!.rtp.call_turns!.map((t, i) => (
                <div
                  key={`${t.timestamp}-${i}`}
                  className={`rounded-lg border px-3 py-2 text-[13px] ${
                    t.role === 'caller'
                      ? 'border-[#E4E4E7] bg-white text-[#18181B]'
                      : 'border-primary/15 bg-primary-tint/50 text-ink'
                  }`}
                >
                  <span className="font-semibold">
                    {t.role === 'caller' ? 'You / Karigar: ' : 'KarigarKhata AI: '}
                  </span>
                  {t.text}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
                  <Mic className="size-3.5 text-[#18181B]" /> Karigar Transcript (Whisper STT)
                </p>
                <p className="mt-2 min-h-[3rem] text-[14px] text-[#18181B]">
                  {rtpStats?.rtp.last_transcript || (
                    <span className="italic text-[#71717A]">
                      Waiting for speech on SIP {activeCall.extension}...
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E4E7] bg-[#F4F4F5] p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#18181B]">
                  <Bot className="size-3.5" /> KarigarKhata AI Reply (Lyzr + TTS)
                </p>
                <p className="mt-2 min-h-[3rem] text-[14px] text-[#18181B]">
                  {rtpStats?.rtp.last_ai_reply || (
                    <span className="italic text-[#71717A]">
                      Greeting &amp; AI responses will stream here live...
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}
          <div className="mt-4">
            <LiveVoiceTranslator
              karigarName={activeCall.name}
              targetLanguage={rtpStats?.rtp.active_language || activeCall.language || 'English'}
            />
          </div>
        </section>
      )}

      {/* Standalone Live Telugu -> Karigar Language Translator when no call is active */}
      {!activeCall && (
        <LiveVoiceTranslator
          targetLanguage="Bengali"
        />
      )}

      {/* Karigar Voice Calling Directory Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E6DFD1] bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E6DFD1] px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-heading text-[16px] font-bold">Karigar Voice Calling Directory</h2>
            <p className="text-[12px] text-muted">
              Click AI Call to ring SIP {effectiveExt} with that karigar&apos;s live gold balance and job context.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter karigars..."
                className="w-48 rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] py-1.5 pr-3 pl-9 text-[13px] text-ink focus:border-[#1B4332] focus:outline-none"
              />
            </div>
            <Link
              to={paths.addKarigar}
              className="text-[13px] font-semibold text-[#1B4332] no-underline hover:underline"
            >
              + Add Karigar
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-[#E6DFD1] bg-[#FAF7F2] text-[11px] font-bold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-6 py-3">Karigar Name</th>
                <th className="px-6 py-3">Channel / SIP</th>
                <th className="px-6 py-3">Live Gold &amp; Khata Context</th>
                <th className="px-6 py-3">Call Status</th>
                <th className="px-6 py-3">Last AI Summary</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DFD1]">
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
                  <tr key={karigar.id} className="transition hover:bg-[#FAF7F2]/70">
                    <td className="px-5 py-4 align-middle">
                      <Link
                        to={karigarPaths.account(karigar.id)}
                        className="flex items-center gap-3 font-semibold text-[#18181B] no-underline hover:text-[#18181B]"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-on-dark">
                          {initials(karigar.name)}
                        </span>
                        <span>{karigar.name}</span>
                      </Link>
                    </td>
                    <td className="px-5 py-4 align-middle text-[13px] text-[#71717A] tabular-nums">
                      {channelShort(karigar)} · SIP {resolveKarigarExtension(karigar.phone, effectiveExt)}
                    </td>
                    <td className="px-5 py-4 align-middle text-[13px] text-[#71717A] tabular-nums">{context}</td>
                    <td className="px-5 py-4 align-middle">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          statusLabel === 'Completed'
                            ? 'bg-success-tint text-success'
                            : statusLabel === 'In Progress' || statusLabel === 'Ringing'
                              ? 'bg-[#F4F4F5] text-[#18181B]'
                              : 'bg-[#F4F4F5] text-[#71717A]'
                        }`}
                      >
                        {statusLabel === 'Completed' && <CheckCircle2 className="size-3" />}
                        {statusLabel}
                      </span>
                    </td>
                    <td className="max-w-xs truncate px-5 py-4 align-middle text-[13px] text-[#71717A]">
                      {lastSummary}
                    </td>
                    <td className="px-5 py-4 align-middle text-right">
                      <button
                        type="button"
                        disabled={Boolean(activeCall || callingId)}
                        onClick={() => void handleStartCall(karigar, context)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-[12px] font-semibold !text-white transition hover:bg-primary-dark disabled:opacity-50"
                      >
                        <PhoneCall className="size-3.5 text-white" />
                        <span>{isThisActive ? 'Active' : 'AI Call'}</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Call Logs & Transcripts */}
      <section className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-heading text-[16px] font-bold text-[#18181B]">
              Recent Call Logs &amp; Transcripts
            </h2>
            <p className="text-[12px] text-[#71717A]">
              Full turn-by-turn spoken transcripts &amp; AI replies
            </p>
          </div>
          <span className="text-[12px] font-semibold text-[#71717A] tabular-nums">
            {calls.length} calls
          </span>
        </div>

        <KarigarCallHistoryList
          calls={calls}
          showKarigarName
          onSelectKarigar={(id) => navigate(karigarPaths.account(id))}
        />
      </section>
    </div>
  )
}
