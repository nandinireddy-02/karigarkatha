import { useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

/** Counts from 0 to `target` (ease-out) once `start` is true. Instant under reduced motion. */
export function useCountUp(target: number, start: boolean, durationMs = 1600): number {
  const reduce = useReducedMotion()
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (!start || reduce) return
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / durationMs)
      setValue(target * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      // Back to 0 so a restart never flashes the old final value.
      requestAnimationFrame(() => setValue(0))
    }
  }, [start, target, durationMs, reduce])
  if (reduce) return start ? target : 0
  return start ? value : 0
}

/** True once the element has been on screen. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null)
  const seen = useInView(ref, { once: true, amount: 0.4 })
  return [ref, seen] as const
}
