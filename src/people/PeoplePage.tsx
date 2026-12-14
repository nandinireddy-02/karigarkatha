import { AnimatePresence, motion } from 'framer-motion'
import { Coins, MessageSquare, PhoneCall, Search, UserPlus, Users, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { karigarPaths } from '../app/paths'
import { KarigarAvatar } from '../components/KarigarCard'
import {
  KarigarAiCallButton,
  KarigarVoiceCallPanel,
  resolveKarigarExtension,
  triggerKarigarAiCall,
} from '../components/KarigarVoiceCallPanel'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { useCallHistoryStore } from '../data/callHistory'
import type { Karigar } from '../data/models'
import { channelShort, karigarSummary } from '../data/selectors'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'
import { AssignGoldPanel } from './AssignGoldPanel'
import { KarigarForm } from './KarigarForm'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Karigar Directory — KPI summary strip, searchable VoicePulse-style table with AI Call & Open Khata, and Add Karigar drawer. */
export function PeoplePage() {
  const [searchParams] = useSearchParams()
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const calls = useCallHistoryStore((s) => s.calls)
  const addCall = useCallHistoryStore((s) => s.addCall)

  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null)
  const [assigningTo, setAssigningTo] = useState<Karigar | null>(null)
  const [assignedNotice, setAssignedNotice] = useState<{
    karigarId: string
    karigarName: string
    orderNo: string
    grams: number
  } | null>(null)
  const [callingId, setCallingId] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<{
    recordId: string
    karigar: Karigar
    extension: string
    contextSummary: string
    error: string | null
  } | null>(null)

  useEffect(() => {
    const q = searchParams.get('q')
    if (q !== null) setQuery(q)
  }, [searchParams])

  const allRows = useMemo(
    () =>
      karigars.map((k) => {
        const summary = karigarSummary(orders, ledger, k.id)
        const latestCall = calls.find((c) => c.karigarId === k.id) || null
        return { k, ...summary, latestCall }
      }),
    [karigars, orders, ledger, calls],
  )

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allRows
    return allRows.filter(
      ({ k }) =>
        k.name.toLowerCase().includes(q) || (k.language || '').toLowerCase().includes(q),
    )
  }, [allRows, query])

  const totalGold = useMemo(() => allRows.reduce((s, r) => s + r.balance, 0), [allRows])
  const totalOpenJobs = useMemo(() => allRows.reduce((s, r) => s + r.openJobs, 0), [allRows])

  const handleAiCall = async (k: Karigar, balance: number, openJobs: number) => {
    if (callingId || activeCall) return
    const extension = resolveKarigarExtension(k.phone, '1002')
    const contextSummary = `Gold balance: ${grams(balance)} • ${count(openJobs, 'open job', 'open jobs')}${
      k.language ? ` • ${k.language}` : ''
    }`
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
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary/25">
          <p className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-wider text-muted">
            Karigars <Users className="size-4 text-ink" />
          </p>
          <p className="mt-2 font-heading text-[26px] font-bold tabular-nums text-ink">{karigars.length}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary/25">
          <p className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-wider text-muted">
            Total Gold Out <Coins className="size-4 text-gold" />
          </p>
          <p className="mt-2 font-heading text-[26px] font-bold tabular-nums text-gold">
            {grams(totalGold)}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary/25">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-muted">Open Jobs</p>
          <p className="mt-2 font-heading text-[26px] font-bold tabular-nums text-ink">{totalOpenJobs}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary/25">
          <p className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-wider text-muted">
            AI Calls Logged <PhoneCall className="size-4 text-ink" />
          </p>
          <p className="mt-2 font-heading text-[26px] font-bold tabular-nums text-ink">{calls.length}</p>
        </div>
      </section>

      {/* Search & Add Karigar Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-[360px]">
          <span className="sr-only">Search karigars</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            placeholder="Search karigars by name or language…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface py-2.5 pr-4 pl-11 text-[14px] font-medium text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[14px] font-semibold !text-white transition-colors hover:bg-primary-dark"
        >
          <UserPlus className="size-4 text-white" aria-hidden="true" />
          <span>Add Karigar</span>
        </button>
      </div>

      <AnimatePresence>
        {added && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success-border bg-success-tint px-4 py-3 text-[14px] font-semibold text-success"
          >
            <span>
              {added.name} added · gold account opened at {grams(0)}
            </span>
            <button
              type="button"
              onClick={() => {
                const k = karigars.find((item) => item.id === added.id)
                if (k) setAssigningTo(k)
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-primary-dark"
            >
              <Coins className="size-3.5" aria-hidden="true" />
              Assign gold now
            </button>
          </motion.div>
        )}
        {assignedNotice && (
          <motion.p
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl border border-success-border bg-success-tint px-4 py-3 text-[14px] font-semibold text-success"
          >
            {grams(assignedNotice.grams)} gold assigned to {assignedNotice.karigarName} · Order{' '}
            {assignedNotice.orderNo}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Inline Live Call Studio when triggered */}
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

      {/* VoicePulse-Style Karigar Directory Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
              <tr>
                <th className="px-5 py-3.5">Karigar</th>
                <th className="px-5 py-3.5">Channel / Language</th>
                <th className="px-5 py-3.5">Open Jobs &amp; Flags</th>
                <th className="px-5 py-3.5 text-right">Gold Balance</th>
                <th className="px-5 py-3.5">Last AI Summary</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {rows.map(({ k, openJobs, flags, balance, latestCall }) => (
                <tr
                  key={k.id}
                  className={cn(
                    'transition hover:bg-[#FAFAFA]',
                    added?.id === k.id && 'bg-success-tint/40',
                  )}
                >
                  <td className="px-5 py-4 align-middle">
                    <Link
                      to={karigarPaths.account(k.id)}
                      className="flex items-center gap-3 font-semibold text-[#18181B] no-underline hover:text-[#18181B]"
                    >
                      <KarigarAvatar name={k.name} />
                      <span>
                        <span className="block">{k.name}</span>
                        {k.phone && (
                          <span className="block text-[11px] font-normal text-[#71717A] tabular-nums">
                            {k.phone}
                          </span>
                        )}
                      </span>
                    </Link>
                  </td>
                  <td className="px-5 py-4 align-middle text-[13px] text-[#71717A]">
                    {[channelShort(k), k.language].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="px-5 py-4 align-middle text-[13px] text-[#18181B] tabular-nums">
                    <span>{openJobs > 0 ? count(openJobs, 'job', 'jobs') : '0 jobs'}</span>
                    {flags > 0 && <FlagBadge n={flags} />}
                  </td>
                  <td className="px-5 py-4 align-middle text-right font-heading text-[15px] font-semibold tabular-nums text-[#B45309]">
                    {grams(balance)}
                  </td>
                  <td className="max-w-xs truncate px-5 py-4 align-middle text-[13px] text-[#71717A]">
                    {latestCall?.aiReply || latestCall?.callerTranscript || '—'}
                  </td>
                  <td className="px-5 py-4 align-middle text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAssigningTo(k)}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-[#B45309] transition hover:bg-amber-100"
                      >
                        <Coins className="size-3.5" aria-hidden="true" />
                        Assign Gold
                      </button>
                      <KarigarAiCallButton
                        calling={callingId === k.id}
                        active={activeCall?.karigar.id === k.id}
                        onClick={() => void handleAiCall(k, balance, openJobs)}
                      />
                      <Link
                        to={`${karigarPaths.account(k.id)}#message-karigar`}
                        className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink no-underline transition hover:bg-canvas"
                      >
                        <MessageSquare className="size-3.5 text-primary" />
                        Message
                      </Link>
                      <Link
                        to={karigarPaths.account(k.id)}
                        className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink no-underline transition hover:bg-canvas"
                      >
                        Open Khata
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && (
          <p className="px-6 py-10 text-center text-[14px] text-muted">
            No karigar matches “{query}”.
          </p>
        )}
      </section>

      <AddKarigarPanel
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(k) => {
          setAdding(false)
          setQuery('')
          setAdded(k)
          setAssignedNotice(null)
        }}
      />

      <AssignGoldPanel
        karigar={assigningTo}
        onClose={() => setAssigningTo(null)}
        onAssigned={({ karigar, orderNo, grams: g }) => {
          setAssigningTo(null)
          setAdded(null)
          setAssignedNotice({
            karigarId: karigar.id,
            karigarName: karigar.name,
            orderNo,
            grams: g,
          })
        }}
      />
    </div>
  )
}

function FlagBadge({ n }: { n: number }) {
  return (
    <span className="ml-2 inline-flex items-center rounded-full bg-danger-tint px-2 py-0.5 text-[11px] font-semibold text-danger">
      {count(n, 'flag', 'flags')}
    </span>
  )
}

/** Side panel (slides in from the right) to add a karigar without leaving the list. */
function AddKarigarPanel({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: (k: { id: string; name: string }) => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-karigar-title"
            className="relative flex h-full w-full max-w-[480px] flex-col bg-surface shadow-mock"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.32, ease: timing.easeEmphasized }}
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <h2 id="add-karigar-title" className="font-heading text-[22px] font-bold">
                Add karigar
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-6">
              <KarigarForm compact autoFocus onSaved={(k) => onSaved({ id: k.id, name: k.name })}>
                <div className="mt-8 grid grid-cols-2 gap-3">
                  <SecondaryButton label="Cancel" onClick={onClose} />
                  <PrimaryButton type="submit" label="Save karigar" />
                </div>
              </KarigarForm>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
