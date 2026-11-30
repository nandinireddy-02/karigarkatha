import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'

import { authInput } from '../auth/fields'
import { CheckGlyph, FingerprintGlyph } from '../components/icons'
import { KarigarAvatar } from '../components/KarigarCard'
import { PrimaryButton } from '../components/PrimaryButton'
import { channelLabels } from '../data/mock/demoData'
import type { Karigar } from '../data/models'
import { balanceOf, firstName } from '../data/selectors'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'
import { Actions, Panel } from './Shell'

type Phase = 'waiting' | 'scanning' | 'matched'

/**
 * First step of every handover: the karigar puts his thumb on the counter box and is identified.
 * The match is simulated: each scan identifies the next of `candidates` (best match first).
 * "Thumb not working? Select manually" opens the karigar grid instead.
 */
export function ScanThumbStep({
  candidates,
  initialKarigarId,
  continueLabel,
  onIdentified,
}: {
  candidates: Karigar[]
  initialKarigarId?: string | null
  continueLabel: string
  onIdentified: (karigarId: string) => void
}) {
  const [manual, setManual] = useState(false)
  const [scan, setScan] = useState(0)
  const [phase, setPhase] = useState<Phase>('waiting')
  const start = Math.max(0, candidates.findIndex((k) => k.id === initialKarigarId))
  const karigar = candidates.length ? candidates[(start + scan) % candidates.length] : undefined

  // Simulated counter box: thumb placed → read → matched.
  useEffect(() => {
    if (manual || !karigar) return
    const t1 = window.setTimeout(() => setPhase('scanning'), 1500)
    const t2 = window.setTimeout(() => setPhase('matched'), 3000)
    return () => [t1, t2].forEach((t) => window.clearTimeout(t))
  }, [scan, manual, karigar])

  const rescan = () => {
    setPhase('waiting')
    setScan((n) => n + 1)
  }

  if (manual) {
    return (
      <ManualPick
        initialKarigarId={karigar?.id}
        continueLabel={continueLabel}
        onPick={onIdentified}
        onScan={() => {
          setManual(false)
          setPhase('waiting')
        }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <section
          aria-live="polite"
          className="flex min-h-[380px] flex-col items-center justify-center gap-6 rounded-[24px] bg-device p-8 text-center text-on-dark"
        >
          <BigFingerprint phase={phase} />
          <div className="flex flex-col gap-1.5">
            <p className="font-heading text-[24px] font-bold">
              {phase === 'waiting' ? 'Place thumb on the counter box' : phase === 'scanning' ? 'Reading thumbprint…' : 'Thumb matched'}
            </p>
            <p className="text-[14px] text-on-dark-soft">
              {phase === 'matched' ? 'Identified from the prints stored on the box' : 'Prints are matched on the box and never leave the shop'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setManual(true)}
            className="text-[14px] font-semibold text-gold-bright underline-offset-4 hover:underline"
          >
            Thumb not working? Select manually
          </button>
        </section>

        <Panel className="flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {phase === 'matched' && karigar ? (
              <motion.div
                key={`${karigar.id}-${scan}`}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: timing.easeEmphasized }}
              >
                <KarigarIdentity karigar={karigar} />
              </motion.div>
            ) : (
              <motion.p
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-center text-[15px] text-muted"
              >
                The karigar appears here once his thumb matches.
              </motion.p>
            )}
          </AnimatePresence>
        </Panel>
      </div>

      <Actions
        note={
          phase === 'matched' && karigar ? (
            <button type="button" onClick={rescan} className="font-semibold text-primary hover:text-primary-dark">
              Not {firstName(karigar)}? Scan again
            </button>
          ) : undefined
        }
      >
        <PrimaryButton
          size="lg"
          label={continueLabel}
          disabled={phase !== 'matched' || !karigar}
          onClick={() => karigar && onIdentified(karigar.id)}
        />
      </Actions>
    </div>
  )
}

