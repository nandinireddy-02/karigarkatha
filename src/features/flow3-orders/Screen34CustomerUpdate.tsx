import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Screen, ScreenBody, screenColumn } from '../../components/Screen'
import { itemNoun } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { shortDate, time24 } from '../../lib/format'
import { runOpsTask } from '../../services/opsAgentApi'
import { useRouteOrder } from './useRouteOrder'

/** Customer update — preview of what the customer sees on WhatsApp for this order. */
export function Screen34CustomerUpdate() {
  const { order } = useRouteOrder()
  const back = useBack(order ? orderPaths.detail(order.no) : paths.deadlines)
  const shopName = useAppStore((s) => s.shop.name)
  const allEvents = useAppStore((s) => s.events)
  const updateOrderCustomer = useAppStore((s) => s.updateOrderCustomer)
  const [customerPhone, setCustomerPhone] = useState(order?.customerPhone ?? '')
  const [sending, setSending] = useState(false)
  const [smsNotice, setSmsNotice] = useState<string | null>(null)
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

        <div className="mt-2 flex flex-col gap-2 rounded-card bg-surface p-3.5">
          <p className="text-[12px] font-bold uppercase tracking-wider text-muted">Send Real SMS to Customer</p>
          <div className="flex gap-2">
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="flex-1 rounded-lg border border-line px-3 py-2 text-[13px] text-ink"
            />
            <button
              type="button"
              disabled={sending || !customerPhone.trim()}
              onClick={async () => {
                setSending(true)
                setSmsNotice(null)
                try {
                  updateOrderCustomer(order.no, { customerPhone: customerPhone.trim() })
                  const res = await runOpsTask('customer_work_update', {
                    order_no: order.no,
                    item_name: order.item ?? noun,
                    customer_name: order.customerName ?? 'Valued Customer',
                    customer_phone: customerPhone.trim(),
                    shop_name: shopName ?? 'KarigarKhata',
                    update_type: last?.kind === 'customerMessage' && last.message === 'ready' ? 'ready_for_pickup' : 'deadline_update',
                    expected_date: order.due.toISOString().slice(0, 10),
                    wedding_date: order.wedding ? order.wedding.toISOString().slice(0, 10) : null,
                    send_real_sms: true,
                  })
                  const del = res.delivery as { status?: string; error?: string } | undefined
                  setSmsNotice(del?.error ? del.error : `Customer SMS status: ${del?.status ?? 'sent'}`)
                } catch (err) {
                  setSmsNotice(err instanceof Error ? err.message : 'SMS send failed')
                } finally {
                  setSending(false)
                }
              }}
              className="rounded-lg bg-primary px-3.5 py-2 text-[12px] font-semibold text-on-dark disabled:opacity-50"
            >
              {sending ? 'Sending...' : 'Send Real SMS to Customer'}
            </button>
          </div>
          {smsNotice && <p className="text-[12px] font-semibold text-primary">{smsNotice}</p>}
        </div>
      </ScreenBody>
    </Screen>
  )
}
