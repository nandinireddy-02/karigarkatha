import { format } from 'date-fns'
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  PhoneCall,
  Radio,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { karigarPaths, paths } from '../app/paths'
import { KarigarAvatar } from '../components/KarigarCard'
import {
  KarigarAiCallButton,
  KarigarVoiceCallPanel,
  resolveKarigarExtension,
  triggerKarigarAiCall,
  type KarigarRtpStatsResponse,
} from '../components/KarigarVoiceCallPanel'
import { formatCallTimestamp, useCallHistoryStore } from '../data/callHistory'
import type { Karigar } from '../data/models'
import { channelShort, karigarSummary } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams, greeting } from '../lib/format'
import { useHomeStats } from './sections'

/** Executive Home Overview — 4 KPI cards, Voice AI Hero Banner, and 2-column Karigar + Feed grid. */
export function HomePage() {
  const owner = useAppStore((s) => s.shop.owner)
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const calls = useCallHistoryStore((s) => s.calls)
  const addCall = useCallHistoryStore((s) => s.addCall)

  const [hello] = useState(() => greeting(new Date()))
  const stats = useHomeStats()
  const first = owner?.name.split(' ')[0]

  const [rtpStats, setRtpStats] = useState<KarigarRtpStatsResponse | null>(null)
  const [callingId, setCallingId] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<{
    recordId: string
    karigar: Karigar
    extension: string
    contextSummary: string
    error: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch('/api/karigar-voice/rtp-stats')
        if (!res.ok) return
        const json = (await res.json()) as KarigarRtpStatsResponse
        if (!cancelled) setRtpStats(json)
      } catch {
        // ignore transient errors
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const karigarRows = useMemo(
    () => karigars.map((k) => ({ k, ...karigarSummary(orders, ledger, k.id) })),
    [karigars, orders, ledger],
  )

  const openOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'returned').length,
    [orders],
  )
  const completedCallsCount = useMemo(
    () => calls.filter((c) => c.status === 'Completed').length,
    [calls],
  )

  const handleQuickCall = async (k: Karigar, balance: number, openJobs: number) => {
    if (callingId || activeCall) return
    const extension = resolveKarigarExtension(k.phone, '1002')
    const contextSummary = `Gold balance: ${grams(balance)} • ${openJobs} open job${
      openJobs === 1 ? '' : 's'
    }${k.language ? ` • ${k.language}` : ''}`
    const recordId = `call-${Date.now()}`
    setCallingId(k.id)
    addCall({
      id: recordId,
      karigarId: k.id,
      karigarName: k.name,
      extension,
      startedAt: new Date().toISOString(),
      context: contextSummary,
      callerTranscript: '',
      aiReply: '',
      turns: 0,
      creditsUsed: 0,
      status: 'Ringing',
    })
    setActiveCall({ recordId, karigar: k, extension, contextSummary, error: null })
    try {
      const res = await triggerKarigarAiCall({
        extension,
        contactName: k.name,
        context: contextSummary,
        language: k.language || 'English',
      })
      if (!res.initiated) {
        setActiveCall((prev) =>
          prev ? { ...prev, error: res.detail || `Failed to ring SIP ${extension}` } : prev,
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

  return (
    <div className="flex flex-col gap-6">
      {/* Greeting Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-[13px] font-medium text-[#71717A]">{format(today(), 'EEEE, d MMMM')}</p>
          <h2 className="font-heading text-[26px] font-bold tracking-tight text-[#18181B] sm:text-[30px]">
            {hello}
            {first ? `, ${first}` : ''}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={paths.handover}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-white px-4 py-2 text-[13px] font-semibold text-[#18181B] no-underline transition hover:bg-[#F4F4F5]"
          >
            Gold Handover <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <section aria-label="Workshop KPIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#71717A]">
              Total Gold With Karigars
            </p>
            <Coins className="size-4 text-[#B45309]" />
          </div>
          <p className="mt-2 font-heading text-[28px] font-bold tabular-nums text-[#B45309]">
            {grams(stats.totalGrams)}
          </p>
          <p className="mt-1 text-[12px] text-[#71717A]">
            Across {karigars.length} karigar{karigars.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#71717A]">
              Active Orders &amp; Jobs
            </p>
            <ReceiptText className="size-4 text-[#18181B]" />
          </div>
          <p className="mt-2 font-heading text-[28px] font-bold tabular-nums text-[#18181B]">
            {openOrdersCount}
          </p>
          <p className="mt-1 text-[12px] text-[#71717A]">
            {stats.dueThisWeek} due this week ·{' '}
            <span className={stats.alerts > 0 ? 'font-semibold text-danger' : ''}>
              {stats.alerts} alert{stats.alerts === 1 ? '' : 's'}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#71717A]">
              AI Voice Calls Completed
            </p>
            <CheckCircle2 className="size-4 text-success" />
          </div>
          <p className="mt-2 font-heading text-[28px] font-bold tabular-nums text-[#18181B]">
            {completedCallsCount}
          </p>
          <p className="mt-1 text-[12px] text-[#71717A]">{calls.length} total call logs recorded</p>
        </div>

        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#71717A]">
              Voice Engine &amp; Lyzr
            </p>
            <Radio className="size-4 text-[#18181B]" />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold',
                rtpStats?.ari_ws_connected
                  ? 'bg-success-tint text-success'
                  : 'bg-gold-tint text-gold-text',
              )}
            >
              <span
                className={cn(
                  'size-2 rounded-full',
                  rtpStats?.ari_ws_connected ? 'bg-[#22C55E]' : 'bg-[#F59E0B]',
                )}
              />
              {rtpStats?.ari_ws_connected ? 'ARI Connected' : 'ARI Offline'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F5] px-2.5 py-1 text-[12px] font-semibold text-[#18181B]">
              <Sparkles className="size-3" />
              {rtpStats?.rtp.lyzr_configured ? 'Lyzr Ready' : 'Lyzr Missing'}
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-[#71717A] tabular-nums">
            Session calls used: {rtpStats?.rtp.lyzr_calls_made ?? 0}
          </p>
        </div>
      </section>

      {/* Prominent Voice AI Hero Banner */}
      <section
        aria-label="KarigarKhata Voice AI Agent"
        className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E4E4E7] bg-[#18181B] p-6 text-white shadow-sm sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#18181B] text-white">
            <PhoneCall className="size-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-heading text-[18px] font-bold text-white">KarigarKhata Voice AI Agent</h3>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Live SIP 1002
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[#A1A1AA]">
              Place AI voice calls to karigars with real-time gold ledger context, Whisper STT transcripts, and Lyzr AI replies.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to={paths.ownerProfile}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-[13px] font-semibold !text-white no-underline transition hover:bg-white/20"
          >
            <ShieldCheck className="size-4 text-white" /> Super Admin &amp; Call Logs
          </Link>
          <Link
            to={paths.voiceAi}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] px-4 py-2.5 text-[13px] font-semibold !text-white no-underline transition hover:bg-[#27272A]"
          >
            Open Voice AI Console <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Inline Live Call Studio when triggered from Home table */}
      {activeCall && (
        <KarigarVoiceCallPanel
          karigar={activeCall.karigar}
          extension={activeCall.extension}
          contextSummary={activeCall.contextSummary}
          callError={activeCall.error}
          callRecordId={activeCall.recordId}
          onClose={() => setActiveCall(null)}
        />
      )}

      {/* 2-Column Main Grid: Left (65%) Karigar Table | Right (35%) Transcripts & Feed */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        {/* Left: Karigar Gold & Quick AI Call Table */}
        <section className="overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-[#18181B]" />
              <h3 className="font-heading text-[16px] font-bold text-[#18181B]">
                Karigar Gold &amp; Quick AI Call
              </h3>
            </div>
            <Link
              to={paths.people}
              className="text-[13px] font-semibold text-[#18181B] no-underline hover:underline"
            >
              View Directory →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="px-5 py-3.5">Karigar</th>
                  <th className="px-5 py-3.5">Open Jobs</th>
                  <th className="px-5 py-3.5 text-right">Gold Balance</th>
                  <th className="px-5 py-3.5 text-right">Quick Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {karigarRows.map(({ k, openJobs, flags, balance }) => (
                  <tr key={k.id} className="transition hover:bg-[#FAFAFA]">
                    <td className="px-5 py-4 align-middle">
                      <Link
                        to={karigarPaths.account(k.id)}
                        className="flex items-center gap-3 text-[#18181B] no-underline hover:text-[#18181B]"
                      >
                        <KarigarAvatar name={k.name} />
                        <div>
                          <p className="font-semibold text-[#18181B]">{k.name}</p>
                          <p className="text-[12px] text-[#71717A]">
                            {channelShort(k)}
                            {k.language ? ` · ${k.language}` : ''}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-5 py-4 align-middle text-[13px] tabular-nums">
                      <span className="font-medium text-[#18181B]">{openJobs} open</span>
                      {flags > 0 && (
                        <span className="ml-2 rounded-full bg-danger-tint px-2 py-0.5 text-[11px] font-semibold text-danger">
                          {flags} flag{flags === 1 ? '' : 's'}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 align-middle text-right font-heading text-[15px] font-semibold tabular-nums text-[#B45309]">
                      {grams(balance)}
                    </td>
                    <td className="px-5 py-4 align-middle text-right">
                      <KarigarAiCallButton
                        calling={callingId === k.id}
                        active={activeCall?.karigar.id === k.id}
                        onClick={() => void handleQuickCall(k, balance, openJobs)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Recent AI Call Transcripts & Activity Feed */}
        <section className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
            <h3 className="font-heading text-[16px] font-bold text-[#18181B]">Recent AI Call Transcripts</h3>
            <Link
              to={paths.ownerProfile}
              className="text-[12px] font-semibold text-[#18181B] no-underline hover:underline"
            >
              All Logs →
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {calls.slice(0, 4).map((c) => (
              <div key={c.id} className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to={karigarPaths.account(c.karigarId)}
                    className="text-[13px] font-bold text-[#18181B] no-underline hover:underline"
                  >
                    {c.karigarName}
                  </Link>
                  <span className="text-[11px] text-[#71717A] tabular-nums">
                    {formatCallTimestamp(c.startedAt)}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[12px] text-[#18181B]">
                  <span className="font-semibold text-[#71717A]">Karigar:</span>{' '}
                  {c.callerTranscript || '—'}
                </p>
                <p className="mt-1 line-clamp-2 text-[12px] text-[#18181B]">
                  <span className="font-semibold">AI:</span> {c.aiReply || '—'}
                </p>
              </div>
            ))}
            {calls.length === 0 && (
              <p className="text-[13px] text-[#71717A]">No AI calls recorded yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
