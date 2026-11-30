import { useEffect, useRef, useState } from 'react'

import type { ThumbState } from '../components/ThumbPanel'

/**
 * Counter box (simulated): once `ready` (weight stable), the karigar's thumb is
 * read (scanning) and matched; `onMatched` runs once, then `done` turns true a moment later.
 */
export function useAutoThumb(ready: boolean, onMatched: () => void) {
  const [thumb, setThumb] = useState<ThumbState>('waiting')
  const [done, setDone] = useState(false)
  const fired = useRef(false)
  const cb = useRef(onMatched)
  useEffect(() => {
    cb.current = onMatched
  })

  useEffect(() => {
    if (!ready || fired.current) return
    const t1 = window.setTimeout(() => setThumb('scanning'), 1100)
    const t2 = window.setTimeout(() => {
      fired.current = true
      setThumb('matched')
      cb.current()
    }, 2500)
    return () => [t1, t2].forEach((t) => window.clearTimeout(t))
  }, [ready])

  // Hold the green "matched" state for a moment before moving on.
  useEffect(() => {
    if (thumb !== 'matched') return
    const t = window.setTimeout(() => setDone(true), 1000)
    return () => window.clearTimeout(t)
  }, [thumb])

  return { thumb, done }
}
