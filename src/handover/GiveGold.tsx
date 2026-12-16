import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { AuthTextField, FieldShell } from '../auth/fields'
import { LiveScalePanel } from '../components/LiveScalePanel'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { SuccessBadge } from '../components/SuccessBadge'
import { ThumbPanel } from '../components/ThumbPanel'
import type { IssueResult, Karigar, Order, Purity } from '../data/models'
import { balanceOf, firstName, ordersAwaitingGold, REMINDER_LEAD_DAYS } from '../data/selectors'
import { today } from '../data/services/clock'
import { useSimulatedScale } from '../data/services/scale'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { endSentence, entryNoLabel, grams, longDate, percent, shortDate, time24 } from '../lib/format'
import { timing } from '../theme/tokens'
import { ScanThumbStep } from './ScanThumb'
import { Actions, HandoverShell, Panel, Row } from './Shell'
import { useAutoThumb } from './useAutoThumb'

const STEPS = ['Scan thumb', 'Order & terms', 'Weigh & confirm', 'Done'] as const
const PURITIES: Purity[] = ['24K', '22K', '18K', '14K', '999', '925']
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
type Plan = { orderNo: string; terms: Terms }

const termsFor = (o: Order | undefined): Terms => ({
  purity: o?.purity ?? '22K',
  wastage: String(o?.wastagePct ?? 2),
  due: iso(o?.due ?? addDays(today(), 14)),
})

