import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Bot, Check, Coins, Eye, History, Loader2, Lock, QrCode, Send, Share2, ShieldCheck, Smartphone } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'

import { karigarPaths, paths } from '../app/paths'
import {
  KarigarCallHistoryList,
  KarigarVoiceCallPanel,
  resolveKarigarExtension,
} from '../components/KarigarVoiceCallPanel'
import { OtpVerificationModal } from '../components/OtpVerificationModal'
import { UpiQrPayCard } from '../components/UpiQrPayCard'
import { useCallHistoryStore } from '../data/callHistory'
import type { Karigar, Settlement } from '../data/models'
import { balanceOf, channelShort, firstName, goldLines, monthBill, monthStatement, workRecord, type GoldLine } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { useChainCheck } from '../data/useChainCheck'
import {
  grantWorkRecordConsent,
  runOpsTask,
  shareWorkRecord,
  upsertWorkRecord,
  type OpsChannel,
  type OpsSmsDelivery,
  type OpsWorkRecord,
} from '../services/opsAgentApi'
import { AssignGoldPanel } from './AssignGoldPanel'
import { KarigarAutoPilotPanel } from './KarigarAutoPilotPanel'
import { useRouteKarigar } from '../features/flow5-settle/useRouteKarigar'
import { cn } from '../lib/cn'
import { dateTime24, grams, gramsValue, initials, inr, shortDate } from '../lib/format'
import { timing } from '../theme/tokens'

/** Lines shown before "Show all". */
const FIRST_LINES = 8

