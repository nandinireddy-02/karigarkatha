import { differenceInCalendarDays } from 'date-fns'
import { Fragment, useMemo } from 'react'

import { Card } from '../../components/Card'
import type { Karigar } from '../../data/models'
import { firstName } from '../../data/selectors'
import { now } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { grams, shortDate } from '../../lib/format'
import { latestReceipt, reminderThreads } from './feed'
import { newDateConfirm, smsReceipt, smsReminder, type Message } from './messages'
import { EnglishLine, MessageBody, PreviewArea } from './parts'

function Sms({ m }: { m: Message }) {
  return (
    <div className="flex max-w-[88%] flex-col gap-1.5 rounded-button border border-line-strong bg-surface p-3 text-[14px]">
      <MessageBody message={m} />
      <EnglishLine text={m.en} />
    </div>
  )
}

/** SMS on a basic phone (6.3): receipt, reminder with "reply 1 / 2", and his replies. */
export function Screen63Sms({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const events = useAppStore((s) => s.events)
  const lang = karigar.language
  const receipt = useMemo(() => latestReceipt(ledger, orders, karigar.id), [ledger, orders, karigar.id])
  const threads = useMemo(() => reminderThreads(orders, events, karigar.id, now()), [orders, events, karigar.id])

  const items = [
    ...(receipt
      ? [
          {
            at: receipt.entry.at,
            key: 'receipt',
            node: (
              <Sms
                m={smsReceipt(lang, {
                  orderNo: receipt.entry.orderNo,
                  grams: grams(receipt.entry.grams),
                  purity: receipt.order?.purity ?? null,
                  due: receipt.order ? shortDate(receipt.order.due) : '—',
                  balance: grams(receipt.balance),
                })}
              />
            ),
          },
        ]
      : []),
    ...threads.map((t) => ({
      at: t.at,
      key: `rem-${t.order.no}`,
      node: (
        <>
          <Sms m={smsReminder(lang, t.order.no, shortDate(t.order.due), differenceInCalendarDays(t.order.due, t.at) === 1)} />
          {t.newDates.map((d, i) => (
            <Fragment key={i}>
              <div className="self-end rounded-button bg-primary px-4 py-2.5 text-[16px] font-bold text-on-dark">2</div>
              <Sms m={newDateConfirm(lang, shortDate(d.date))} />
            </Fragment>
          ))}
        </>
      ),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime())

  return (
    <PreviewArea className="bg-neutral-tint">
      <div className="border-b border-line px-[18px] pt-5 pb-3 font-heading text-[17px] font-semibold">Messages · KKHATA</div>
      <div className="flex flex-1 flex-col gap-2.5 px-[18px] py-4">
        <p className="self-center text-[12px] text-muted">
          {firstName(karigar)}'s basic phone · {lang ?? 'English'} SMS
        </p>
        {items.map((it) => (
          <Fragment key={it.key}>{it.node}</Fragment>
        ))}
        {items.length === 0 && <p className="self-center text-[12px] text-muted">Nothing sent to him yet.</p>}
        <Card className="mt-auto">
          <p className="text-[13px] text-muted">Or he gives a missed call to a fixed number to mean “OK”.</p>
        </Card>
      </div>
    </PreviewArea>
  )
}
