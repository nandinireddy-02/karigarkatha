import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { AuthTextField, authInput, FieldShell } from '../auth/fields'
import { KarigarAvatar } from '../components/KarigarCard'
import { LiveScalePanel } from '../components/LiveScalePanel'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { SuccessBadge } from '../components/SuccessBadge'
import { ThumbPanel } from '../components/ThumbPanel'
import { channelLabels } from '../data/mock/demoData'
import type { IssueResult, Karigar, Purity } from '../data/models'
import { balanceOf, firstName, ordersAwaitingGold, REMINDER_LEAD_DAYS } from '../data/selectors'
import { today } from '../data/services/clock'
import { useSimulatedScale } from '../data/services/scale'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { entryNoLabel, grams, longDate, percent, shortDate, time24 } from '../lib/format'
import { timing } from '../theme/tokens'
import { Actions, HandoverShell, Panel, Row } from './Shell'
import { useAutoThumb } from './useAutoThumb'

const STEPS = ['Karigar & order', 'Terms', 'Weigh & thumb', 'Done'] as const
const PURITIES: Purity[] = ['24K', '22K', '18K', '14K']
/** What the simulated scale settles on (SPEC: 50.000 g out for #A-121). */
const SCALE_GRAMS = 50

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function receiptLine(k: Karigar | undefined): string {
  if (!k || k.channel === 'none') return 'Slip only (no phone)'
  const lang = k.language ? ` (${k.language})` : ''
  return { whatsapp: `Sent on WhatsApp${lang}`, sms: `Sent by SMS${lang}`, voice: `Voice call${lang}` }[k.channel]
}

type Terms = { purity: Purity; wastage: string; due: string }

/** Give gold: karigar & order → terms → weigh & thumb → done. */
export function GiveGold() {
  const navigate = useNavigate()
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const startIssue = useAppStore((s) => s.startIssue)
  const updateIssue = useAppStore((s) => s.updateIssue)

  const [step, setStep] = useState(0)
  const [karigarId, setKarigarId] = useState(karigars[0]?.id ?? '')
  const [orderNo, setOrderNo] = useState<string | null>(null)
  const [terms, setTerms] = useState<Terms>({ purity: '22K', wastage: '2', due: iso(addDays(today(), 14)) })
  const [result, setResult] = useState<IssueResult | null>(null)

  const karigar = karigars.find((k) => k.id === karigarId)
  const order = orders.find((o) => o.no === orderNo)

  const back = () => {
    if (step === 0 || step === 3) navigate(paths.handover)
    else setStep((s) => s - 1)
  }

  return (
    <HandoverShell
      crumbs={[{ label: 'Gold handover', to: paths.handover }, { label: 'Give gold' }]}
      title="Give gold"
      lead="Weighed by the scale, confirmed by the karigar's thumb, added to the shared ledger."
      onBack={back}
      backLabel={step === 0 || step === 3 ? 'Gold handover' : 'Back'}
      steps={STEPS}
      current={step}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: timing.easeStandard }}
        >
          {step === 0 && (
            <WhoStep
              karigarId={karigarId}
              setKarigarId={(id) => {
                setKarigarId(id)
                setOrderNo(null)
              }}
              orderNo={orderNo}
              setOrderNo={setOrderNo}
              onNext={(no) => {
                setOrderNo(no)
                const o = orders.find((x) => x.no === no)
                setTerms({
                  purity: o?.purity ?? '22K',
                  wastage: String(o?.wastagePct ?? 2),
                  due: iso(o?.due ?? addDays(today(), 14)),
                })
                setStep(1)
              }}
            />
          )}
          {step === 1 && order && (
            <TermsStep
              terms={terms}
              setTerms={setTerms}
              wedding={order.wedding}
              onNext={() => {
                startIssue(karigarId, order.no)
                updateIssue({ purity: terms.purity, wastagePct: Number(terms.wastage), due: fromIso(terms.due) })
                setStep(2)
              }}
            />
          )}
          {step === 2 && karigar && order && (
            <WeighStep
              karigar={karigar}
              orderLabel={order.item ? `${order.no} · ${order.item}` : order.no}
              purity={terms.purity}
              wastagePct={Number(terms.wastage)}
              onDone={(r) => {
                setResult(r)
                setStep(3)
              }}
            />
          )}
          {step === 3 && result && (
            <SuccessStep
              result={result}
              karigar={karigars.find((k) => k.id === result.karigarId)}
              onMore={() => {
                setResult(null)
                setOrderNo(null)
                setStep(0)
              }}
              onHandover={() => navigate(paths.handover)}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </HandoverShell>
  )
}