/** Give gold: scan thumb → order & terms → weigh & confirm (his thumb signs the weight) → done. */
export function GiveGold() {
  const navigate = useNavigate()
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const startIssue = useAppStore((s) => s.startIssue)
  const updateIssue = useAppStore((s) => s.updateIssue)

  const [step, setStep] = useState(0)
  const [karigarId, setKarigarId] = useState<string | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [result, setResult] = useState<IssueResult | null>(null)

  // Simulated thumb match: karigars with an order waiting for gold are the likeliest.
  const candidates = useMemo(
    () => [...karigars].sort((a, b) => ordersAwaitingGold(orders, b.id).length - ordersAwaitingGold(orders, a.id).length),
    [karigars, orders],
  )
  const karigar = karigars.find((k) => k.id === karigarId)
  const order = orders.find((o) => o.no === plan?.orderNo)

  const back = () => {
    if (step === 0 || step === 3) navigate(paths.handover)
    else setStep((s) => s - 1)
  }

  return (
    <HandoverShell
      crumbs={[{ label: 'Gold handover', to: paths.handover }, { label: 'Give gold' }]}
      title="Give gold"
      lead="The karigar is identified by thumb, the weight comes from the scale, and his thumb signs it into the shared ledger."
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
            <ScanThumbStep
              candidates={candidates}
              initialKarigarId={karigarId}
              continueLabel="Next: order & terms"
              onIdentified={(id) => {
                if (id !== karigarId) setPlan(null)
                setKarigarId(id)
                setStep(1)
              }}
            />
          )}
          {step === 1 && karigar && (
            <OrderTermsStep
              karigar={karigar}
              initial={plan}
              onNext={(p) => {
                setPlan(p)
                startIssue(karigar.id, p.orderNo)
                updateIssue({ purity: p.terms.purity, wastagePct: Number(p.terms.wastage), due: fromIso(p.terms.due) })
                setStep(2)
              }}
            />
          )}
          {step === 2 && karigar && order && plan && (
            <WeighStep
              karigar={karigar}
              orderLabel={order.item ? `${order.no} · ${order.item}` : order.no}
              purity={plan.terms.purity}
              wastagePct={Number(plan.terms.wastage)}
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
                setPlan(null)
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

function OrderTermsStep({
  karigar,
  initial,
  onNext,
}: {
  karigar: Karigar
  initial: Plan | null
  onNext: (p: Plan) => void
}) {
  const orders = useAppStore((s) => s.orders)
  const createOrder = useAppStore((s) => s.createOrder)
  const awaiting = useMemo(() => ordersAwaitingGold(orders, karigar.id), [orders, karigar.id])
  const [orderNo, setOrderNo] = useState<string | null>(initial?.orderNo ?? awaiting[0]?.no ?? null)
  const [terms, setTerms] = useState<Terms>(initial?.terms ?? termsFor(awaiting[0]))
  const [adding, setAdding] = useState(awaiting.length === 0)
  const [item, setItem] = useState('')
  const [wedding, setWedding] = useState('')
  const order = orders.find((o) => o.no === orderNo)

  const pick = (o: Order) => {
    setOrderNo(o.no)
    setTerms(termsFor(o))
  }

  const wastage = Number(terms.wastage)
  const wastageError =
    !terms.wastage || Number.isNaN(wastage) || wastage < 0 || wastage > 10 ? 'Enter a wastage between 0 and 10 %' : null
  const due = terms.due ? fromIso(terms.due) : null
  const buffer = due && order?.wedding ? differenceInCalendarDays(order.wedding, due) : null
  const remindFrom = due ? addDays(due, -REMINDER_LEAD_DAYS) : null

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.25fr]">
      <Panel className="flex flex-col gap-4">
        <h2 className="font-heading text-[20px] font-bold">Order</h2>
        {awaiting.length === 0 && (
          <p className="text-[15px] text-muted">{endSentence(`No order is waiting for gold for ${karigar.name}`)}</p>
        )}
        <div role="radiogroup" aria-label="Order" className="flex flex-col gap-3">
          {awaiting.map((o) => {
            const on = o.no === orderNo
            return (
              <button
                key={o.no}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(o)}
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
                karigarId: karigar.id,
                item,
                wedding: wedding ? fromIso(wedding) : null,
                due: addDays(today(), 14),
              })
              pick(o)
              setAdding(false)
              setItem('')
              setWedding('')
            }}
          >
            <p className="text-[15px] font-semibold">{endSentence(`New order for ${karigar.name}`)}</p>
            <AuthTextField label="Item" placeholder="e.g. Necklace" value={item} onChange={(e) => setItem(e.target.value)} autoFocus />
            <AuthTextField
              label="Customer wedding date (optional)"
              type="date"
              min={iso(today())}
              value={wedding}
              onChange={(e) => setWedding(e.target.value)}
            />
            <div className="flex gap-3">
              {awaiting.length > 0 && <SecondaryButton label="Cancel" onClick={() => setAdding(false)} />}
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

      <Panel className={cn('flex flex-col gap-7', !order && 'pointer-events-none opacity-50')}>
        <h2 className="font-heading text-[20px] font-bold">Terms{order ? ` · ${order.no}` : ''}</h2>
        <FieldShell label="Purity">
          <div role="radiogroup" aria-label="Purity" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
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
        <div
          className={cn(
            'flex flex-col gap-1.5 rounded-[16px] border p-4 text-[15px]',
            buffer !== null && buffer <= 0 ? 'border-danger-border bg-danger-tint' : 'border-primary-border bg-primary-tint',
          )}
        >
          {!wastageError && <p className="tabular-nums">Allowed loss: up to {percent(wastage)} of the gold given.</p>}
          {buffer !== null && order?.wedding && (
            <p className={cn(buffer <= 0 && 'font-semibold text-danger')}>
              {buffer > 0
                ? `Due ${buffer} ${buffer === 1 ? 'day' : 'days'} before the wedding (${shortDate(order.wedding)}).`
                : `No buffer: the wedding is on ${shortDate(order.wedding)}.`}
            </p>
          )}
          {due && remindFrom && (
            <p className="text-muted">
              Due {longDate(due)}. The agent will remind him from {shortDate(remindFrom)}.
            </p>
          )}
        </div>
      </Panel>

      <div className="lg:col-span-2">
        <Actions note={order ? `${karigar.name} · ${order.no}` : 'Pick or create an order'}>
          <PrimaryButton
            size="lg"
            label="Send to counter box"
            disabled={!order || !!wastageError || !terms.due}
            onClick={() => order && onNext({ orderNo: order.no, terms })}
          />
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
        <div className="flex items-center justify-between gap-3">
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
        <h2 className="font-heading text-[20px] font-bold">Sign the weight</h2>
        <ThumbPanel
          state={thumb}
          karigarName={first}
          titles={{ waiting: `${first}, sign the weight with your thumb`, matched: `Signed by ${first}'s thumb` }}
          messages={{ waiting: 'Box screen shows the same weight' }}
        />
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
        <Row label="Signed by" value={`Thumbprint · ${time24(result.at)}`} />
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
