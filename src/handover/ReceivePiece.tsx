import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { LiveScalePanel } from '../components/LiveScalePanel'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { ThumbPanel } from '../components/ThumbPanel'
import type { Order, ReceiveResult } from '../data/models'
import { endSentence, grams, percent, shortDate } from '../lib/format'
import { firstName, givenFor, itemNoun, orderTitle, resultFromLedger } from '../data/selectors'
import { demoReturnWeights, useSimulatedScale, type DemoReturn } from '../data/services/scale'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'
import { CheckResult } from './CheckResult'
import { ScanThumbStep } from './ScanThumb'
import { Actions, HandoverShell, Panel, Row } from './Shell'
import { useAutoThumb } from './useAutoThumb'

const STEPS = ['Scan thumb', 'Open job', 'Weigh piece', 'Weigh scrap & thumb', 'Result'] as const
/** A job that already came back over the limit, to show a flagged result. */
const FLAGGED_EXAMPLE = '#A-109'

/** Receive piece: scan thumb → his open jobs → weigh piece → weigh scrap + thumb → automatic check. */
export function ReceivePiece() {
  const navigate = useNavigate()
  const startReceive = useAppStore((s) => s.startReceive)
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const [step, setStep] = useState(0)
  const [karigarId, setKarigarId] = useState<string | null>(null)
  // Simulated thumb match: karigars with an open job come first.
  const candidates = useMemo(() => {
    const busy = (id: string) => orders.some((o) => o.karigarId === id && o.status === 'inProgress')
    return [...karigars.filter((k) => busy(k.id)), ...karigars.filter((k) => !busy(k.id))]
  }, [karigars, orders])
  const [job, setJob] = useState<Order | null>(null)
  const [piece, setPiece] = useState(0)
  const [result, setResult] = useState<ReceiveResult | null>(null)
  const [example, setExample] = useState(false)

  const back = () => {
    if (example) setExample(false)
    else if (step === 0 || step === 4) navigate(paths.handover)
    else setStep((s) => s - 1)
  }
  const restart = () => {
    setResult(null)
    setJob(null)
    setExample(false)
    setKarigarId(null)
    setStep(0)
  }

  return (
    <HandoverShell
      crumbs={[{ label: 'Gold handover', to: paths.handover }, { label: 'Receive piece' }]}
      title={example ? `Check result · ${FLAGGED_EXAMPLE}` : 'Receive piece'}
      lead={
        example
          ? 'A job that already came back over its wastage limit, rebuilt from the shared ledger.'
          : 'Piece and scrap are weighed separately, confirmed by thumb, then checked against the agreed wastage.'
      }
      onBack={back}
      backLabel={example ? 'Back' : step === 0 || step === 4 ? 'Gold handover' : 'Back'}
      steps={example ? undefined : STEPS}
      current={step}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={example ? 'example' : step}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: timing.easeStandard }}
        >
          {example ? (
            <ExampleResult onDone={restart} />
          ) : (
            <>
              {step === 0 && (
                <ScanThumbStep
                  candidates={candidates}
                  initialKarigarId={karigarId}
                  continueLabel="Next: his open jobs"
                  onIdentified={(id) => {
                    setKarigarId(id)
                    setStep(1)
                  }}
                />
              )}
              {step === 1 && karigarId && (
                <PickStep
                  karigarId={karigarId}
                  onRescan={() => setStep(0)}
                  onShowExample={() => setExample(true)}
                  onNext={(o) => {
                    setJob(o)
                    startReceive(o.karigarId, o.no)
                    setStep(2)
                  }}
                />
              )}
              {step === 2 && job && (
                <PieceStep
                  job={job}
                  onNext={(g) => {
                    setPiece(g)
                    setStep(3)
                  }}
                />
              )}
              {step === 3 && job && (
                <ScrapStep
                  job={job}
                  piece={piece}
                  onDone={(r) => {
                    setResult(r)
                    setStep(4)
                  }}
                />
              )}
              {step === 4 && result && (
                <div className="flex flex-col gap-6">
                  <CheckResult result={result} />
                  <ResultActions onAnother={restart} />
                </div>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </HandoverShell>
  )
}

function ResultActions({ onAnother }: { onAnother: () => void }) {
  const navigate = useNavigate()
  return (
    <Actions>
      <SecondaryButton label="Home" onClick={() => navigate(paths.home)} />
      <SecondaryButton label="Gold handover" onClick={() => navigate(paths.handover)} />
      <PrimaryButton label="Receive another" onClick={onAnother} />
    </Actions>
  )
}

function ExampleResult({ onDone }: { onDone: () => void }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const result = useMemo(() => resultFromLedger(ledger, orders, FLAGGED_EXAMPLE), [ledger, orders])
  if (!result) return <p className="text-muted">{FLAGGED_EXAMPLE} has no return on record.</p>
  return (
    <div className="flex flex-col gap-6">
      <CheckResult result={result} />
      <ResultActions onAnother={onDone} />
    </div>
  )
}

const outcomes: Array<{ value: DemoReturn; label: string }> = [
  { value: 'clean', label: 'Within limit' },
  { value: 'over', label: 'Over limit' },
]

function PickStep({
  karigarId,
  onNext,
  onRescan,
  onShowExample,
}: {
  karigarId: string
  onNext: (o: Order) => void
  onRescan: () => void
  onShowExample: () => void
}) {
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const karigars = useAppStore((s) => s.karigars)
  const demoReturn = useAppStore((s) => s.demoReturn)
  const setDemoReturn = useAppStore((s) => s.setDemoReturn)
  const jobs = useMemo(() => orders.filter((o) => o.karigarId === karigarId && o.status === 'inProgress'), [orders, karigarId])
  const who = karigars.find((k) => k.id === karigarId)?.name ?? 'This karigar'
  const [picked, setPicked] = useState<string | null>(null)
  const chosen = jobs.find((o) => o.no === picked) ?? jobs[0]
  const name = (id: string) => karigars.find((k) => k.id === id)?.name ?? ''

  return (
    <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
      <Panel className="flex flex-col gap-4">
        <h2 className="font-heading text-[20px] font-bold">Open jobs · {who}</h2>
        {jobs.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-[15px] text-muted">{endSentence(`${who} has no open job right now`)}</p>
            <button type="button" onClick={onRescan} className="text-[15px] font-semibold text-primary hover:text-primary-dark">
              Scan another thumb
            </button>
          </div>
        )}
        <div role="radiogroup" aria-label="Open job" className="grid gap-3 sm:grid-cols-2">
          {jobs.map((o) => {
            const on = o.no === chosen?.no
            return (
              <button
                key={o.no}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(o.no)}
                className={cn(
                  'flex flex-col gap-1.5 rounded-[16px] border p-4 text-left transition-all duration-150',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{orderTitle(o)}</span>
                  {o.purity && <span className="shrink-0 text-[12px] text-muted">{o.purity}</span>}
                </span>
                <span className="text-[13px] text-muted tabular-nums">
                  {[
                    `Given ${grams(givenFor(ledger, o.no))}`,
                    o.wastagePct !== null && `wastage ${percent(o.wastagePct)}`,
                    `due ${shortDate(o.due)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            )
          })}
        </div>
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold">Simulated scale</h2>
          <p className="text-[14px] text-muted">Until the counter box is connected, choose what the scale returns.</p>
          <div role="radiogroup" aria-label="Simulated scale" className="grid grid-cols-2 gap-2">
            {outcomes.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={demoReturn === o.value}
                onClick={() => setDemoReturn(o.value)}
                className={cn(
                  'rounded-button border px-3 py-2.5 text-[14px] font-semibold transition-colors',
                  demoReturn === o.value
                    ? o.value === 'over'
                      ? 'border-danger bg-danger text-on-dark'
                      : 'border-primary bg-primary text-on-dark'
                    : 'border-input-border hover:bg-canvas',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Panel>
        <Panel className="flex flex-col gap-2 border-danger-border bg-danger-tint">
          <h2 className="text-[15px] font-semibold text-danger">See a flagged result</h2>
          <p className="text-[14px] text-muted">{FLAGGED_EXAMPLE} Bangles came back 0.500 g over the limit.</p>
          <button type="button" onClick={onShowExample} className="mt-1 w-fit text-[14px] font-semibold text-danger hover:underline">
            Open {FLAGGED_EXAMPLE} check →
          </button>
        </Panel>
      </div>

      <div className="lg:col-span-2">
        <Actions note={chosen ? `${chosen.no} · ${name(chosen.karigarId)}` : undefined}>
          <PrimaryButton size="lg" label="Weigh returned piece" disabled={!chosen} onClick={() => chosen && onNext(chosen)} />
        </Actions>
      </div>
    </div>
  )
}

function useJobWeights(job: Order) {
  const ledger = useAppStore((s) => s.ledger)
  const demoReturn = useAppStore((s) => s.demoReturn)
  const [given] = useState(() => givenFor(ledger, job.no))
  return { given, ...demoReturnWeights(given, job.wastagePct, demoReturn) }
}

function PieceStep({ job, onNext }: { job: Order; onNext: (piece: number) => void }) {
  const savePiece = useAppStore((s) => s.savePiece)
  const { given, piece } = useJobWeights(job)
  const reading = useSimulatedScale(piece)
  const [stable, setStable] = useState(false)
  const onStable = useCallback((s: boolean) => setStable(s), [])

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel className="flex flex-col gap-5">
          <h2 className="font-heading text-[20px] font-bold">Weigh the finished {itemNoun(job)}</h2>
          <LiveScalePanel grams={reading} onStableChange={onStable} />
        </Panel>
        <Panel className="flex flex-col justify-center">
          <div className="divide-y divide-line">
            <Row label="Gold given" value={grams(given)} />
            <Row label="Piece" value={grams(reading)} />
            <Row label="Still with karigar" value={grams(given - reading)} />
          </div>
          <p className="mt-4 text-[14px] text-muted">Running balance updates live as the scale settles.</p>
        </Panel>
      </div>
      <Actions>
        <PrimaryButton
          size="lg"
          label="Save & weigh scrap"
          disabled={!stable || reading <= 0}
          onClick={() => {
            savePiece(reading)
            onNext(reading)
          }}
        />
      </Actions>
    </div>
  )
}

function ScrapStep({ job, piece, onDone }: { job: Order; piece: number; onDone: (r: ReceiveResult) => void }) {
  const commitReceive = useAppStore((s) => s.commitReceive)
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === job.karigarId))
  const { scrap } = useJobWeights(job)
  const reading = useSimulatedScale(scrap)
  const [stable, setStable] = useState(false)
  const onStable = useCallback((s: boolean) => setStable(s), [])
  const [result, setResult] = useState<ReceiveResult | null>(null)
  const { thumb, done } = useAutoThumb(stable && (reading > 0 || scrap === 0), () => setResult(commitReceive(reading)))
  useEffect(() => {
    if (done && result) onDone(result)
  }, [done, result, onDone])
  const first = firstName(karigar)
  const both = `Piece ${grams(piece)} + scrap ${grams(reading)}`

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel className="flex flex-col gap-5">
        <h2 className="font-heading text-[20px] font-bold">Weigh the leftover scrap</h2>
        <LiveScalePanel grams={reading} onStableChange={onStable} />
      </Panel>
      <Panel className="flex flex-col gap-5">
        <h2 className="font-heading text-[20px] font-bold">Confirm on the counter box</h2>
        <ThumbPanel
          state={thumb}
          karigarName={first}
          titles={{ waiting: `${first}, confirm with your thumb` }}
          messages={{ waiting: both, scanning: both, matched: both }}
        />
        <p className="text-[14px] leading-[1.55] text-muted">
          One thumb confirms both weights. Then the system compares gold given, gold returned and the allowed wastage.
        </p>
      </Panel>
    </div>
  )
}