/** One karigar on one page: gold with him, every handover in plain words, his work and this month's bill. */
export function KarigarProfile() {
  const { id, karigar } = useRouteKarigar()
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const allCalls = useCallHistoryStore((s) => s.calls)
  const syncFromBackend = useCallHistoryStore((s) => s.syncFromBackend)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const verifyKarigarAadhaar = useAppStore((s) => s.verifyKarigarAadhaar)
  const { hash } = useLocation()

  useEffect(() => {
    void syncFromBackend(karigars)
  }, [karigars, syncFromBackend])

  const [activeCallId, setActiveCallId] = useState<string | null>(null)
  const [assigningGold, setAssigningGold] = useState(false)
  const [assignedMsg, setAssignedMsg] = useState<string | null>(null)
  const [editingPhone, setEditingPhone] = useState(false)
  const [phoneDraft, setPhoneDraft] = useState('')
  const [editingAadhaar, setEditingAadhaar] = useState(false)
  const [aadhaarDraft, setAadhaarDraft] = useState('')
  const [aadhaarError, setAadhaarError] = useState<string | null>(null)
  const [msgChannel, setMsgChannel] = useState<OpsChannel>('whatsapp')
  const [msgText, setMsgText] = useState('')
  const [msgSending, setMsgSending] = useState(false)
  const [msgStatus, setMsgStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [activePanel, setActivePanel] = useState<'none' | 'history' | 'message' | 'autopilot'>(() =>
    hash === '#message-karigar'
      ? 'message'
      : hash === '#call-history'
        ? 'history'
        : hash === '#karigar-autopilot'
          ? 'autopilot'
          : 'none',
  )

  useEffect(() => {
    if (!karigar) return
    const kOrders = orders.filter((o) => o.karigarId === karigar.id && o.status !== 'returned')
    const primaryOrder = kOrders[0]
    const bal = balanceOf(ledger, karigar.id)
    const dueStr = primaryOrder ? shortDate(primaryOrder.due) : 'this week'
    const itemStr = primaryOrder?.item || 'current work'
    setMsgText(
      `Namaste ${firstName(karigar)}, calling/messaging from KarigarKhata regarding ${primaryOrder ? `Order ${primaryOrder.no} (${itemStr}, ` : ''}${bal.toFixed(2)}g${primaryOrder ? `, due ${dueStr})` : ''}. Please share your work progress & expected ready time.`,
    )
    setMsgStatus(null)
  }, [karigar?.id])

  useEffect(() => {
    if (hash === '#message-karigar') setActivePanel('message')
    else if (hash === '#call-history') setActivePanel('history')
    else if (hash === '#karigar-autopilot') setActivePanel('autopilot')
    if (hash) {
      window.setTimeout(() => {
        document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 60)
    }
  }, [hash])

  const karigarCalls = useMemo(
    () =>
      allCalls.filter(
        (c) =>
          c.karigarId === id ||
          (karigar?.name && c.karigarName.toLowerCase() === karigar.name.toLowerCase()),
      ),
    [allCalls, id, karigar?.name],
  )

  if (!karigar) return <Navigate to={paths.people} replace />

  const balance = balanceOf(ledger, id)
  const openJobs = orders.filter((o) => o.karigarId === id && o.status !== 'returned').length
  const extension = resolveKarigarExtension(karigar.phone, '1002')
  const contextSummary = `Gold balance: ${grams(balance)} • ${openJobs} open job${openJobs === 1 ? '' : 's'}${
    karigar.language ? ` • Language: ${karigar.language}` : ''
  }`

  const handleSendKarigarMessage = async () => {
    const cleanPhone = (karigar.phone || '').replace(/\D/g, '')
    if (cleanPhone.length < 10) {
      setMsgStatus({ ok: false, text: 'Add a valid 10-digit +91 mobile number above before sending.' })
      return
    }
    if (!msgText.trim()) {
      setMsgStatus({ ok: false, text: 'Enter a message to send.' })
      return
    }
    setMsgSending(true)
    setMsgStatus(null)
    try {
      const kOrders = orders.filter((o) => o.karigarId === karigar.id && o.status !== 'returned')
      const primaryOrder = kOrders[0]
      const res = await runOpsTask('karigar_deadline_reminder', {
        order_no: primaryOrder?.no || '#KHATA',
        item_name: primaryOrder?.item || 'Jewellery work',
        gold_grams: Number(balance.toFixed(2)),
        due_date: primaryOrder ? primaryOrder.due.toISOString().slice(0, 10) : today().toISOString().slice(0, 10),
        karigar_name: karigar.name,
        karigar_phone: karigar.phone,
        karigar_language: karigar.language || 'English',
        channel: msgChannel,
        send_live: true,
        custom_message: msgText.trim(),
      })
      const del = res.delivery as OpsSmsDelivery | undefined
      if (del?.sent) {
        setMsgStatus({
          ok: true,
          text: `Sent via ${msgChannel === 'both' ? 'WhatsApp & SMS' : msgChannel.toUpperCase()} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        })
      } else {
        setMsgStatus({ ok: false, text: del?.error || 'Could not deliver message.' })
      }
    } catch (err) {
      setMsgStatus({ ok: false, text: err instanceof Error ? err.message : 'Failed to send message.' })
    } finally {
      setMsgSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        to={paths.people}
        className="flex w-fit items-center gap-2 text-[14px] font-semibold text-[#18181B] no-underline hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to Karigar Directory
      </Link>

      {/* Step 1: Karigar Profile & Gold Summary Card */}
      <motion.header
        className="rounded-2xl border border-[#E4E4E7] bg-white p-6 sm:p-8"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: timing.easeEmphasized }}
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-[20px] font-bold text-on-dark"
            >
              {initials(karigar.name)}
            </span>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-heading text-[26px] leading-tight font-bold tracking-tight text-[#18181B]">
                  {karigar.name}
                </h2>
                <span className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#71717A] tabular-nums">
                  SIP {extension}
                </span>
              </div>
              <p className="text-[14px] text-[#71717A]">
                {[karigar.language, channelShort(karigar)].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px]">
                {editingPhone ? (
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      updateKarigarPhone(karigar.id, phoneDraft)
                      setEditingPhone(false)
                    }}
                  >
                    <input
                      type="tel"
                      value={phoneDraft}
                      onChange={(e) => setPhoneDraft(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-40 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[12px] text-[#18181B] tabular-nums focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-dark hover:bg-primary-dark"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPhone(false)}
                      className="rounded-lg border border-[#E4E4E7] px-2 py-1 text-[11px] text-[#71717A]"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneDraft(karigar.phone || '')
                      setEditingPhone(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                  >
                    <Smartphone className="size-3 text-[#71717A]" />
                    <span className="tabular-nums">{karigar.phone || 'Add +91 Mobile for SMS OTP'}</span>
                  </button>
                )}

                {karigar.aadhaarVerified && karigar.aadhaarLast4 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <ShieldCheck className="size-3 text-emerald-700" />
                    Aadhaar KYC · XXXX XXXX {karigar.aadhaarLast4}
                  </span>
                ) : editingAadhaar ? (
                  <form
                    className="flex flex-wrap items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const ok = verifyKarigarAadhaar(karigar.id, aadhaarDraft)
                      if (!ok) {
                        setAadhaarError('Enter valid 12-digit Aadhaar (cannot start with 0/1)')
                        return
                      }
                      setAadhaarError(null)
                      setAadhaarDraft('')
                      setEditingAadhaar(false)
                    }}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      value={aadhaarDraft}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D+/g, '').slice(0, 12)
                        setAadhaarDraft(digits.replace(/(\d{4})(?=\d)/g, '$1 '))
                        setAadhaarError(null)
                      }}
                      placeholder="XXXX XXXX XXXX"
                      className="w-36 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[12px] text-[#18181B] tabular-nums focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-dark hover:bg-primary-dark"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAadhaar(false)
                        setAadhaarError(null)
                      }}
                      className="rounded-lg border border-[#E4E4E7] px-2 py-1 text-[11px] text-[#71717A]"
                    >
                      Cancel
                    </button>
                    {aadhaarError && <span className="text-[11px] font-medium text-danger">{aadhaarError}</span>}
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingAadhaar(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                  >
                    <ShieldCheck className="size-3 text-[#71717A]" />
                    <span>Verify Aadhaar KYC</span>
                  </button>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAssigningGold(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[12px] font-semibold text-[#B45309] transition-colors hover:bg-amber-100"
                >
                  <Coins className="size-3.5" aria-hidden="true" />
                  Assign Gold
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanel((prev) => (prev === 'autopilot' ? 'none' : 'autopilot'))}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-[12px] font-semibold transition-colors',
                    activePanel === 'autopilot'
                      ? 'border-primary bg-primary text-on-dark'
                      : 'border-primary bg-primary text-on-dark hover:bg-primary-dark',
                  )}
                >
                  <Bot className="size-3.5" aria-hidden="true" />
                  Auto-Pilot
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanel((prev) => (prev === 'history' ? 'none' : 'history'))}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-colors',
                    activePanel === 'history'
                      ? 'border-primary bg-primary text-on-dark'
                      : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] hover:bg-[#F4F4F5]',
                  )}
                >
                  <History className="size-3.5" aria-hidden="true" />
                  Call History ({karigarCalls.length})
                </button>
                <Link
                  to={karigarPaths.view(id)}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#18181B] no-underline hover:underline"
                >
                  <Eye className="size-4" aria-hidden="true" /> See what he gets
                </Link>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 lg:text-right">
            <div className="grid grid-cols-3 gap-3 text-left">
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">Open Jobs</p>
                <p className="mt-0.5 font-heading text-[18px] font-bold tabular-nums text-[#18181B]">{openJobs}</p>
              </div>
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">AI Calls</p>
                <p className="mt-0.5 font-heading text-[18px] font-bold tabular-nums text-[#18181B]">{karigarCalls.length}</p>
              </div>
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">Thumb ID</p>
                <p className="mt-0.5 font-heading text-[15px] font-bold text-[#18181B]">
                  {karigar.thumbEnrolled ? 'Enrolled' : 'Pending'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#71717A]">Gold with him</p>
              <p className="mt-1 font-heading text-[38px] leading-none font-bold text-[#B45309] tabular-nums">
                {gramsValue(balance)}
                <span className="ml-1 text-[0.5em] font-semibold">g</span>
              </p>
            </div>
          </div>
        </div>
      </motion.header>

      {/* Step 2: Live AI Voice Call Studio (auto-expands when active) */}
      {activeCallId && (
        <KarigarVoiceCallPanel
          karigar={karigar}
          extension={extension}
          contextSummary={contextSummary}
          callError={null}
          callRecordId={activeCallId}
          onClose={() => {
            setActiveCallId(null)
            void syncFromBackend(karigars)
          }}
        />
      )}

      {/* Step 3: Call History & Voice Recordings (shown only when Call History is clicked) */}
      {activePanel === 'history' && (
        <section id="call-history" className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#18181B]">
              Step 3 · Call History &amp; Voice Recordings
            </p>
            <h3 className="font-heading text-[16px] font-bold text-[#18181B]">
              All calls, audio recordings &amp; transcripts with {firstName(karigar)}
            </h3>
          </div>
          <div className="flex items-center gap-2 text-[12px] font-semibold text-[#71717A] tabular-nums">
            <span className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[#18181B]">
              {karigarCalls.length} call{karigarCalls.length === 1 ? '' : 's'}
            </span>
            <span className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-0.5 text-[#18181B]">
              {karigarCalls.filter((c) => Boolean(c.audioUrl)).length} audio recording
              {karigarCalls.filter((c) => Boolean(c.audioUrl)).length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
          <KarigarCallHistoryList
            calls={karigarCalls}
            emptyLabel={`No AI voice calls to ${firstName(karigar)} yet. Click "AI Voice Call" above to start.`}
          />
        </section>
      )}

      {/* Direct Message Karigar (shown only when Send Message is clicked) */}
      {activePanel === 'message' && (
        <section
          id="message-karigar"
          className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]"
        >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Direct Messaging · WhatsApp &amp; SMS
            </p>
            <h3 className="font-heading text-[16px] font-bold text-ink">
              Message {firstName(karigar)} ({karigar.language || 'English'})
            </h3>
          </div>
          <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5" role="group" aria-label="Message channel">
            {(['whatsapp', 'sms', 'both'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setMsgChannel(ch)}
                className={cn(
                  'rounded-md px-3 py-1 text-[11px] font-semibold transition-colors',
                  msgChannel === ch ? 'bg-primary text-on-dark' : 'text-muted hover:text-ink',
                )}
              >
                {ch === 'whatsapp' ? 'WhatsApp' : ch === 'sms' ? 'SMS' : 'Both'}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={3}
          value={msgText}
          onChange={(e) => setMsgText(e.target.value)}
          placeholder={`Write a message to ${firstName(karigar)}...`}
          className="w-full rounded-xl border border-line bg-canvas p-3 text-[13px] leading-relaxed text-ink"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {msgStatus ? (
              <p
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold',
                  msgStatus.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-danger-tint text-danger',
                )}
              >
                {msgStatus.ok && <Check className="size-3.5" />}
                {msgStatus.text}
              </p>
            ) : (
              <span className="text-[12px] text-muted tabular-nums">
                Recipient: {karigar.phone || 'No mobile number saved yet (click "Add +91 Mobile" above)'}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={msgSending}
            onClick={() => void handleSendKarigarMessage()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
          >
            {msgSending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Send via {msgChannel === 'both' ? 'WhatsApp & SMS' : msgChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'}
          </button>
        </div>
        </section>
      )}

      {/* Per-Karigar Auto-Pilot (shown only when Auto-Pilot is clicked) */}
      {activePanel === 'autopilot' && (
        <KarigarAutoPilotPanel karigar={karigar} balance={balance} />
      )}

      {assignedMsg && (
        <p
          role="status"
          className="rounded-xl border border-success-border bg-success-tint px-4 py-3 text-[14px] font-semibold text-success"
        >
          {assignedMsg}
        </p>
      )}

      {/* Step 4: Hash-Linked Gold Ledger & Settlement */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <GoldGivenReturned karigar={karigar} />
        <div className="flex flex-col gap-6">
          <HisWork karigarId={id} />
          <MonthBill karigar={karigar} />
        </div>
      </div>

      <AssignGoldPanel
        karigar={assigningGold ? karigar : null}
        onClose={() => setAssigningGold(false)}
        onAssigned={({ orderNo, grams: g }) => {
          setAssigningGold(false)
          setAssignedMsg(`${grams(g)} gold assigned · Order ${orderNo}`)
        }}
      />
    </div>
  )
}

/** Old gold-account / work-record / statement addresses → the one karigar profile. */
export function ToProfile() {
  const id = useParams().karigarId ?? ''
  return <Navigate to={karigarPaths.account(id)} replace />
}

function Panel({ title, aside, sub, children, id }: { title: string; aside?: ReactNode; sub?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="flex flex-col gap-5 rounded-[20px] border border-line bg-surface p-6 sm:p-8">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[22px] font-bold">{title}</h2>
          {aside}
        </div>
        {sub && <p className="text-[14px] text-muted">{sub}</p>}
      </div>
      {children}
    </section>
  )
}

function TamperProofBadge() {
  const check = useChainCheck()
  if (check?.status === 'broken') {
    return <span className="shrink-0 rounded-full bg-danger-tint px-3 py-1 text-[13px] font-semibold text-danger">Changed after saving</span>
  }
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold',
        check?.status === 'ok' ? 'bg-success-tint text-success' : 'bg-ground text-muted',
      )}
      title="Saved entries can't be changed or deleted"
    >
      Tamper-proof {check?.status === 'ok' ? <Check className="size-3.5" strokeWidth={3} aria-label="checked" /> : '…'}
    </span>
  )
}

function lineText(l: GoldLine): ReactNode {
  if (l.kind === 'gave') return <>Gave <b>{grams(l.grams)}</b> for {l.what}</>
  if (l.kind === 'gaveMore') return <>Gave <b>{grams(l.grams)}</b> more for {l.what} (weight corrected)</>
  return <>Got back {l.what} · <b>{grams(l.grams)}</b></>
}

function lineNote(l: GoldLine): ReactNode {
  if (l.kind !== 'gotBack') return null
  const parts = [l.scrap > 0 && `${grams(l.scrap)} scrap`, l.lossAllowed > 0 && `${grams(l.lossAllowed)} loss allowed`].filter(Boolean)
  return (
    <>
      {parts.length > 0 && <span>+ {parts.join(' · ')}</span>}
      {l.over > 0 && <span className="text-danger">{parts.length > 0 && ' · '}{grams(l.over)} lost over the limit, still with him</span>}
    </>
  )
}

function GoldGivenReturned({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const markLedgerOtpVerified = useAppStore((s) => s.markLedgerOtpVerified)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const lines = useMemo(() => goldLines(ledger, orders, karigar.id), [ledger, orders, karigar.id])
  const [all, setAll] = useState(false)
  const [otpTarget, setOtpTarget] = useState<{ entryNo: number; grams: number } | null>(null)
  const shown = all ? lines : lines.slice(0, FIRST_LINES)

  return (
    <Panel title="Gold given & returned" aside={<TamperProofBadge />} sub="Newest first. He sees the same list.">
      {lines.length === 0 ? (
        <p className="text-[15px] text-muted">Nothing given yet. His account opened at {grams(0)}.</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((l) => {
            const note = lineNote(l)
            return (
              <li key={l.key} className="flex items-start justify-between gap-3 border-b border-line py-3.5 first:pt-0 last:border-b-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-4">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                      l.direction === 'out' ? 'bg-gold-tint text-gold-text' : 'bg-success-tint text-success',
                    )}
                  >
                    {l.direction === 'out' ? <ArrowUpRight className="size-4" /> : <ArrowDownLeft className="size-4" />}
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-[15px] leading-[1.45]">
                      <span className="text-muted tabular-nums">{shortDate(l.at)} · </span>
                      {lineText(l)}
                    </p>
                    {note && <p className="text-[13px] text-muted tabular-nums">{note}</p>}
                    {l.otpVerified && (
                      <p className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full bg-success-tint px-2 py-0.5 text-[11px] font-semibold text-success">
                        <ShieldCheck className="size-3" />
                        SMS OTP Verified
                        {l.otpVerifiedAt ? ` · ${dateTime24(new Date(l.otpVerifiedAt))}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                {!l.otpVerified && (
                  <button
                    type="button"
                    onClick={() => setOtpTarget({ entryNo: l.entryNo, grams: l.grams })}
                    className="shrink-0 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
                  >
                    Verify via SMS OTP
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {lines.length > FIRST_LINES && (
        <button type="button" onClick={() => setAll((v) => !v)} className="w-fit text-[14px] font-semibold text-primary hover:text-primary-dark">
          {all ? 'Show less' : `Show all ${lines.length}`}
        </button>
      )}
      <OtpVerificationModal
        open={Boolean(otpTarget)}
        onClose={() => setOtpTarget(null)}
        purpose="gold_handover"
        karigarName={karigar.name}
        goldGrams={otpTarget?.grams}
        language={karigar.language || 'English'}
        initialPhone={karigar.phone}
        referenceId={otpTarget ? `ledger-${otpTarget.entryNo}` : undefined}
        onVerified={(res) => {
          if (!otpTarget) return
          if (!karigar.phone && res.phone) {
            updateKarigarPhone(karigar.id, res.phone)
          }
          markLedgerOtpVerified(otpTarget.entryNo, {
            otpVerifiedAt: res.verified_at,
            verificationToken: res.verification_token,
            otpMaskedPhone: res.masked_phone,
          })
        }}
      />
    </Panel>
  )
}

function HisWork({ karigarId }: { karigarId: string }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === karigarId))
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const r = useMemo(() => workRecord(ledger, orders, karigarId, today()), [ledger, orders, karigarId])
  const [record, setRecord] = useState<OpsWorkRecord | null>(null)
  const [consentOpen, setConsentOpen] = useState(false)
  const [shareText, setShareText] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)

  useEffect(() => {
    if (!karigar) return
    void upsertWorkRecord(karigarId, {
      karigar_name: karigar.name,
      jobs_done: r.jobsDone,
      on_time_pct: r.onTimePct ?? 100,
      avg_wastage_pct: r.avgWastagePct ?? 0,
      flags: r.flags,
    })
      .then(setRecord)
      .catch((err) => {
        console.warn('Karigar calls sync failed:', err)
      })
  }, [karigarId, karigar?.name, r.jobsDone, r.onTimePct, r.avgWastagePct, r.flags])

  const stats = [
    { label: 'Jobs done', value: String(r.jobsDone) },
    { label: 'On time', value: r.onTimePct === null ? '—' : `${Math.round(r.onTimePct)}%` },
    { label: 'Average loss', value: r.avgWastagePct === null ? '—' : `${r.avgWastagePct.toFixed(1)}%` },
  ]

  const consentGranted = Boolean(record?.consent_granted)

  return (
    <Panel title="His work" sub="Last 6 months">
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-[14px] bg-canvas px-3 py-4 text-center">
            <dt className="text-[13px] text-muted">{s.label}</dt>
            <dd className="font-heading text-[26px] leading-none font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
      {r.jobsDone > 0 && (
        <p className={cn('text-[14px]', r.flags > 0 ? 'text-danger' : 'text-muted')}>
          {r.flags === 0
            ? 'No job lost more gold than agreed.'
            : `${r.flags === 1 ? '1 job' : `${r.flags} jobs`} lost more gold than agreed.`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {consentGranted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2.5 py-1 text-[11px] font-semibold text-success">
            <ShieldCheck className="size-3.5" />
            Consent Verified
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConsentOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#143326]"
          >
            <ShieldCheck className="size-3.5" />
            Verify Consent via SMS OTP
          </button>
        )}

        <button
          type="button"
          disabled={!consentGranted}
          onClick={async () => {
            setShareError(null)
            try {
              const res = await shareWorkRecord(karigarId)
              setShareText(res.share_summary)
            } catch (err) {
              setShareError(err instanceof Error ? err.message : 'Share locked until consent is verified')
            }
          }}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold',
            consentGranted
              ? 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] hover:bg-[#F4F4F5]'
              : 'cursor-not-allowed border-[#E4E4E7] bg-[#FAFAFA] text-[#A1A1AA]',
          )}
        >
          {consentGranted ? <Share2 className="size-3.5" /> : <Lock className="size-3.5" />}
          {consentGranted ? 'Share / Export Record' : 'Share Locked (Needs Consent)'}
        </button>
      </div>

      {shareText && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12px] text-emerald-900">
          {shareText}
        </p>
      )}
      {shareError && <p className="text-[12px] font-semibold text-danger">{shareError}</p>}

      {karigar && (
        <OtpVerificationModal
          open={consentOpen}
          onClose={() => setConsentOpen(false)}
          purpose="work_record_consent"
          karigarName={karigar.name}
          language={karigar.language || 'English'}
          initialPhone={karigar.phone}
          referenceId={`work-record-${karigar.id}`}
          onVerified={async (res) => {
            if (!karigar.phone && res.phone) {
              updateKarigarPhone(karigar.id, res.phone)
            }
            const updated = await grantWorkRecordConsent(karigarId, {
              consent_granted: true,
              verification_token: res.verification_token,
              masked_phone: res.masked_phone,
            })
            setRecord(updated)
          }}
        />
      )}
    </Panel>
  )
}

const howHeApproves: Record<Karigar['channel'], string> = {
  whatsapp: 'He gets it on WhatsApp and approves with one tap.',
  sms: 'He gets it by SMS and approves by replying.',
  voice: 'A voice call reads it to him; he presses 1 to approve.',
  none: 'It prints on his slip; he approves by thumb at the counter box.',
}

export function MonthBill({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const statement = useMemo(() => monthStatement(ledger, orders, karigar.id, today()), [ledger, orders, karigar.id])
  const settlement = useAppStore((s) => s.settlements.find((x) => x.karigarId === karigar.id && x.period === statement.period))
  const approveAndPay = useAppStore((s) => s.approveAndPay)
  const markPaid = useAppStore((s) => s.markPaid)
  const markSettlementOtpVerified = useAppStore((s) => s.markSettlementOtpVerified)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const [otpOpen, setOtpOpen] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const bill = monthBill(statement, karigar)
  const status: Settlement['status'] = settlement?.status ?? 'draft'
  const first = firstName(karigar)
  const flaggedThisMonth = orders.filter((o) => statement.flaggedOrderNos.includes(o.no))

  const rows = [
    {
      label: 'Pieces returned',
      value: statement.piecesBack === 0 ? 'None yet' : `${statement.piecesBack} · ${grams(statement.pieceGrams)}`,
    },
    { label: 'Making charge', value: bill.rate === null ? 'Not set' : `${inr(bill.rate)} per gram` },
    { label: 'Labour earned', value: inr(bill.labour) },
  ]

  return (
    <Panel id="bill" title="This month's bill" sub={statement.period}>
      <dl className="flex flex-col gap-3 text-[15px]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">{r.label}</dt>
            <dd className="font-semibold tabular-nums">{r.value}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line pt-4">
          <dt className="font-semibold">Amount to pay</dt>
          <dd className="font-heading text-[30px] leading-none font-bold text-primary tabular-nums">{inr(bill.toPay)}</dd>
        </div>
      </dl>

      {flaggedThisMonth.map((o) => (
        <p key={o.no} className="rounded-[12px] bg-danger-tint px-3.5 py-2.5 text-[13px] text-danger">
          {grams(o.flaggedExtraGrams ?? 0)} extra loss on {o.no} is not taken from his pay. It stays in the gold with him.
        </p>
      ))}

      {!bill.toPay ? (
        <p className="text-[14px] text-muted">Nothing to pay yet. The bill fills in as he returns pieces.</p>
      ) : status === 'draft' ? (
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => approveAndPay(karigar.id, statement.period)}
            className="flex items-center justify-center rounded-button bg-primary px-5 py-3.5 text-[16px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
          >
            Approve &amp; pay {inr(bill.toPay)}
          </button>
          <p className="text-[13px] text-muted">{howHeApproves[karigar.channel]}</p>
        </div>
      ) : status === 'paid' ? (
        <p role="status" className="flex items-center gap-2 rounded-[12px] bg-success-tint px-4 py-3 text-[15px] font-semibold text-success">
          <Check className="size-[18px]" strokeWidth={3} aria-hidden="true" />
          Paid{settlement?.paidAt ? ` · ${dateTime24(settlement.paidAt)}` : ''}
        </p>
      ) : (
        <p role="status" className="flex items-center gap-2.5 rounded-[12px] bg-gold-tint px-4 py-3 text-[15px] font-semibold text-gold-text">
          <span className="relative flex size-2.5" aria-hidden="true">
            <span className="absolute inset-0 animate-ping rounded-full bg-gold opacity-60" />
            <span className="relative size-2.5 rounded-full bg-gold" />
          </span>
          Waiting for {first} to approve
        </p>
      )}

      {Boolean(bill.toPay) && status !== 'paid' && (
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary-tint px-4 py-2.5 text-[14px] font-semibold text-primary transition-colors hover:bg-primary hover:text-on-dark"
          >
            <QrCode className="size-4" aria-hidden="true" />
            {showQr ? 'Hide UPI QR Code' : `Pay via UPI QR (${inr(bill.toPay)})`}
          </button>
          {showQr && (
            <UpiQrPayCard
              karigarId={karigar.id}
              karigarName={karigar.name}
              karigarPhone={karigar.phone}
              period={statement.period}
              amountInr={bill.toPay ?? 0}
              isPaid={false}
              onMarkPaid={() => {
                markPaid(karigar.id, statement.period)
                setShowQr(false)
              }}
            />
          )}
        </div>
      )}

      {settlement?.otpVerified ? (
        <p className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-success-tint px-3 py-1 text-[12px] font-semibold text-success">
          <ShieldCheck className="size-3.5" />
          SMS OTP Verified
          {settlement.otpVerifiedAt ? ` · ${dateTime24(new Date(settlement.otpVerifiedAt))}` : ''}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setOtpOpen(true)}
          className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
        >
          <ShieldCheck className="size-3.5 text-[#1B4332]" />
          Verify via SMS OTP
        </button>
      )}

      <OtpVerificationModal
        open={otpOpen}
        onClose={() => setOtpOpen(false)}
        purpose="settlement"
        karigarName={karigar.name}
        goldGrams={statement.pieceGrams}
        language={karigar.language || 'English'}
        initialPhone={karigar.phone}
        referenceId={`settlement-${karigar.id}-${statement.period}`}
        onVerified={(res) => {
          if (!karigar.phone && res.phone) {
            updateKarigarPhone(karigar.id, res.phone)
          }
          markSettlementOtpVerified(karigar.id, statement.period, {
            otpVerifiedAt: res.verified_at,
            verificationToken: res.verification_token,
            otpMaskedPhone: res.masked_phone,
          })
        }}
      />
    </Panel>
  )
}
