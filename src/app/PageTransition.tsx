import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'

import { timing } from '../theme/tokens'

/**
 * Fade-through between routes: in normal SaaSLayout flow, renders as a standard block
 * container; in full-screen flows (/setup, /view), fills the viewport.
 */
export function PageTransition({ fullScreen = false }: { fullScreen?: boolean }) {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        className={fullScreen ? 'absolute inset-0 overflow-y-auto overscroll-contain' : 'flex w-full flex-1 flex-col'}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: timing.easeStandard } }}
        exit={{ opacity: 0, transition: { duration: 0.08, ease: 'easeIn' } }}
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
