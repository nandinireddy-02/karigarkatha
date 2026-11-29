import type { ReactNode } from 'react'

import { cn } from '../lib/cn'

export type SummaryRow = {
  label: string
  value: string
  tone?: 'default' | 'success' | 'danger' | 'gold'
  /** Optional element after the value (icon, chip). */
  trailing?: ReactNode
  /** Label colour: muted (default), ink, or ink + bold at 15px (money totals). */
  labelTone?: 'muted' | 'ink' | 'strong'
}

const toneClass = {
  default: 'text-ink',
  success: 'text-success',
  danger: 'text-danger',
  gold: 'text-gold-text',
} as const

type SummaryRowsProps = {
  rows: SummaryRow[]
  /** Optional total under a divider. */
  total?: SummaryRow
  /** Row gap in px (approved designs: 4 in weigh, 8 in done). */
  gap?: 4 | 8
}

/** Approved design: 14px rows, label muted left, value bold right (tabular). Place inside a Card. */
export function SummaryRows({ rows, total, gap = 4 }: SummaryRowsProps) {
  return (
    <dl className={cn('flex flex-col', gap === 8 ? 'gap-2' : 'gap-1')}>
      {rows.map((r) => (
        <Line key={r.label} row={r} />
      ))}
      {total && (
        <div className="border-t border-line pt-2">
          <Line row={total} />
        </div>
      )}
    </dl>
  )
}

function Line({ row }: { row: SummaryRow }) {
  return (
    <div className={cn('flex justify-between gap-3', row.labelTone === 'strong' ? 'text-[15px]' : 'text-[14px]')}>
      <dt className={cn(row.labelTone === 'strong' ? 'font-bold text-ink' : row.labelTone === 'ink' ? 'text-ink' : 'text-muted')}>
        {row.label}
      </dt>
      <dd className={cn('flex items-center gap-1.5 text-right font-bold tabular-nums', toneClass[row.tone ?? 'default'])}>
        {row.value}
        {row.trailing}
      </dd>
    </div>
  )
}
