import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { orderPaths } from '../../app/paths'
import { BottomNav } from '../../components/BottomNav'
import { OrderCard, type OrderCardAside } from '../../components/OrderCard'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import type { Order } from '../../data/models'
import { isDueSoon, ordersByRisk, orderTitle, type OrderHealth } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { shortDate } from '../../lib/format'

type Filter = 'all' | 'atRisk' | 'dueSoon'

const asideTone: Record<OrderHealth['kind'], OrderCardAside> = {
  atRisk: 'danger',
  overdue: 'danger',
  dueSoon: 'gold',
  onTime: 'success',
  returned: 'muted',
}

function subtitle(o: Order, h: OrderHealth, karigar: string): string {
  if (h.kind === 'returned') return `${karigar} · ${o.flaggedExtraGrams ? 'check flagged' : 'closed cleanly'}`
  if (h.kind === 'atRisk' && o.wedding) return `${karigar} · due ${shortDate(o.due)} · wedding ${shortDate(o.wedding)}`
  return `${karigar} · due ${shortDate(o.due)}`
}

/** Orders — every job with its status, riskiest first. */
export function Screen31OrdersList() {
  const navigate = useNavigate()
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const [filter, setFilter] = useState<Filter>('all')

  const all = useMemo(() => ordersByRisk(orders, today()), [orders])
  const lists: Record<Filter, typeof all> = useMemo(
    () => ({
      all,
      atRisk: all.filter((x) => x.health.kind === 'atRisk'),
      dueSoon: all.filter((x) => isDueSoon(x.order, today())),
    }),
    [all],
  )
  const name = (id: string) => karigars.find((k) => k.id === id)?.name ?? ''

  const chips: Array<{ key: Filter; label: string; idle: string }> = [
    { key: 'all', label: `All ${lists.all.length}`, idle: 'bg-neutral-tint text-ink' },
    { key: 'atRisk', label: `At risk ${lists.atRisk.length}`, idle: 'bg-danger-tint text-danger' },
    { key: 'dueSoon', label: `Due soon ${lists.dueSoon.length}`, idle: 'bg-neutral-tint text-ink' },
  ]

  return (
    <Screen>
      <ScreenBar>Orders</ScreenBar>
      <ScreenBody>
        <div role="group" aria-label="Filter orders" className="flex gap-1.5 text-[13px] font-semibold">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={filter === c.key}
              onClick={() => setFilter(c.key)}
              className={cn(
                'rounded-full px-3 py-[7px] tabular-nums transition-colors duration-150',
                filter === c.key ? 'bg-primary text-on-dark' : c.idle,
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        {lists[filter].map(({ order, health }) => (
          <OrderCard
            key={order.no}
            title={orderTitle(order)}
            aside={health.label}
            asideTone={asideTone[health.kind]}
            subtitle={subtitle(order, health, name(order.karigarId))}
            danger={health.kind === 'atRisk'}
            onClick={() => navigate(orderPaths.detail(order.no))}
          />
        ))}
        {lists[filter].length === 0 && <p className="text-[13px] text-muted">No orders here right now.</p>}

        <Spacer />
        <BottomNav />
      </ScreenBody>
    </Screen>
  )
}
