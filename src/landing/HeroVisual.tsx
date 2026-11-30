import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'

import { CheckGlyph, FingerprintGlyph } from '../components/icons'
import { cn } from '../lib/cn'
import { useCountUp } from './hooks'

/**
 * The hero's story in one loop: gold on the scale (weight counts to 50.000 g),
 * the karigar's thumb turns green, and his WhatsApp receipt slides in.
 * Numbers follow LANDING.md's example (50 g of 22K at 2% wastage).
 */
type Phase = 'idle' | 'weighing' | 'stable' | 'thumb' | 'confirmed' | 'receipt'

const script: Array<[Phase, number]> = [
  ['idle', 700],
  ['weighing', 1900],
  ['stable', 700],
  ['thumb', 1000],
  ['confirmed', 700],
  ['receipt', 4200],
]

function usePhase(): Phase {
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)
  useEffect(() => {
    if (reduce) return
    const t = window.setTimeout(() => setI((n) => (n + 1) % script.length), script[i][1])
    return () => window.clearTimeout(t)
  }, [i, reduce])
  return reduce ? 'receipt' : script[i][0]
}

const after = (p: Phase, q: Phase) => script.findIndex((s) => s[0] === p) >= script.findIndex((s) => s[0] === q)

export function HeroVisual() {
  const phase = usePhase()
  const weighing = after(phase, 'weighing')
  const weight = useCountUp(50, weighing, 1700)
  const shown = weighing ? weight : 0
  const confirmed = after(phase, 'confirmed')
  const status = !weighing ? 'PLACE GOLD ON SCALE' : !after(phase, 'stable') ? 'READING…' : !after(phase, 'thumb') ? 'STABLE · PRESS THUMB' : !confirmed ? 'READING THUMB…' : 'THUMB OK ✓ PRINTING'

  return (
    // A fixed 560 × 500 stage, scaled down on smaller screens so nothing overlaps.
    <div className="relative mx-auto h-[275px] w-full max-w-[560px] sm:h-[425px] lg:h-[500px]" aria-hidden="true">
      <div className="absolute top-0 left-1/2 h-[500px] w-[560px] origin-top -translate-x-1/2 scale-[0.55] sm:scale-[0.85] lg:scale-100">
      {/* soft ground plate */}
      <div className="absolute inset-x-6 top-10 bottom-6 rounded-[40px] bg-ground" />

      {/* Counter box */}
      <div className="absolute top-20 left-4 flex w-[310px] flex-col gap-3.5 rounded-[24px] bg-device p-5 shadow-mock ">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-[0.1em] text-on-dark-soft">COUNTER BOX</p>
          <span className={cn('size-2 rounded-full', weighing ? 'bg-live-green' : 'bg-on-dark-soft/40')} />
        </div>
        <div className="flex flex-col gap-1 rounded-[10px] bg-oled p-4 font-mono text-oled-text">
          <p className="text-[11px]">SURESH D. · #A-121 · 22K</p>
          <p className="text-[38px] leading-[1.1] font-bold tabular-nums">{shown.toFixed(3)} g</p>
          <p className="text-[11px] whitespace-nowrap">{status}</p>
        </div>
        <div className="flex items-center gap-3">
          <motion.span
            className={cn(
              'relative flex size-[60px] shrink-0 items-center justify-center rounded-[14px] transition-colors duration-500',
              confirmed ? 'bg-success text-on-dark' : 'bg-device-pad text-gold-bright',
            )}
            animate={phase === 'thumb' ? { scale: [1, 1.06, 1] } : { scale: 1 }}
            transition={{ duration: 0.9, repeat: phase === 'thumb' ? Infinity : 0 }}
          >
            {confirmed ? <CheckGlyph size={30} /> : <FingerprintGlyph size={32} />}
          </motion.span>
          <div className="flex flex-1 flex-col gap-2">
            <span
              className={cn(
                'rounded-lg p-2 text-center text-[12px] font-bold text-on-dark transition-colors duration-500',
                confirmed ? 'bg-success' : 'bg-success/45',
              )}
            >
              CONFIRM
            </span>
            <span className="rounded-lg bg-device-pad p-2 text-center text-[12px] font-bold text-on-dark">CANCEL</span>
          </div>
        </div>
      </div>

      {/* Karigar's phone */}
      <div className="absolute top-0 right-2 w-[236px] overflow-hidden rounded-[32px] border-[7px] border-ink bg-surface shadow-mock">
        <div className="flex items-center gap-2 bg-whatsapp-header px-3.5 py-3 text-[13px] font-semibold text-on-dark">
          <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[10px]">KK</span>
          KarigarKhata
        </div>
        <div className="flex h-[340px] flex-col justify-end gap-2 bg-whatsapp-chat p-3">
          <AnimatePresence>
            {phase === 'receipt' && (
              <motion.div
                key="receipt"
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.3 } }}
                transition={{ duration: 0.55, ease: [0.2, 0, 0, 1] }}
                className="flex flex-col gap-2"
              >
                <div className="rounded-[12px] bg-surface p-3 text-[12px] leading-[1.45]">
                  <p className="font-semibold">Receipt · #A-121</p>
                  <p>
                    You received <b>50.000 g</b> (22K). Due 10 Dec. Balance: <b>82.450 g</b>
                  </p>
                  <p className="mt-1 text-right text-[10px] text-muted">in his own language</p>
                </div>
                <div className="rounded-[10px] bg-surface p-2 text-center text-[12px] font-semibold text-whatsapp-header">
                  Check my balance
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Floating proof chip */}
      <AnimatePresence>
        {confirmed && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="absolute bottom-0 left-16 flex items-center gap-2 rounded-full border border-success-border bg-surface px-4 py-2.5 text-[13px] font-semibold text-success shadow-soft"
          >
            <CheckGlyph size={16} /> Confirmed by both sides
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  )
}
