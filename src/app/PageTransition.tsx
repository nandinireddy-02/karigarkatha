import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'

import { timing } from '../theme/tokens'

/**
 * Fade-through between routes (DESIGN.md: 250–300 ms): the old screen fades
 * out quickly, then the new one fades in while settling from 98.5 % scale.
 * Each screen is its own scroll container, so a new tab always starts at the top.
 */
export function PageTransition() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        className="absolute inset-0 overflow-y-auto overscroll-contain"
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: timing.easeStandard } }}
        exit={{ opacity: 0, transition: { duration: 0.09, ease: 'easeIn' } }}
      >
        <FrozenOutlet />
      </motion.div>
    </AnimatePresence>
  )
}

/** Keeps the outgoing screen on screen while it fades out (instead of swapping to the new one early). */
function FrozenOutlet() {
  const outlet = useOutlet()
  const [frozen] = useState(outlet)
  return frozen
}
