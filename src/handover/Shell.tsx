import { motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { appWrap, AppTopBar } from '../app/AppTopBar'
import { paths } from '../app/paths'
import { CheckGlyph } from '../components/icons'
import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'

type Crumb = { label: string; to?: string }

/** Page frame for the Gold handover section: top bar, Back + breadcrumb (Home always visible), title, optional stepper. */
export function HandoverShell({
  crumbs,
  title,
  lead,
  onBack,
  backLabel = 'Back',
  steps,
  current = 0,
  children,
}: {
  crumbs: Crumb[]
  title: string
  lead?: string
  onBack: () => void
  backLabel?: string
  steps?: readonly string[]
  current?: number
  children: ReactNode
}) {
  return (
    <div className="min-h-full bg-canvas font-body text-[16px] [line-height:normal] text-ink">
      <AppTopBar />
      <main className={cn(appWrap, 'flex flex-col gap-8 py-8 lg:py-12')}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-[14px] font-semibold text-ink transition-colors hover:bg-ground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" /> {backLabel}
          </button>
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[14px] text-muted">
            <Link to={paths.home} className="font-semibold text-primary no-underline hover:text-primary-dark">
              Home
            </Link>
            {crumbs.map((c) => (
              <span key={c.label} className="flex items-center gap-2">
                <span aria-hidden="true">/</span>
                {c.to ? (
                  <Link to={c.to} className="font-medium text-muted no-underline hover:text-ink">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="font-medium text-ink">
                    {c.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-[clamp(28px,3.2vw,42px)] leading-[1.08] font-bold tracking-[-0.02em]">{title}</h1>
          {lead && <p className="max-w-[640px] text-[16px] leading-[1.55] text-muted">{lead}</p>}
        </div>

        {steps && <Stepper steps={steps} current={current} />}
        {children}
      </main>
    </div>
  )
}

function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 sm:gap-3" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li key={s} aria-current={state === 'current' ? 'step' : undefined} className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <motion.span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold transition-colors duration-300',
                state === 'done' && 'bg-primary text-on-dark',
                state === 'current' && 'bg-primary text-gold-bright ring-4 ring-primary/15',
                state === 'todo' && 'border-2 border-line bg-surface text-muted',
              )}
              initial={false}
              animate={state === 'current' ? { scale: [0.9, 1] } : { scale: 1 }}
              transition={{ duration: 0.3, ease: timing.easeEmphasized }}
            >
              {state === 'done' ? <CheckGlyph size={15} /> : i + 1}
            </motion.span>
            <span className={cn('hidden text-[13px] leading-tight font-semibold md:block', state === 'todo' ? 'text-muted' : 'text-ink')}>
              {s}
            </span>
            {i < steps.length - 1 && (
              <span className="h-0.5 min-w-4 flex-1 overflow-hidden rounded-full bg-line">
                <motion.span
                  className="block h-full bg-primary"
                  initial={false}
                  animate={{ width: i < current ? '100%' : '0%' }}
                  transition={{ duration: 0.45, ease: timing.easeEmphasized }}
                />
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** White content card used by every step. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('rounded-[24px] border border-line bg-surface p-6 sm:p-8', className)}>{children}</section>
}

/** Bottom action row of a step. */
export function Actions({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-[14px] text-muted">{note}</div>
      <div className="flex flex-col gap-3 sm:min-w-[240px] sm:flex-row">{children}</div>
    </div>
  )
}

/** Label / value row (muted label, bold tabular value). */
export function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: 'success' | 'danger' }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 text-[15px]">
      <span className="text-muted">{label}</span>
      <b className={cn('text-right tabular-nums', tone === 'success' && 'text-success', tone === 'danger' && 'text-danger')}>{value}</b>
    </div>
  )
}
