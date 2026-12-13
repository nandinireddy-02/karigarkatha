import { ChevronRight, Send, Sparkles, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { orderPaths } from '../app/paths'
import type { Karigar, Order } from '../data/models'
import { givenFor, isDueSoon, isOpen, ordersByRisk, orderTitle, type OrderHealth } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { SectionFrame } from '../home/SectionPage'
import { cn } from '../lib/cn'
import { dueInLabel, shortDate } from '../lib/format'
import { runOpsTask } from '../services/opsAgentApi'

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
  const ledger = useAppStore((s) => s.ledger)
  const shopName = useAppStore((s) => s.shop.name)
  const syncOrderProgressFromAI = useAppStore((s) => s.syncOrderProgressFromAI)
  const [filter, setFilter] = useState<Filter>('all')
  const [showReturned, setShowReturned] = useState(false)
  const [smsNotice, setSmsNotice] = useState<string | null>(null)
  const [busyOrder, setBusyOrder] = useState<string | null>(null)

  useEffect(() => {
    void syncOrderProgressFromAI()
  }, [syncOrderProgressFromAI])

  const all = useMemo(() => ordersByRisk(orders, today()), [orders])
  const open = all.filter((x) => isOpen(x.order))
  const returned = all.filter((x) => !isOpen(x.order))
  const lists: Record<Filter, typeof all> = {
    all: open,
    atRisk: open.filter((x) => x.health.kind === 'atRisk'),
    dueSoon: open.filter((x) => isDueSoon(x.order, today())),
  }
  const name = (id: string) => karigars.find((k) => k.id === id)?.name ?? ''
  const findKarigar = (id: string): Karigar | undefined => karigars.find((k) => k.id === id)

  async function triggerOrderSms(order: Order, mode: 'karigar_deadline_reminder' | 'customer_work_update' | 'sync_deadline_notify_both') {
    const k = findKarigar(order.karigarId)
    setBusyOrder(`${order.no}:${mode}`)
    setSmsNotice(null)
    try {
      const dueIso = order.due.toISOString().slice(0, 10)
      const res = await runOpsTask(mode, {
        order_no: order.no,
        item_name: order.item ?? 'Jewellery piece',
        gold_grams: givenFor(ledger, order.no),
        due_date: dueIso,
        wedding_date: order.wedding ? order.wedding.toISOString().slice(0, 10) : null,
        karigar_name: k?.name ?? 'Karigar',
        karigar_phone: k?.phone ?? null,
        karigar_language: k?.language ?? 'English',
        customer_name: order.customerName ?? 'Valued Customer',
        customer_phone: order.customerPhone ?? null,
        shop_name: shopName ?? 'KarigarKhata Jewellers',
        update_type: order.status === 'returned' ? 'ready_for_pickup' : 'deadline_update',
        send_real_sms: Boolean(mode === 'customer_work_update' ? order.customerPhone : k?.phone || order.customerPhone),
      })
      const label =
        mode === 'sync_deadline_notify_both'
          ? `Notified both for ${order.no}`
          : mode === 'karigar_deadline_reminder'
            ? `Karigar SMS prepared/sent for ${order.no} (${String((res.delivery as { status?: string })?.status ?? 'done')})`
            : `Customer SMS prepared/sent for ${order.no} (${String((res.delivery as { status?: string })?.status ?? 'done')})`
      setSmsNotice(label)
    } catch (err) {
      setSmsNotice(err instanceof Error ? err.message : 'SMS action failed')
    } finally {
      setBusyOrder(null)
    }
  }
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
                  ? 'border-primary bg-primary !text-white'
                  : 'border-line bg-surface text-ink hover:bg-canvas',
              )}
            >
              {f.label}
              <span className={cn('tabular-nums', filter === f.key ? 'text-white/80' : 'text-muted')}>{lists[f.key].length}</span>
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
          <div className={cn(cols, 'hidden border-b border-line bg-canvas px-6 py-3 text-[11px] font-medium uppercase tracking-[0.06em] text-muted')}>
            <span>Order</span>
            <span>Due</span>
            <span>Wedding</span>
            <span>Status</span>
            <span />
          </div>
          <ul>
            {rows.map(({ order, health }) => (
              <OrderRow
                key={order.no}
                order={order}
                health={health}
                karigar={name(order.karigarId)}
                busyOrder={busyOrder}
                onAction={(mode) => void triggerOrderSms(order, mode)}
              />
            ))}
          </ul>
          {rows.length === 0 && <p className="px-6 py-10 text-center text-[15px] text-muted">No orders here right now.</p>}
        </div>
        {smsNotice && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-emerald-800">
            {smsNotice}
          </p>
        )}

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

function OrderRow({
  order,
  health,
  karigar,
  busyOrder,
  onAction,
}: {
  order: Order
  health: OrderHealth
  karigar: string
  busyOrder?: string | null
  onAction?: (mode: 'karigar_deadline_reminder' | 'customer_work_update' | 'sync_deadline_notify_both') => void
}) {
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
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn('font-semibold', returned && 'text-muted')}>{orderTitle(order)}</span>
            {!returned && order.aiVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-semibold text-primary">
                <Sparkles className="size-3" aria-hidden="true" />
                {order.aiWorkStage
                  ? `${order.aiWorkStage}${order.aiCompletionPct != null ? ` · ${order.aiCompletionPct}%` : ''}`
                  : order.aiCompletionPct != null
                    ? `${order.aiCompletionPct}% · AI Verified`
                    : 'In Progress · AI Verified'}
              </span>
            )}
            {!returned && (order.aiDelayCount ?? 0) >= 2 && (
              <span className="inline-flex items-center rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger">
                Delay x{order.aiDelayCount}
              </span>
            )}
          </span>
          <span className="text-[13px] text-muted">
            {karigar}
            {!returned && order.aiPromisedDeadline ? ` · AI Ready: ${order.aiPromisedDeadline}` : ''}
          </span>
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
      {onAction && !returned && (
        <div className="flex flex-wrap gap-2 px-5 pb-3 sm:px-6">
          <button
            type="button"
            disabled={busyOrder !== null}
            onClick={() => onAction('karigar_deadline_reminder')}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <Send className="size-3" />
            Send Deadline SMS (Karigar)
          </button>
          <button
            type="button"
            disabled={busyOrder !== null}
            onClick={() => onAction('customer_work_update')}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <Send className="size-3" />
            Update Customer SMS
          </button>
          <button
            type="button"
            disabled={busyOrder !== null}
            onClick={() => onAction('sync_deadline_notify_both')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#143326]"
          >
            <Users className="size-3" />
            Notify Both
          </button>
        </div>
      )}
    </li>
  )
}
