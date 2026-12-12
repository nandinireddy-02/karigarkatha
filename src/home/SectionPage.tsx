import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { grams } from '../lib/format'
import { sections, useHomeStats, type SectionId } from './sections'

/** Section page frame: VoicePulse-style header card + page content. */
export function SectionFrame({ id, children }: { id: SectionId; children: ReactNode }) {
  const section = sections.find((s) => s.id === id)
  const stats = useHomeStats()
  if (!section) return <Navigate to={paths.home} replace />
  const Icon = section.icon
  const stat = stats.tiles[id]

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-6 rounded-2xl border border-[#E4E4E7] bg-white p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-on-dark">
            <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-[22px] font-bold tracking-tight text-[#18181B]">{section.title}</h2>
            <p className="mt-0.5 max-w-[540px] text-[13px] text-[#71717A]">{section.description}</p>
          </div>
        </div>
        <div className="shrink-0 lg:text-right">
          <p className="font-heading text-[32px] leading-none font-bold text-[#B45309] tabular-nums">
            {stat.unit === 'g' ? grams(stat.value) : stat.value}
          </p>
          <p className="mt-1 text-[12px] text-[#71717A]">{stat.caption}</p>
        </div>
      </section>

      {children}
    </div>
  )
}
