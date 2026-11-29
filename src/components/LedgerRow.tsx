import type { ReactNode } from 'react'

import { cn } from '../lib/cn'

type LedgerRowProps = {
  /** e.g. "Piece in · #A-121". */
  title: string
  /** 11px line, e.g. "28 Nov · thumb · #00391". */
  meta: string
  /** Signed grams without the unit, e.g. "−48.200" / "+50.000". */
  value: string
  /** Returns (gold coming back) are green. */
  valueTone?: 'ink' | 'success'
  /** Corrections are tinted gold, with a gold meta line. */
  highlight?: boolean
}

/** One append-only ledger entry (approved design): bold 13px title + 11px meta left, bold signed value right. */
export function LedgerRow({ title, meta, value, valueTone = 'ink', highlight = false }: LedgerRowProps) {
  return (
    <li
      className={cn(
        'flex justify-between gap-3 border-b border-line px-3 py-2.5 last:border-b-0',
        highlight && 'bg-gold-tint',
      )}
    >
      <div className="min-w-0">
        <b>{title}</b>
        <p className={cn('text-[11px] tabular-nums', highlight ? 'text-gold-text' : 'text-muted')}>{meta}</p>
      </div>
      <b className={cn('shrink-0 tabular-nums', valueTone === 'success' ? 'text-success' : 'text-ink')}>{value}</b>
    </li>
  )
}

/** Single bordered list for ledger rows (13px). */
export function LedgerList({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-col overflow-hidden rounded-card border border-line text-[13px]">
      {children}
    </ul>
  )
}
