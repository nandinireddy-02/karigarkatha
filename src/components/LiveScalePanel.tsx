import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

import { grams, gramsValue } from '../lib/format'
import { timing } from '../theme/tokens'
import { RollingNumber } from './RollingNumber'

type LiveScalePanelProps = {
  grams: number
  /** Leave undefined to detect automatically: stable once the value holds for ~1 s. */
  stable?: boolean
  label?: string
  onStableChange?: (stable: boolean) => void
}

/**
 * Approved design: ink panel, radius 16, padding 20, centred —
 * "LIVE FROM SCALE" 12px, the weight in 44px bold gold tabular digits
 * (rolling to each new value), then "● Stable reading" in liveGreen.
 */
export function LiveScalePanel({ grams: g, stable, label = 'LIVE FROM SCALE', onStableChange }: LiveScalePanelProps) {
  const valueKey = gramsValue(g)
  const [settledKey, setSettledKey] = useState<string | null>(null)

  useEffect(() => {
    if (stable !== undefined) return
    const t = window.setTimeout(() => setSettledKey(valueKey), timing.stableAfterMs)
    return () => window.clearTimeout(t)
  }, [valueKey, stable])

  const isStable = stable ?? settledKey === valueKey

  const lastReported = useRef<boolean | null>(null)
  useEffect(() => {
    if (lastReported.current === isStable) return
    lastReported.current = isStable
    onStableChange?.(isStable)
  }, [isStable, onStableChange])

  return (
    <section
      aria-label="Live scale reading"
      className="flex flex-col items-center gap-1 rounded-panel bg-ink p-5 text-on-dark"
    >
      <p className="text-[12px] text-ink-muted">{label}</p>
      <p className="flex items-baseline text-[44px] leading-[1.2] font-bold text-gold-bright tabular-nums">
        <RollingNumber value={valueKey} />
        <span>&nbsp;g</span>
      </p>
      <div className="relative h-[15px] w-full" aria-hidden="true">
        <AnimatePresence initial={false}>
          <motion.p
            key={isStable ? 'stable' : 'reading'}
            className={isStable ? 'absolute inset-x-0 text-center text-[12px] text-live-green' : 'absolute inset-x-0 text-center text-[12px] text-ink-muted'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: timing.medium }}
          >
            {isStable ? '● Stable reading' : 'Reading…'}
          </motion.p>
        </AnimatePresence>
      </div>
      {/* Announce only settled readings, not every jitter of the scale. */}
      <span className="sr-only" aria-live="polite">
        {isStable ? `Stable reading ${grams(g)}` : ''}
      </span>
    </section>
  )
}
