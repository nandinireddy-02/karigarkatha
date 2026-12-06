import { ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { orderPaths } from '../app/paths'
import type { Order } from '../data/models'
import { isDueSoon, isOpen, ordersByRisk, orderTitle, type OrderHealth } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { SectionFrame } from '../home/SectionPage'
import { cn } from '../lib/cn'
import { dueInLabel, shortDate } from '../lib/format'

type Filter = 'all' | 'atRisk' | 'dueSoon'

const cols = 'md:grid md:grid-cols-[minmax(0,1fr)_170px_110px_150px_20px] md:items-center md:gap-5'

const dot: Record<OrderHealth['kind'], string> = {
  atRisk: 'bg-danger',
  overdue: 'bg-danger',
  dueSoon: 'bg-gold',
  onTime: 'bg-success',
  returned: 'bg-line',
}
const statusText: Record<OrderHealth['kind'], string> = {
  atRisk: 'text-danger',
  overdue: 'text-danger',
  dueSoon: 'text-gold-text',
  onTime: 'text-ink',
  returned: 'text-muted',
}

/** Deadlines — open orders, riskiest first, with filters; returned jobs folded away at the bottom. */
export function DeadlinesPage() {
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const [filter, setFilter] = useState<Filter>('all')
  const [showReturned, setShowReturned] = useState(false)

  const all = useMemo(() => ordersByRisk(orders, today()), [orders])
  const open = all.filter((x) => isOpen(x.order))
  const returned = all.filter((x) => !isOpen(x.order))
  const lists: Record<Filter, typeof all> = {
    all: open,
    atRisk: open.filter((x) => x.health.kind === 'atRisk'),
    dueSoon: open.filter((x) => isDueSoon(x.order, today())),
  }
  const name = (id: string) => karigars.find((k) => k.id === id)?.name ?? ''
  const filters: Array<{ key: Filter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'atRisk', label: 'At risk' },
    { key: 'dueSoon', label: 'Due soon' },
  ]
  const rows = lists[filter]

  return (
    <SectionFrame id="deadlines">
      <section className="flex flex-col gap-4">
        <div role="group" aria-label="Filter orders" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors',
                filter === f.key
                  ? 'border-[#18181B] bg-[#18181B] !text-white'
                  : 'border-[#E4E4E7] bg-white text-[#18181B] hover:bg-[#F4F4F5]',
              )}
            >
              {f.label}
              <span className={cn('tabular-nums', filter === f.key ? 'text-white/80' : 'text-[#71717A]')}>{lists[f.key].length}</span>
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white">
          <div className={cn(cols, 'hidden border-b border-[#E4E4E7] bg-[#FAFAFA] px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]')}>
            <span>Order</span>
            <span>Due</span>
            <span>Wedding</span>
            <span>Status</span>
            <span />
          </div>
          <ul>
            {rows.map(({ order, health }) => (
              <OrderRow key={order.no} order={order} health={health} karigar={name(order.karigarId)} />
            ))}
          </ul>
          {rows.length === 0 && <p className="px-6 py-10 text-center text-[15px] text-muted">No orders here right now.</p>}
        </div>

        {filter === 'all' && returned.length > 0 && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              aria-expanded={showReturned}
              onClick={() => setShowReturned((v) => !v)}
              className="w-fit text-[14px] font-semibold text-primary hover:text-primary-dark"
            >
              {showReturned ? 'Hide returned orders' : `Show returned orders (${returned.length})`}
            </button>
            {showReturned && (
              <ul className="overflow-hidden rounded-[20px] border border-line bg-surface">
                {returned.map(({ order, health }) => (
                  <OrderRow key={order.no} order={order} health={health} karigar={name(order.karigarId)} />
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </SectionFrame>
  )
}

function OrderRow({ order, health, karigar }: { order: Order; health: OrderHealth; karigar: string }) {
  const returned = health.kind === 'returned'
  const status = returned ? (order.flaggedExtraGrams ? 'Returned · flagged' : 'Returned') : health.label
  const due = returned ? shortDate(order.due) : `${shortDate(order.due)} · ${dueInLabel(order.due, today()).toLowerCase()}`

  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        to={orderPaths.detail(order.no)}
        className={cn(cols, 'group flex items-center gap-4 px-5 py-4 text-ink no-underline transition-colors hover:bg-canvas hover:text-ink sm:px-6')}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn('font-semibold', returned && 'text-muted')}>{orderTitle(order)}</span>
          <span className="text-[13px] text-muted">{karigar}</span>
          {/* compact facts on phones */}
          <span className="mt-1 text-[13px] text-muted tabular-nums md:hidden">
            Due {due}
            {order.wedding ? ` · wedding ${shortDate(order.wedding)}` : ''}
          </span>
        </span>
        <span className="hidden text-[14px] tabular-nums md:block">{due}</span>
        <span className="hidden text-[14px] tabular-nums md:block">
          {order.wedding ? shortDate(order.wedding) : <span className="text-muted">—</span>}
        </span>
        <span
          className={cn(
            'flex shrink-0 items-center gap-2 text-[14px] font-semibold',
            order.flaggedExtraGrams ? 'text-danger' : statusText[health.kind],
          )}
        >
          <span aria-hidden="true" className={cn('size-2 rounded-full', order.flaggedExtraGrams ? 'bg-danger' : dot[health.kind])} />
          {status}
        </span>
        <ChevronRight className="hidden size-5 text-muted transition-transform group-hover:translate-x-0.5 md:block" aria-hidden="true" />
      </Link>
    </li>
  )
}
