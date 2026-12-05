import { useMemo } from 'react'
import { Navigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Screen, ScreenBody, screenColumn } from '../../components/Screen'
import { itemNoun } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { shortDate, time24 } from '../../lib/format'
import { useRouteOrder } from './useRouteOrder'

/** Customer update — preview of what the customer sees on WhatsApp for this order. */
export function Screen34CustomerUpdate() {
  const { order } = useRouteOrder()
  const back = useBack(order ? orderPaths.detail(order.no) : paths.deadlines)
  const shopName = useAppStore((s) => s.shop.name)
  const allEvents = useAppStore((s) => s.events)
  const messages = useMemo(
    () => allEvents.filter((e) => e.orderNo === order?.no && e.kind === 'customerMessage'),
    [allEvents, order?.no],
  )

  if (!order) return <Navigate to={paths.deadlines} replace />
  const last = messages.at(-1)
  const noun = itemNoun(order)

  return (
    <Screen background="whatsapp">
      <header className="bg-whatsapp-header px-[18px] pt-5 pb-3 font-heading text-[17px] font-semibold text-on-dark">
        <div className={cn(screenColumn, 'flex items-center gap-[10px]')}>
          <button type="button" onClick={back} aria-label="Back" className="relative after:absolute after:-inset-3">
            ←
          </button>
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-[13px]"
          >
            KK
          </span>
          <h1 className="min-w-0 truncate">{shopName ?? '[Shop name]'} via KarigarKhata</h1>
        </div>
      </header>

      <ScreenBody className="gap-2.5">
        <p className="self-center rounded-lg bg-surface px-2.5 py-1 text-[12px] text-muted">Customer's WhatsApp</p>

        {messages.map((m, i) => (
          <div key={i} className="flex max-w-[85%] flex-col gap-1 rounded-button bg-surface px-3 py-2.5 text-[14px]">
            {m.kind === 'customerMessage' && m.message === 'expected' ? (
              <p>
                Your {order.wedding ? 'bridal ' : ''}order <b>{order.no}</b> is being made. Expected ready date:{' '}
                <b>{shortDate(m.date)}</b>.
              </p>
            ) : (
              <p>
                <b>Your {noun} is ready.</b> You can collect it from the shop today.
              </p>
            )}
            <p className="self-end text-[11px] text-muted tabular-nums">{time24(m.at)}</p>
          </div>
        ))}

        {last?.kind === 'customerMessage' && last.message === 'ready' && (
          <div className="flex max-w-[85%] gap-1.5" aria-label="Customer quick replies">
            {['Coming today', 'Tomorrow'].map((r) => (
              <span
                key={r}
                className="flex-1 rounded-[10px] bg-surface p-[9px] text-center text-[13px] font-semibold text-whatsapp-header"
              >
                {r}
              </span>
            ))}
          </div>
        )}

        {messages.length === 0 && (
          <p className="self-center text-center text-[12px] text-muted">No messages sent to the customer yet.</p>
        )}
      </ScreenBody>
    </Screen>
  )
}