function BigFingerprint({ phase }: { phase: Phase }) {
  const matched = phase === 'matched'
  return (
    <div className="relative flex size-[168px] items-center justify-center" aria-hidden="true">
      {/* soft rings while waiting */}
      {phase === 'waiting' &&
        [0, 1].map((i) => (
          <motion.span
            key={i}
            className="absolute inset-0 rounded-[40px] border-2 border-gold-bright/40"
            initial={{ scale: 0.8, opacity: 0.7 }}
            animate={{ scale: 1.25, opacity: 0 }}
            transition={{ duration: 2, repeat: Infinity, delay: i, ease: 'easeOut' }}
          />
        ))}
      <motion.span
        className={cn(
          'relative flex size-[136px] items-center justify-center overflow-hidden rounded-[36px] transition-colors duration-500',
          matched ? 'bg-success text-on-dark' : 'bg-device-pad text-gold-bright',
        )}
        animate={matched ? { scale: [1, 1.08, 1] } : { scale: 1 }}
        transition={{ duration: 0.45 }}
      >
        {matched ? <CheckGlyph size={64} /> : <FingerprintGlyph size={80} />}
        {phase === 'scanning' && (
          <motion.span
            className="absolute inset-x-4 top-0 h-1 rounded-full bg-gold-bright shadow-[0_0_14px_var(--color-gold-bright)]"
            animate={{ y: [8, 124, 8] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
      </motion.span>
    </div>
  )
}

/** Name, balance, language and channel of the identified karigar. */
export function KarigarIdentity({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const open = orders.filter((o) => o.karigarId === karigar.id && o.status === 'inProgress').length
  const facts = [
    { label: 'Gold with him', value: grams(balanceOf(ledger, karigar.id)) },
    { label: 'Language', value: karigar.language ?? 'Not set' },
    { label: 'Reach him by', value: channelLabels[karigar.channel] },
    { label: 'Open jobs', value: String(open) },
  ]
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <span className="scale-125">
          <KarigarAvatar name={karigar.name} selected />
        </span>
        <div>
          <p className="text-[13px] font-semibold text-success">Identified by thumb</p>
          <p className="font-heading text-[26px] font-bold">{karigar.name}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {facts.map((f) => (
          <div key={f.label} className="rounded-[14px] bg-canvas px-4 py-3">
            <dt className="text-[12px] font-medium text-muted">{f.label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function ManualPick({
  initialKarigarId,
  continueLabel,
  onPick,
  onScan,
}: {
  initialKarigarId?: string
  continueLabel: string
  onPick: (id: string) => void
  onScan: () => void
}) {
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(initialKarigarId ?? karigars[0]?.id)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? karigars.filter((k) => k.name.toLowerCase().includes(q)) : karigars
  }, [karigars, query])

  return (
    <div className="flex flex-col gap-5">
      <Panel className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold">Select the karigar</h2>
          <input
            type="search"
            aria-label="Search karigars"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={cn(authInput, 'max-w-[240px] border-input-border py-2.5 text-[15px]')}
          />
        </div>
        <div role="radiogroup" aria-label="Karigar" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((k) => {
            const on = k.id === picked
            return (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(k.id)}
                className={cn(
                  'flex items-start gap-3 rounded-[16px] border p-4 text-left transition-all duration-150',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
                )}
              >
                <KarigarAvatar name={k.name} selected={on} />
                <span className="min-w-0">
                  <span className="block font-semibold">{k.name}</span>
                  <span className="block text-[13px] text-muted tabular-nums">{grams(balanceOf(ledger, k.id))}</span>
                  <span className="block text-[13px] text-muted">{k.language ?? channelLabels[k.channel]}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Panel>
      <Actions
        note={
          <button type="button" onClick={onScan} className="font-semibold text-primary hover:text-primary-dark">
            Scan thumb instead
          </button>
        }
      >
        <PrimaryButton size="lg" label={continueLabel} disabled={!picked} onClick={() => picked && onPick(picked)} />
      </Actions>
    </div>
  )
}
