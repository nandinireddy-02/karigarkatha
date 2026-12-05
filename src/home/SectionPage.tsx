import { motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'

import { appWrap, AppTopBar } from '../app/AppTopBar'
import { paths } from '../app/paths'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'
import { sections, useHomeStats, type SectionId } from './sections'

/** Section page frame: top bar, "← Home", the section's header card, then the page content. */
export function SectionFrame({ id, children }: { id: SectionId; children: ReactNode }) {
  const section = sections.find((s) => s.id === id)
  const stats = useHomeStats()
  if (!section) return <Navigate to={paths.home} replace />
  const Icon = section.icon
  const stat = stats.tiles[id]

  return (
    <div className="min-h-full bg-canvas font-body text-[16px] [line-height:normal] text-ink">
      <AppTopBar />
      <main className={cn(appWrap, 'flex flex-col gap-8 py-10 lg:py-14')}>
        <Link to={paths.home} className="flex w-fit items-center gap-2 text-[15px] font-semibold text-primary no-underline hover:text-primary-dark">
          <ArrowLeft className="size-[18px]" aria-hidden="true" /> Home
        </Link>

        <motion.section
          className="flex flex-col gap-8 rounded-[24px] border border-line bg-surface p-8 sm:p-10 lg:flex-row lg:items-center lg:justify-between"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: timing.easeEmphasized }}
        >
          <div className="flex items-start gap-5">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-[18px] bg-primary text-gold-bright">
              <Icon className="size-8" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-2">
              <h1 className="font-heading text-[clamp(28px,3.2vw,40px)] leading-[1.1] font-bold tracking-[-0.02em]">{section.title}</h1>
              <p className="max-w-[520px] text-[16px] leading-[1.55] text-muted">{section.description}</p>
            </div>
          </div>
          <div className="shrink-0 lg:text-right">
            <p className="font-heading text-[40px] leading-none font-bold text-primary tabular-nums">
              {stat.unit === 'g' ? grams(stat.value) : stat.value}
            </p>
            <p className="mt-1.5 text-[14px] text-muted">{stat.caption}</p>
          </div>
        </motion.section>

        {children}
      </main>
    </div>
  )
}
