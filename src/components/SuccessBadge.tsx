import { motion } from 'framer-motion'

import { timing } from '../theme/tokens'

/** Approved design: 64 successTint circle with a green tick — scales in, then the tick draws. */
export function SuccessBadge() {
  return (
    <motion.div
      className="flex size-16 items-center justify-center rounded-full bg-success-tint text-success"
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 18 }}
      role="img"
      aria-label="Done"
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <motion.path
          d="M5 12l5 5 9-10"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.2, duration: 0.4, ease: timing.easeStandard }}
        />
      </svg>
    </motion.div>
  )
}