function WhoStep({
  karigarId,
  setKarigarId,
  orderNo,
  setOrderNo,
  onNext,
}: {
  karigarId: string
  setKarigarId: (id: string) => void
  orderNo: string | null
  setOrderNo: (no: string | null) => void
  onNext: (orderNo: string) => void
}) {
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const createOrder = useAppStore((s) => s.createOrder)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [item, setItem] = useState('')
  const [wedding, setWedding] = useState('')

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? karigars.filter((k) => k.name.toLowerCase().includes(q)) : karigars
  }, [karigars, query])
  const awaiting = useMemo(() => ordersAwaitingGold(orders, karigarId), [orders, karigarId])
  const picked = awaiting.some((o) => o.no === orderNo) ? orderNo : (awaiting[0]?.no ?? null)
  const name = karigars.find((k) => k.id === karigarId)?.name

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
      <Panel className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold">Karigar</h2>
          <input
            type="search"
            aria-label="Search karigars"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={cn(authInput, 'max-w-[220px] border-input-border py-2.5 text-[15px]')}
          />
        </div>
        <div role="radiogroup" aria-label="Karigar" className="grid gap-3 sm:grid-cols-2">
          {shown.map((k) => {
            const on = k.id === karigarId
            return (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setKarigarId(k.id)}
                className={cn(
                  'flex items-center gap-3 rounded-[16px] border p-4 text-left transition-all duration-150',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
                )}
              >
                <KarigarAvatar name={k.name} selected={on} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{k.name}</span>
                  <span className="block truncate text-[13px] text-muted tabular-nums">
                    {grams(balanceOf(ledger, k.id))} · {k.language ?? channelLabels[k.channel]}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </Panel>

      <Panel className="flex flex-col gap-4">
        <h2 className="font-heading text-[20px] font-bold">Order</h2>
        {awaiting.length === 0 && !adding && (
          <p className="text-[15px] text-muted">No order is waiting for gold for {name ?? 'this karigar'}. Create one below.</p>
        )}
        <div role="radiogroup" aria-label="Order" className="flex flex-col gap-3">
          {awaiting.map((o) => {
            const on = o.no === picked
            return (
              <button
                key={o.no}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setOrderNo(o.no)}
                className={cn(
                  'flex flex-col gap-1 rounded-[16px] border p-4 text-left transition-colors',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:bg-canvas',
                )}
              >
                <span className="font-semibold">
                  {o.no}
                  {o.item ? ` · ${o.item}` : ''}
                </span>
                <span className="text-[13px] text-muted">
                  {o.wedding ? `Customer wedding: ${shortDate(o.wedding)}` : `Due ${shortDate(o.due)}`}
                </span>
              </button>
            )
          })}
        </div>

        {adding ? (
          <form
            className="flex flex-col gap-4 rounded-[16px] border border-dashed border-input-border p-4"
            onSubmit={(e) => {
              e.preventDefault()
              const o = createOrder({
                karigarId,
                item,
                wedding: wedding ? fromIso(wedding) : null,
                due: addDays(today(), 14),
              })
              setOrderNo(o.no)
              setAdding(false)
              setItem('')
              setWedding('')
            }}
          >
            <AuthTextField label="Item" placeholder="e.g. Necklace" value={item} onChange={(e) => setItem(e.target.value)} autoFocus />
            <AuthTextField
              label="Customer wedding date (optional)"
              type="date"
              min={iso(today())}
              value={wedding}
              onChange={(e) => setWedding(e.target.value)}
            />
            <div className="flex gap-3">
              <SecondaryButton label="Cancel" onClick={() => setAdding(false)} />
              <PrimaryButton type="submit" label="Create order" disabled={item.trim().length < 2} />
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center justify-center gap-2 rounded-[16px] border border-dashed border-input-border p-4 text-[15px] font-semibold text-primary hover:bg-primary-tint"
          >
            <Plus className="size-[18px]" aria-hidden="true" /> New order
          </button>
        )}
      </Panel>

      <div className="lg:col-span-2">
        <Actions note={name && picked ? `${name} · ${picked}` : 'Pick a karigar and an order'}>
          <PrimaryButton
            size="lg"
            label="Next: terms"
            disabled={!picked}
            onClick={() => picked && onNext(picked)}
          />
        </Actions>
      </div>
    </div>
  )
}

