import { useLocation } from 'react-router-dom'

import { useAppStore } from '../data/store'
import type { DemoReturn } from '../data/services/scale'
import { cn } from '../lib/cn'

const options: Array<{ value: DemoReturn; label: string }> = [
  { value: 'clean', label: 'Within limit' },
  { value: 'over', label: 'Over limit' },
]

/**
 * Demo only, in the empty margin of wide screens: chooses what the simulated scale returns
 * while receiving a piece, so both check results can be shown.
 */
export function DemoControls() {
  const onReceive = useLocation().pathname.startsWith('/app/receive')
  const value = useAppStore((s) => s.demoReturn)
  const setValue = useAppStore((s) => s.setDemoReturn)
  if (!onReceive) return null

  return (
    <div
      role="group"
      aria-label="Simulated scale"
      className="fixed right-6 bottom-6 z-20 hidden flex-col gap-2 rounded-card border border-line bg-surface p-3 shadow-soft xl:flex"
    >
      <p className="text-[12px] font-semibold text-muted">Simulated scale · returned weight</p>
      <div className="flex gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => setValue(o.value)}
            className={cn(
              'rounded-full px-3 py-[7px] text-[13px] font-semibold transition-colors duration-150',
              value === o.value
                ? o.value === 'over'
                  ? 'bg-danger text-on-dark'
                  : 'bg-primary text-on-dark'
                : 'bg-neutral-tint text-ink hover:bg-line',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
