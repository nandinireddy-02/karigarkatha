import { useMemo } from 'react'

import { FingerprintGlyph } from '../../components/icons'
import type { Karigar } from '../../data/models'
import { useAppStore } from '../../data/store'
import { entryNoLabel, grams, longDate, percent, shortDate, time24 } from '../../lib/format'
import { latestHandover } from './feed'

/** Counter box display (6.5) and printed slip (6.6) for his latest handover. Works for everyone. */
export function Screen65CounterBox({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const shopName = useAppStore((s) => s.shop.name)
  const h = useMemo(() => latestHandover(ledger, orders, karigar.id), [ledger, orders, karigar.id])

  if (!h) {
    return (
      <section className="flex flex-1 items-center justify-center p-6">
        <p className="text-[13px] text-muted">No handovers at the counter box yet.</p>
      </section>
    )
  }

  const out = h.entry.kind === 'goldOut'
  const weight = Math.abs(h.entry.grams)
  const proof = h.entry.proof === 'otp' ? 'OTP' : 'Thumb'

  return (
    <section className="flex flex-1 flex-col items-center gap-5 bg-surface px-4 py-6">
      <div className="flex w-full max-w-[340px] flex-col gap-3.5 rounded-[20px] bg-device p-5">
        <p className="text-[12px] font-semibold tracking-[.06em] text-on-dark-soft">COUNTER BOX</p>
        <div className="flex flex-col gap-1 rounded-lg bg-oled p-3.5 font-mono text-oled-text">
          <p className="text-[12px]">
            {karigar.name.toUpperCase()} · {h.entry.orderNo}
          </p>
          <p className="text-[26px] font-bold tabular-nums">{grams(weight)}</p>
          <p className="text-[12px] tabular-nums">BAL: {grams(h.balance)}</p>
          <p className="text-[12px] whitespace-pre">{proof.toUpperCase()} OK  ✓ PRINTING</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-[14px] bg-device-pad text-gold-bright">
            <FingerprintGlyph size={34} />
          </span>
          <div className="flex flex-1 flex-col gap-2" aria-hidden="true">
            <span className="rounded-lg bg-success p-2 text-center text-[13px] font-bold text-on-dark">CONFIRM</span>
            <span className="rounded-lg bg-device-pad p-2 text-center text-[13px] font-bold text-on-dark">CANCEL</span>
          </div>
        </div>
      </div>

      <div
        aria-label="Printed slip"
        className="flex w-[220px] flex-col gap-1.5 bg-surface px-[14px] pt-4 pb-[22px] font-mono text-[12px] shadow-[0_2px_10px_rgba(0,0,0,.12)]"
      >
        <p className="text-center font-bold">{shopName ? shopName.toUpperCase() : '[SHOP NAME]'}</p>
        <p className="text-center text-muted">KarigarKhata slip</p>
        <p className="border-t border-dashed border-ink-muted pt-1.5 tabular-nums">
          {longDate(h.entry.at)} · {time24(h.entry.at)}
        </p>
        <p>Karigar: {karigar.name}</p>
        <p>
          Order: {h.entry.orderNo}
          {h.order?.purity ? ` · ${h.order.purity}` : ''}
        </p>
        {out ? (
          <p>
            Gold given: <b>{grams(weight)}</b>
          </p>
        ) : (
          <>
            <p>
              Piece returned: <b>{grams(weight)}</b>
            </p>
            {h.scrap && <p>Scrap returned: {grams(Math.abs(h.scrap.grams))}</p>}
          </>
        )}
        {h.order?.wastagePct != null && <p>Wastage: {percent(h.order.wastagePct)}</p>}
        {out && h.order && <p>Due: {shortDate(h.order.due)}</p>}
        <p className="border-t border-dashed border-ink-muted pt-1.5 font-bold tabular-nums">Balance: {grams(h.balance)}</p>
        <p className="text-muted">
          {proof} ✓ · Entry {entryNoLabel(h.entry.no)}
        </p>
        <p className="text-[11px] text-muted">Printed in {karigar.language ?? 'his language'}</p>
      </div>
    </section>
  )
}
