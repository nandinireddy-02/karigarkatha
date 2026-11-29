import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'

/** One component's block in the gallery. `usedIn` names screens, never screen ids. */
export function GallerySection({
  name,
  usedIn,
  wide = false,
  children,
}: {
  name: string
  usedIn: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <motion.section
      className={cn('w-full', wide ? 'col-span-full' : 'max-w-[420px]')}
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.3, ease: timing.easeStandard }}
    >
      <h2 className="type-title-20 text-ink">{name}</h2>
      <p className="mt-0.5 type-caption text-muted">Used in {usedIn}</p>
      <div className="mt-4 flex flex-col gap-card-gap">{children}</div>
    </motion.section>
  )
}

export function StateLabel({ children }: { children: ReactNode }) {
  return <p className="mt-2 -mb-1 type-label text-muted first:mt-0">{children}</p>
}

/** Small pill buttons that drive the interactive demos. */
export function DemoPills<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ value: T; label: string }>
  value?: T
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === undefined ? undefined : active}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-9 rounded-full border px-3.5 type-label font-semibold transition-colors',
              active
                ? 'border-primary bg-primary text-on-dark'
                : 'border-line bg-surface text-ink hover:border-primary/40',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
