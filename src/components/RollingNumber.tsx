import { AnimatePresence, motion } from 'framer-motion'

import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

/**
 * Odometer-style number: every digit rolls vertically to its new value.
 *
 * Slots are keyed by position from the right, so "8.200" → "48.200" keeps
 * the fraction digits in place and the new leading digit fades in.
 * Use with a tabular-figures style so every digit has the same width.
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  const chars = value.split('')
  const n = chars.length

  return (
    <span className={cn('relative inline-flex', className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex">
        <AnimatePresence initial={false} mode="popLayout">
          {chars.map((ch, i) => {
            const fromRight = n - 1 - i
            const digit = /\d/.test(ch) ? Number(ch) : null
            return (
              <motion.span
                key={digit === null ? `s${fromRight}${ch}` : `d${fromRight}`}
                className="inline-block"
                initial={{ opacity: 0, y: '-35%' }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: timing.medium, ease: timing.easeStandard }}
              >
                {digit === null ? ch : <Digit digit={digit} fromRight={fromRight} />}
              </motion.span>
            )
          })}
        </AnimatePresence>
      </span>
    </span>
  )
}

function Digit({ digit, fromRight }: { digit: number; fromRight: number }) {
  return (
    <span className="relative inline-block h-[1.2em] overflow-hidden align-top">
      <motion.span
        className="flex flex-col"
        initial={false}
        animate={{ y: `${-digit * 10}%` }}
        // Lower-order digits travel a little longer — reads like a settling scale.
        transition={{ duration: 0.52 + 0.04 * Math.min(fromRight, 6), ease: timing.easeStandard }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1.2em] leading-[1.2em]">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  )
}
