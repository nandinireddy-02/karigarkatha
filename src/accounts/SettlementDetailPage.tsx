import { ArrowLeft, CheckCircle2, Clock, Coins, PackageCheck } from 'lucide-react'
import { useMemo } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { paths } from '../app/paths'
import { KarigarAvatar } from '../components/KarigarCard'
import { balanceOf, monthStatement } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams, shortDate } from '../lib/format'
import { MonthBill } from '../people/KarigarProfile'

/** Dedicated Gold Settlement detail page for a single karigar: items & gold breakdown on the left, bill on the right. */
export function SettlementDetailPage() {
  const { karigarId = '' } = useParams()
  const decodedId = decodeURIComponent(karigarId)
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)

  const karigar = useMemo(
    () => karigars.find((k) => k.id === decodedId),
    [karigars, decodedId],
  )

  if (!karigar) return <Navigate to={paths.accounts} replace />

  const balance = balanceOf(ledger, karigar.id)
  const statement = monthStatement(ledger, orders, karigar.id, today())
  const karigarOrders = orders.filter((o) => o.karigarId === karigar.id)

  const orderRows = karigarOrders.map((o) => {
    const entries = ledger.filter((e) => e.karigarId === karigar.id && e.orderNo === o.no)
    const givenGrams = entries
      .filter((e) => e.kind === 'goldOut' || e.kind === 'correction')
      .reduce((sum, e) => sum + e.grams, 0)
    const returnedGrams = entries
      .filter((e) => e.kind === 'pieceIn' || e.kind === 'scrapIn')
      .reduce((sum, e) => sum + Math.abs(e.grams), 0)
    const pieceEntry = entries.find((e) => e.kind === 'pieceIn')
    const scrapEntry = entries.find((e) => e.kind === 'scrapIn')
    return {
      order: o,
      givenGrams,
      returnedGrams,
      pieceGrams: pieceEntry ? Math.abs(pieceEntry.grams) : 0,
      scrapGrams: scrapEntry ? Math.abs(scrapEntry.grams) : 0,
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Link
          to={paths.accounts}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink no-underline hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Gold Settlement
        </Link>
      </div>

      {/* Karigar Settlement Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-4">
          <KarigarAvatar name={karigar.name} />
          <div>
            <h2 className="font-heading text-[24px] font-bold tracking-tight text-ink">{karigar.name}</h2>
            <p className="text-[13px] text-muted">
              {karigar.language || 'English'} · {statement.period} Settlement
              {karigar.phone ? ` · ${karigar.phone}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="rounded-xl border border-line bg-canvas px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Gold Balance</p>
            <p className="mt-0.5 font-heading text-[20px] font-bold tabular-nums text-gold">
              {grams(balance)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-canvas px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Items</p>
            <p className="mt-0.5 font-heading text-[20px] font-bold tabular-nums text-ink">
              {karigarOrders.length} total
            </p>
          </div>
        </div>
      </header>

      {/* Main 2-Column Layout: Left = Items & Gold Info | Right = This Month's Bill */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
        <div className="flex flex-col gap-6">
          {/* Monthly Gold Summary */}
          <section className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
            <div className="mb-4 flex items-center gap-2">
              <Coins className="size-4 text-gold" />
              <h3 className="font-heading text-[16px] font-bold text-ink">
                {statement.period} Gold Summary
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Opening</p>
                <p className="mt-1 font-heading text-[16px] font-bold tabular-nums text-ink">
                  {grams(statement.opening)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Given</p>
                <p className="mt-1 font-heading text-[16px] font-bold tabular-nums text-ink">
                  {grams(statement.given)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Returned</p>
                <p className="mt-1 font-heading text-[16px] font-bold tabular-nums text-success">
                  {grams(statement.returned)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Closing</p>
                <p className="mt-1 font-heading text-[16px] font-bold tabular-nums text-gold">
                  {grams(statement.closing)}
                </p>
              </div>
            </div>
          </section>

          {/* Items & Gold Breakdown */}
          <section className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PackageCheck className="size-4 text-primary" />
                <h3 className="font-heading text-[16px] font-bold text-ink">
                  Items, Gold &amp; Work Status
                </h3>
              </div>
              <span className="text-[12px] font-semibold text-muted tabular-nums">
                {orderRows.filter((r) => r.order.status === 'returned').length} completed ·{' '}
                {orderRows.filter((r) => r.order.status !== 'returned').length} pending
              </span>
            </div>

            <div className="divide-y divide-line">
              {orderRows.map(({ order, givenGrams, returnedGrams, pieceGrams, scrapGrams }) => {
                const isDone = order.status === 'returned'
                const isNew = order.status === 'new'
                return (
                  <div key={order.no} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-1 last:pb-1">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-[15px] font-bold text-ink">
                          {order.item || 'Jewellery Item'}
                        </span>
                        <span className="rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
                          {order.no}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            isDone
                              ? 'bg-success-tint text-success'
                              : isNew
                                ? 'bg-canvas text-muted border border-line'
                                : 'bg-gold-tint text-gold-text',
                          )}
                        >
                          {isDone ? (
                            <CheckCircle2 className="size-3" />
                          ) : (
                            <Clock className="size-3" />
                          )}
                          {isDone ? 'Completed' : isNew ? 'Waiting for gold' : 'In progress'}
                        </span>
                      </div>
                      <p className="mt-1 text-[12.5px] text-muted tabular-nums">
                        Due {shortDate(order.due)}
                        {order.purity ? ` · ${order.purity}` : ''}
                        {order.wastagePct !== null ? ` · ${order.wastagePct}% wastage` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-right text-[13px] tabular-nums">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-muted">Given</p>
                        <p className="font-semibold text-ink">{grams(givenGrams)}</p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-muted">Returned</p>
                        <p className={cn('font-semibold', returnedGrams > 0 ? 'text-success' : 'text-muted')}>
                          {returnedGrams > 0 ? grams(returnedGrams) : '—'}
                        </p>
                        {pieceGrams > 0 && (
                          <p className="text-[11px] text-muted">
                            Piece {grams(pieceGrams)}
                            {scrapGrams > 0 ? ` + ${grams(scrapGrams)} scrap` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {orderRows.length === 0 && (
                <p className="py-4 text-[13px] text-muted">No items assigned to {karigar.name} yet.</p>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: This Month's Bill */}
        <div>
          <MonthBill karigar={karigar} />
        </div>
      </div>
    </div>
  )
}
