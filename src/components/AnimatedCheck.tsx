import { motion } from 'framer-motion'

import { timing } from '../theme/tokens'

/**
 * Success badge: the circle scales in, then the tick is drawn.
 * Used by ThumbPanel (matched) and the success screens. Change `key` to replay.
 */
export function AnimatedCheck({ size = 44, label }: { size?: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 52 52"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="overflow-visible"
    >
      <motion.circle
        cx="26"
        cy="26"
        r="26"
        className="fill-success"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 340, damping: 19 }}
      />
      <motion.path
        d="M15.5 27 L23 34.5 L37 19.5"
        fill="none"
        className="stroke-on-dark"
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ delay: 0.22, duration: 0.38, ease: timing.easeStandard }}
      />
    </svg>
  )
}
