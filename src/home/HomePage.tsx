import { format } from 'date-fns'
import { motion } from 'framer-motion'
import { ArrowRight, PhoneCall, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { appWrap, AppTopBar } from '../app/AppTopBar'
import { paths } from '../app/paths'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { useCountUp } from '../landing/hooks'
import { cn } from '../lib/cn'
import { greeting } from '../lib/format'
import { timing } from '../theme/tokens'
import { sections, useHomeStats, type Section, type SectionStat } from './sections'

/** Number that counts up to its live value (Indian digit grouping, fixed decimals). */
function LiveNumber({ value, decimals }: { value: number; decimals: number }) {
  const v = useCountUp(value, true, 1100)
  return (
    <>
      {v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </>
  )
}

/** Home — greeting, summary strip, and the four sections of the shop. */
export function HomePage() {
  const owner = useAppStore((s) => s.shop.owner)
  const [hello] = useState(() => greeting(new Date()))
  const stats = useHomeStats()
  const first = owner?.name.split(' ')[0]

  const strip = [
    { label: 'Gold out with karigars', node: <><LiveNumber value={stats.totalGrams} decimals={3} /> g</> },
    { label: 'Orders due this week', node: <LiveNumber value={stats.dueThisWeek} decimals={0} /> },
    { label: 'Alerts', node: <LiveNumber value={stats.alerts} decimals={0} />, danger: stats.alerts > 0 },
  ]

  return (
    <div className="min-h-full bg-canvas font-body text-[16px] [line-height:normal] text-ink">
      <AppTopBar />
      <main className={cn(appWrap, 'flex flex-col gap-8 py-10 lg:py-14')}>
        <motion.div
          className="flex flex-col gap-2"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: timing.easeEmphasized }}
        >
          <p className="text-[14px] font-medium text-muted">{format(today(), 'EEEE, d MMMM')}</p>
          <h1 className="font-heading text-[clamp(30px,3.6vw,46px)] leading-[1.05] font-bold tracking-[-0.02em]">
            {hello}
            {first ? `, ${first}` : ''}
          </h1>
        </motion.div>

        <motion.section
          aria-label="Today at a glance"
          className="grid divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: timing.easeEmphasized }}
        >
          {strip.map((s) => (
            <div key={s.label} className="flex flex-col gap-1.5 px-6 py-5">
              <p className="text-[13px] font-medium text-muted">{s.label}</p>
              <p className={cn('font-heading text-[28px] font-bold tabular-nums', s.danger ? 'text-danger' : 'text-ink')}>{s.node}</p>
            </div>
          ))}
        </motion.section>

        <section aria-label="Voice AI Agent" className="flex flex-col justify-between gap-4 rounded-[20px] border border-primary/25 bg-surface p-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-primary text-gold-bright">
              <PhoneCall className="size-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[18px] font-bold">KarigarKhata Voice AI Agent</h2>
                <span className="rounded-full bg-primary-tint px-2.5 py-0.5 text-[11px] font-bold text-primary">
                  Live SIP 1002
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-muted">
                Call karigars directly with live gold ledger context, view real-time transcripts, and review call history.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={paths.ownerProfile}
              className="inline-flex items-center gap-1.5 rounded-chip border border-line bg-canvas px-4 py-2.5 text-[13px] font-semibold text-ink no-underline hover:bg-ground"
            >
              <ShieldCheck className="size-4 text-primary" /> Super Admin
            </Link>
            <Link
              to={paths.voiceAi}
              className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-dark no-underline hover:bg-primary-dark"
            >
              Open Voice AI Console <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>

        <section aria-label="Sections" className="grid gap-5 md:grid-cols-2">
          {sections.map((s, i) => (
            <Tile key={s.id} section={s} stat={stats.tiles[s.id]} index={i} featured={i === 0} />
          ))}
        </section>
      </main>
    </div>
  )
}

function Tile({ section, stat, index, featured }: { section: Section; stat: SectionStat; index: number; featured: boolean }) {
  const Icon = section.icon
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.15 + index * 0.07, ease: timing.easeEmphasized }}
      whileHover={{ y: -4 }}
      className="group"
    >
      <Link
        to={section.path}
        className={cn(
          'flex h-full min-h-[240px] flex-col justify-between gap-8 rounded-[24px] border p-7 no-underline transition-shadow duration-300 group-hover:shadow-mock sm:p-8',
          featured ? 'border-primary bg-primary text-on-dark hover:text-on-dark' : 'border-line bg-surface text-ink hover:text-ink',
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <span
            className={cn(
              'flex size-14 items-center justify-center rounded-[16px] transition-transform duration-300 group-hover:scale-110',
              featured ? 'bg-primary-dark text-gold-bright' : 'bg-primary-tint text-primary',
            )}
          >
            <Icon className="size-7" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span
            className={cn(
              'flex size-10 items-center justify-center rounded-full transition-all duration-300 group-hover:translate-x-1',
              featured ? 'bg-primary-dark text-on-dark' : 'bg-canvas text-ink',
            )}
          >
            <ArrowRight className="size-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="font-heading text-[26px] font-bold tracking-[-0.01em]">{section.title}</h2>
            <p className={cn('mt-1.5 max-w-[420px] text-[15px] leading-[1.5]', featured ? 'text-on-primary-soft' : 'text-muted')}>
              {section.description}
            </p>
          </div>
          <p className="flex flex-wrap items-baseline gap-x-2.5">
            <span
              className={cn(
                'font-heading text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums',
                featured ? 'text-gold-bright' : 'text-primary',
              )}
            >
              <LiveNumber value={stat.value} decimals={stat.decimals} />
              {stat.unit && <span className="text-[24px]"> {stat.unit}</span>}
            </span>
            <span className={cn('text-[14px]', featured ? 'text-on-primary-soft' : 'text-muted')}>{stat.caption}</span>
          </p>
        </div>
      </Link>
    </motion.div>
  )
}
