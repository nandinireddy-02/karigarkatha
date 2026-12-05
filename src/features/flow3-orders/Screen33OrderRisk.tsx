import { addDays, differenceInCalendarDays } from 'date-fns'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { expectedDate, isAtRisk } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { shortDate } from '../../lib/format'
import { useRouteOrder } from './useRouteOrder'

type Move = 'ask' | 'call' | 'accept'

/** Order at risk — the owner picks the next move; the agent sends it in the karigar's language. */
export function Screen33OrderRisk() {
  const navigate = useNavigate()
  const { order, karigar, firstName } = useRouteOrder()
  const back = useBack(order ? orderPaths.detail(order.no) : paths.deadlines)
  const logEvent = useAppStore((s) => s.logEvent)
  const acceptNewDate = useAppStore((s) => s.acceptNewDate)
  const reachable = karigar?.channel !== 'none'
  const [move, setMove] = useState<Move>(reachable ? 'ask' : 'accept')

  if (!order) return <Navigate to={paths.deadlines} replace />
  if (!isAtRisk(order) || !order.wedding) return <Navigate to={orderPaths.detail(order.no)} replace />

  const wedding = order.wedding
  const expected = expectedDate(order)
  const asked = (order.requestedExtraDays ?? 0) > 0
  // Ask for the customer's pickup date, or the day before the wedding.
  const earlier = order.pickup && differenceInCalendarDays(order.pickup, wedding) < 0 ? order.pickup : addDays(wedding, -1)
  const facts = [
    `${asked ? "Karigar's new date" : 'Due'}: ${shortDate(expected)}`,
    `Wedding: ${shortDate(wedding)}`,
    order.pickup && `Customer pickup planned ${shortDate(order.pickup)}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const sameDay = differenceInCalendarDays(wedding, expected) === 0

  const moves: Array<{ key: Move; label: string; action: string }> = [
    ...(reachable
      ? [
          { key: 'ask' as const, label: `Ask ${firstName}: can he finish by ${shortDate(earlier)}?`, action: `Send request to ${firstName}` },
          { key: 'call' as const, label: `Call ${firstName} now`, action: `Call ${firstName} now` },
        ]
      : []),
    { key: 'accept', label: `Accept ${shortDate(expected)} and tell customer`, action: `Accept ${shortDate(expected)} and tell customer` },
  ]
  const chosen = moves.find((m) => m.key === move) ?? moves[0]

  function go() {
    if (!order) return
    if (chosen.key === 'ask') {
      logEvent({ orderNo: order.no, kind: 'askedEarlier', date: earlier })
      navigate(orderPaths.detail(order.no), { replace: true })
    } else if (chosen.key === 'call') {
      logEvent({ orderNo: order.no, kind: 'called' })
      if (karigar?.phone) window.location.href = `tel:${karigar.phone}`
      navigate(orderPaths.detail(order.no), { replace: true })
    } else {
      acceptNewDate(order.no)
      navigate(orderPaths.customer(order.no), { replace: true })
    }
  }

  return (
    <Screen>
      <ScreenBar onBack={back}>Order at risk</ScreenBar>
      <ScreenBody>
        <section className="flex flex-col gap-1.5 rounded-panel border border-danger-border bg-danger-tint p-4">
          <p className="text-[12px] font-bold tracking-[.06em] text-danger">WEDDING DATE AT RISK</p>
          <p className="text-[17px] font-semibold">
            {order.no} may arrive {sameDay ? 'on the wedding day' : 'after the wedding'}
          </p>
          <p className="text-[13px] text-muted">{facts}</p>
        </section>

        <p className="text-[13px] font-semibold">Agent suggests</p>
        <div role="radiogroup" aria-label="Agent suggests" className="contents">
          {moves.map((m) => (
            <button
              key={m.key}
              type="button"
              role="radio"
              aria-checked={m.key === chosen.key}
              onClick={() => setMove(m.key)}
              className={cn(
                'w-full rounded-button border-[1.5px] border-primary px-[14px] py-[13px] text-left text-[15px] leading-[1.2] font-semibold text-primary transition-colors duration-150',
                m.key === chosen.key ? 'bg-primary-tint' : 'bg-surface hover:bg-primary-tint',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        <Card tone="neutral">
          <p className="text-[13px] text-muted">
            The agent only sends messages you choose. It never changes payment or terms on its own.
          </p>
        </Card>

        <Spacer />
        <PrimaryButton label={chosen.action} onClick={go} />
      </ScreenBody>
    </Screen>
  )
}
