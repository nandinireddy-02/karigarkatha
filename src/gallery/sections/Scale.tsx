import { useEffect, useRef, useState } from 'react'

import { LiveScalePanel } from '../../components/LiveScalePanel'
import { DemoPills, GallerySection, StateLabel } from '../Section'

type Target = 'gold' | 'piece' | 'scrap' | 'clear'
const targets: Record<Target, number> = { gold: 50, piece: 48.2, scrap: 0.9, clear: 0 }

export function Scale() {
  const [g, setG] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearInterval(timer.current), [])

  /** Mimics a real scale: overshoots, jitters, then settles on the target. */
  function simulate(target: number) {
    window.clearInterval(timer.current)
    const start = g
    const steps = [
      start + (target - start) * 0.45,
      start + (target - start) * 0.86,
      target * 1.0031,
      target * 0.9992,
      target + 0.002,
      target,
    ].map((v) => Math.max(0, Math.round(v * 1000) / 1000))
    let i = 0
    timer.current = window.setInterval(() => {
      if (i >= steps.length) return window.clearInterval(timer.current)
      setG(steps[i++])
    }, 220)
  }

  return (
    <GallerySection name="LiveScalePanel" usedIn="Weigh & confirm, Weigh piece, Scrap & thumb">
      <StateLabel>Live · try it — the stable dot appears about 1 s after the value settles</StateLabel>
      <LiveScalePanel grams={g} />
      <DemoPills<Target>
        options={[
          { value: 'gold', label: 'Place 50.000 g' },
          { value: 'piece', label: 'Piece 48.200 g' },
          { value: 'scrap', label: 'Scrap 0.900 g' },
          { value: 'clear', label: 'Clear' },
        ]}
        onChange={(t) => simulate(targets[t])}
      />
      <StateLabel>Forced: stable</StateLabel>
      <LiveScalePanel grams={48.2} stable />
      <StateLabel>Forced: still reading</StateLabel>
      <LiveScalePanel grams={31.874} stable={false} label="LIVE FROM SCALE · SCRAP" />
    </GallerySection>
  )
}
