import { motion } from 'framer-motion'
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { homeTotals } from '../data/selectors'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'
import { HandoverShell } from './Shell'

/** Gold handover — choose: give gold to a karigar, or receive a finished piece. */
export function HandoverHome() {
  const navigate = useNavigate()
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const totals = useMemo(() => homeTotals(karigars, ledger, orders), [karigars, ledger, orders])
  const waiting = orders.filter((o) => o.status === 'new').length
  const openJobs = orders.filter((o) => o.status === 'inProgress').length

  return (
    <HandoverShell
      crumbs={[{ label: 'Gold handover' }]}
      title="Gold handover"
      lead={`${grams(totals.totalGrams)} is out with karigars right now. Every handover is weighed by the scale and confirmed by thumb.`}
      onBack={() => navigate(paths.home)}
      backLabel="Home"
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Choice
          to={paths.handoverGive}
          icon={ArrowUpFromLine}
          title="Give gold"
          text="Hand gold to a karigar for an order. Agree purity, wastage and due date, then weigh and confirm by thumb."
          stat={`${waiting} ${waiting === 1 ? 'order' : 'orders'} waiting for gold`}
          featured
          index={0}
        />
        <Choice
          to={paths.handoverReceive}
          icon={ArrowDownToLine}
          title="Receive piece"
          text="Weigh the finished piece and leftover scrap. The wastage check closes the job or flags extra loss."
          stat={`${openJobs} open ${openJobs === 1 ? 'job' : 'jobs'} with karigars`}
          index={1}
        />
      </div>
    </HandoverShell>
  )
}

function Choice({
  to,
  icon: Icon,
  title,
  text,
  stat,
  featured = false,
  index,
}: {
  to: string
  icon: LucideIcon
  title: string
  text: string
  stat: string
  featured?: boolean
  index: number
}) {
  return (
    <motion.div
      className="group"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.06 * index, ease: timing.easeEmphasized }}
      whileHover={{ y: -4 }}
    >
      <Link
        to={to}
        className={cn(
          'flex h-full min-h-[300px] flex-col justify-between gap-10 rounded-[28px] border p-8 no-underline transition-shadow duration-300 group-hover:shadow-mock sm:p-10',
          featured ? 'border-primary bg-primary text-on-dark hover:text-on-dark' : 'border-line bg-surface text-ink hover:text-ink',
        )}
      >
        <div className="flex items-start justify-between">
          <span
            className={cn(
              'flex size-16 items-center justify-center rounded-[18px] transition-transform duration-300 group-hover:scale-110',
              featured ? 'bg-primary-dark text-gold-bright' : 'bg-primary-tint text-primary',
            )}
          >
            <Icon className="size-8" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span
            className={cn(
              'flex size-11 items-center justify-center rounded-full transition-transform duration-300 group-hover:translate-x-1',
              featured ? 'bg-primary-dark' : 'bg-canvas',
            )}
          >
            <ArrowRight className="size-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="font-heading text-[clamp(28px,2.8vw,36px)] font-bold tracking-[-0.02em]">{title}</h2>
          <p className={cn('max-w-[440px] text-[16px] leading-[1.55]', featured ? 'text-on-primary-soft' : 'text-muted')}>{text}</p>
          <p className={cn('text-[14px] font-semibold', featured ? 'text-gold-bright' : 'text-primary')}>{stat}</p>
        </div>
      </Link>
    </motion.div>
  )
}
