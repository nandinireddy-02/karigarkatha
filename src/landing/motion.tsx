import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

import { timing } from '../theme/tokens'

/** Fades and lifts its content in once, when it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.7, ease: timing.easeEmphasized, delay }}
    >
      {children}
    </motion.div>
  )
}
