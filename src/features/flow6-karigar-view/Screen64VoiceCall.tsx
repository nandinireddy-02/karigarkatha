import { useEffect, useMemo, useState } from 'react'

import type { Karigar } from '../../data/models'
import { firstName, monthStatement } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { duration } from '../../lib/format'
import { statementMoney } from '../flow5-settle/settleText'
import { latestReceipt } from './feed'
import { spokenGrams } from './messages'

/** Automated voice call (6.4): reads his statement (or latest receipt) aloud; he presses 1 or 2. */
export function Screen64VoiceCall({ karigar, onHangUp }: { karigar: Karigar; onHangUp: () => void }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [])

  const lines = useMemo(() => {
    const st = monthStatement(ledger, orders, karigar.id, today())
    const pending = settlements.find((x) => x.karigarId === karigar.id && x.period === st.period && x.status !== 'paid')
    if (pending) {
      const total = statementMoney(st).total
      return [
        `“Your ${st.period} statement is ready. Gold with you: ${spokenGrams(st.closing)} grams. Money due to you: ${total === null ? '[amount]' : total} rupees.”`,
        '“Press 1 to approve. Press 2 to ask a question.”',
      ]
    }
    const r = latestReceipt(ledger, orders, karigar.id)
    if (!r) return ['“Your gold account is open. Gold with you: zero point zero zero zero grams.”']
    return [
      `“You received ${spokenGrams(r.entry.grams)} grams of gold for order ${r.entry.orderNo}. Gold with you now: ${spokenGrams(r.balance)} grams.”`,
      '“Press 1 if this is correct. Press 2 if something is wrong.”',
    ]
  }, [ledger, orders, settlements, karigar.id])

  return (
    <section className="flex flex-1 flex-col bg-ink text-on-dark">
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center gap-3.5 px-[22px] pt-14 pb-7 text-center">
        <p className="text-[13px] text-ink-muted">{firstName(karigar)}'s phone · incoming voice call</p>
        <span className="flex size-[72px] items-center justify-center rounded-full bg-primary">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden="true">
            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          </svg>
        </span>
        <h2 className="font-heading text-[22px] font-bold">KarigarKhata</h2>
        <p className="text-[13px] text-live-green tabular-nums">● On call · {duration(seconds)}</p>
        <div className="flex w-full flex-col gap-2 rounded-card bg-call-card p-3.5 text-left">
          <p className="text-[12px] text-ink-muted">Spoken in {karigar.language ?? 'his language'}</p>
          {lines.map((l) => (
            <p key={l} className="text-[14px] leading-[1.45]">
              {l}
            </p>
          ))}
        </div>
        <div className="grid w-full grid-cols-3 gap-2.5" aria-hidden="true">
          {['1', '2', '3'].map((k) => (
            <span
              key={k}
              className={cn(
                'flex size-14 items-center justify-center justify-self-center rounded-full text-[22px] font-bold',
                k === '1' ? 'bg-gold-bright text-ink' : 'bg-call-card',
              )}
            >
              {k}
            </span>
          ))}
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onHangUp}
          aria-label="End call preview"
          className="flex size-[60px] items-center justify-center rounded-full bg-danger"
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </section>
  )
}