function TermsStep({
  terms,
  setTerms,
  wedding,
  onNext,
}: {
  terms: Terms
  setTerms: (t: Terms) => void
  wedding: Date | null
  onNext: () => void
}) {
  const wastage = Number(terms.wastage)
  const wastageError = !terms.wastage || Number.isNaN(wastage) || wastage < 0 || wastage > 10 ? 'Enter a wastage between 0 and 10 %' : null
  const due = terms.due ? fromIso(terms.due) : null
  const buffer = due && wedding ? differenceInCalendarDays(wedding, due) : null
  const remindFrom = due ? addDays(due, -REMINDER_LEAD_DAYS) : null

  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <Panel className="flex flex-col gap-7">
        <FieldShell label="Purity">
          <div role="radiogroup" aria-label="Purity" className="grid grid-cols-4 gap-2">
            {PURITIES.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={p === terms.purity}
                onClick={() => setTerms({ ...terms, purity: p })}
                className={cn(
                  'rounded-button border py-3.5 text-[16px] font-bold transition-colors',
                  p === terms.purity ? 'border-primary bg-primary text-on-dark' : 'border-input-border hover:bg-canvas',
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </FieldShell>
        <div className="grid gap-6 sm:grid-cols-2">
          <AuthTextField
            label="Agreed wastage (%)"
            inputMode="decimal"
            value={terms.wastage}
            onChange={(e) => setTerms({ ...terms, wastage: e.target.value.replace(/[^\d.]/g, '') })}
            error={wastageError}
          />
          <AuthTextField
            label="Due date"
            type="date"
            min={iso(today())}
            value={terms.due}
            onChange={(e) => setTerms({ ...terms, due: e.target.value })}
            error={terms.due ? null : 'Choose a due date'}
          />
        </div>
      </Panel>

      <Panel
        className={cn(
          'flex flex-col gap-3',
          buffer !== null && buffer <= 0 ? 'border-danger-border bg-danger-tint' : 'border-primary-border bg-primary-tint',
        )}
      >
        <h2 className="font-heading text-[18px] font-bold">Before you weigh</h2>
        {!wastageError && <p className="text-[15px] tabular-nums">Allowed loss: up to {percent(wastage)} of the gold given.</p>}
        {due && buffer !== null && wedding && (
          <p className={cn('text-[15px]', buffer <= 0 && 'font-semibold text-danger')}>
            {buffer > 0
              ? `Due ${buffer} ${buffer === 1 ? 'day' : 'days'} before the wedding (${shortDate(wedding)}).`
              : `No buffer: the wedding is on ${shortDate(wedding)}.`}
          </p>
        )}
        {remindFrom && (
          <p className="text-[15px] text-muted">
            Due {longDate(due!)}. The agent will remind him from {shortDate(remindFrom)}.
          </p>
        )}
      </Panel>

      <div className="lg:col-span-2">
        <Actions>
          <PrimaryButton size="lg" label="Send to counter box" disabled={!!wastageError || !terms.due} onClick={onNext} />
        </Actions>
      </div>
    </div>
  )
}

function WeighStep({
  karigar,
  orderLabel,
  purity,
  wastagePct,
  onDone,
}: {
  karigar: Karigar
  orderLabel: string
  purity: Purity
  wastagePct: number
  onDone: (r: IssueResult) => void
}) {
  const commitIssue = useAppStore((s) => s.commitIssue)
  const [before] = useState(() => balanceOf(useAppStore.getState().ledger, karigar.id))
  const reading = useSimulatedScale(SCALE_GRAMS)
  const [stable, setStable] = useState(false)
  const onStable = useCallback((s: boolean) => setStable(s), [])
  const [result, setResult] = useState<IssueResult | null>(null)
  const { thumb, done } = useAutoThumb(stable && reading > 0, () => setResult(commitIssue(reading, false)))
  useEffect(() => {
    if (done && result) onDone(result)
  }, [done, result, onDone])
  const first = firstName(karigar)

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel className="flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-[20px] font-bold">Place gold on the scale</h2>
          <span className="text-[14px] text-muted">{orderLabel}</span>
        </div>
        <LiveScalePanel grams={reading} onStableChange={onStable} />
        <div className="divide-y divide-line">
          <Row label="Purity" value={purity} />
          <Row label={`Allowed wastage (${percent(wastagePct)})`} value={`up to ${grams((reading * wastagePct) / 100)}`} />
          <Row label={`${first}'s balance now`} value={grams(before)} />
          <Row label="New balance" value={grams(before + reading)} />
        </div>
      </Panel>
      <Panel className="flex flex-col gap-5">
        <h2 className="font-heading text-[20px] font-bold">Confirm on the counter box</h2>
        <ThumbPanel state={thumb} karigarName={first} />
        <p className="text-[14px] leading-[1.55] text-muted">
          The weight comes straight from the scale; nothing is typed. Once {first}'s thumb matches, the entry is added to the
          shared ledger and cannot be edited.
        </p>
      </Panel>
    </div>
  )
}

function SuccessStep({
  result,
  karigar,
  onMore,
  onHandover,
}: {
  result: IssueResult
  karigar: Karigar | undefined
  onMore: () => void
  onHandover: () => void
}) {
  const navigate = useNavigate()
  return (
    <Panel className="mx-auto flex max-w-[640px] flex-col items-center gap-6 text-center">
      <SuccessBadge />
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-[clamp(30px,3vw,40px)] font-bold tracking-[-0.02em] tabular-nums">{grams(result.grams)} given</h2>
        <p className="text-[16px] text-muted">
          to {karigar?.name} · {result.orderNo} · {result.purity}
        </p>
      </div>
      <div className="w-full divide-y divide-line rounded-[16px] border border-line px-5 text-left">
        <Row label="New balance" value={grams(result.balanceAfter)} />
        <Row label="Confirmed by" value={`Thumbprint · ${time24(result.at)}`} />
        <Row label="Slip" value="Printed" tone="success" />
        <Row label="Receipt" value={receiptLine(karigar)} tone="success" />
      </div>
      <p className="text-[13px] text-muted">Entry {entryNoLabel(result.entryNo)} added to the shared ledger · cannot be edited</p>
      <div className="grid w-full gap-3 sm:grid-cols-3">
        <PrimaryButton label="Give more gold" onClick={onMore} />
        <SecondaryButton label="Gold handover" onClick={onHandover} />
        <SecondaryButton label="Home" onClick={() => navigate(paths.home)} />
      </div>
    </Panel>
  )
}
