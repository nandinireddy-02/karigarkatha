import { useEffect, useState } from 'react'

/**
 * Simulated counter-box scale (SPEC: weights come from the scale, simulated
 * for now). Overshoots, jitters, then settles on `target` like a real scale.
 * Returns the current reading in grams; 0 until `start` is true.
 */
export function useSimulatedScale(target: number, start = true): number {
  const [reading, setReading] = useState(0)

  useEffect(() => {
    if (!start) return
    const steps = [0.43, 0.82, 1.0032, 0.9992, 1.00004, 1].map((f) => Math.round(target * f * 1000) / 1000)
    const timers = steps.map((v, i) => window.setTimeout(() => setReading(v), 700 + i * 230))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [target, start])

  return start ? reading : 0
}

export type DemoReturn = 'clean' | 'over'

/**
 * What the simulated scale shows when a piece comes back (demo only).
 * SPEC example for 50.000 g at 2%: clean → 48.200 piece + 0.900 scrap (loss 0.900);
 * over the limit → 48.500 g back in total (loss 1.500, 0.500 over).
 * Scaled to the job's given weight and wastage.
 */
export function demoReturnWeights(given: number, wastagePct: number | null, outcome: DemoReturn) {
  const r = (g: number) => Math.round(g * 1000) / 1000
  const scrap = r(given * 0.018)
  const allowed = (given * (wastagePct ?? 0)) / 100
  const loss = outcome === 'clean' ? allowed * 0.9 : allowed + given * 0.01
  return { piece: r(given - scrap - loss), scrap }
}
