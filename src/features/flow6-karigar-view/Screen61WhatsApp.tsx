import { Fragment, useMemo } from 'react'

import type { Karigar } from '../../data/models'
import { firstName } from '../../data/selectors'
import { now } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { duration, grams, shortDate, time24 } from '../../lib/format'
import { latestReceipt, reminderThreads } from './feed'
import { newDateConfirm, whatsappReceipt, whatsappReminder } from './messages'
import { EnglishLine, MessageBody, PreviewArea } from './parts'

const button = 'rounded-[10px] bg-surface text-center font-semibold text-whatsapp-header'

/** WhatsApp receipt (6.1) and reminder + voice reply (6.2), from his real ledger and order history. */
export function Screen61WhatsApp({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const events = useAppStore((s) => s.events)
  const lang = karigar.language
  const receipt = useMemo(() => latestReceipt(ledger, orders, karigar.id), [ledger, orders, karigar.id])
  const threads = useMemo(() => reminderThreads(orders, events, karigar.id, now()), [orders, events, karigar.id])

  const items = [
    ...(receipt ? [{ at: receipt.entry.at, key: 'receipt', node: <Receipt lang={lang} receipt={receipt} /> }] : []),
    ...threads.map((t) => ({
      at: t.at,
      key: `rem-${t.order.no}`,
      node: (
        <>
          <div className="flex max-w-[88%] flex-col gap-1.5 rounded-button bg-surface p-3 text-[14px]">
            <MessageBody message={whatsappReminder(lang, t.order.no, shortDate(t.order.due))} />
            <EnglishLine text={whatsappReminder(lang, t.order.no, shortDate(t.order.due)).en} />
          </div>
          <div className="flex max-w-[88%] gap-1.5">
            <span className={`${button} flex-1 p-[9px] text-[13px]`}>On time</span>
            <span className={`${button} flex-1 p-[9px] text-[13px]`}>Need more days</span>
          </div>
          {t.replies.map((r, i) => (
            <Fragment key={i}>
              <div className="flex w-[220px] items-center gap-2.5 self-end rounded-button bg-whatsapp-own px-3 py-2.5">
                <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-whatsapp-header">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
                    <path d="M6 4l14 8-14 8z" />
                  </svg>
                </span>
                <span className="h-1 flex-1 rounded-sm bg-[#8fb59a]" aria-hidden="true" />
                <span className="text-[12px] text-muted tabular-nums">{duration(r.durationSec)}</span>
              </div>
              <p className="self-end text-[12px] text-muted">Voice note: “{r.transcript}”</p>
            </Fragment>
          ))}
          {t.newDates.map((d, i) => {
            const m = newDateConfirm(lang, shortDate(d.date))
            return (
              <div key={i} className="flex max-w-[88%] flex-col gap-1.5 rounded-button bg-surface p-3 text-[14px]">
                <MessageBody message={m} />
                <EnglishLine text={m.en} />
              </div>
            )
          })}
        </>
      ),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime())

  return (
    <PreviewArea className="bg-whatsapp-chat">
      <div className="flex items-center gap-[10px] bg-whatsapp-header px-[18px] pt-5 pb-3 font-heading text-[17px] font-semibold text-on-dark">
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-primary text-[13px]">
          KK
        </span>
        <span>KarigarKhata</span>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 px-[18px] py-4">
        <p className="self-center rounded-lg bg-surface px-2.5 py-1 text-[12px] text-muted">
          {firstName(karigar)}'s WhatsApp · {lang ?? 'English'}
        </p>
        {items.map((it) => (
          <Fragment key={it.key}>{it.node}</Fragment>
        ))}
        {items.length === 0 && <p className="self-center text-[12px] text-muted">Nothing sent to him yet.</p>}
      </div>
    </PreviewArea>
  )
}

function Receipt({ lang, receipt }: { lang: string | null; receipt: NonNullable<ReturnType<typeof latestReceipt>> }) {
  const m = whatsappReceipt(lang, {
    orderNo: receipt.entry.orderNo,
    grams: grams(receipt.entry.grams),
    purity: receipt.order?.purity ?? null,
    due: receipt.order ? shortDate(receipt.order.due) : '—',
    balance: grams(receipt.balance),
  })
  return (
    <>
      <div className="flex max-w-[90%] flex-col gap-1.5 rounded-button bg-surface p-3 text-[14px]">
        {m.title && <p className="font-semibold">{m.title}</p>}
        <MessageBody message={m} />
        <EnglishLine text={m.en} />
        <p className="self-end text-[11px] text-muted tabular-nums">{time24(receipt.entry.at)}</p>
      </div>
      <div className="flex max-w-[90%] flex-col gap-1.5">
        <span className={`${button} p-[10px] text-[14px]`}>Check my balance</span>
        <span className={`${button} p-[10px] text-[14px]`}>Something is wrong</span>
      </div>
    </>
  )
}
