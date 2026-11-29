import { cn } from '../lib/cn'
import { Card } from './Card'

/** Colour of the right-hand label (approved designs: status 12px 600 in its colour; purity 12px muted). */
export type OrderCardAside = 'danger' | 'success' | 'gold' | 'muted' | 'plain'

const asideClass: Record<OrderCardAside, string> = {
  danger: 'font-semibold text-danger',
  success: 'font-semibold text-success',
  gold: 'font-semibold text-gold-text',
  muted: 'font-semibold text-muted',
  plain: 'text-muted',
}

type OrderCardProps = {
  /** e.g. "#A-118 Necklace". */
  title: string
  /** 13px muted line, e.g. "Suresh Das · due 30 Nov · wedding 2 Dec". */
  subtitle: string
  /** Right-hand label, e.g. "At risk" or "22K". */
  aside?: string
  asideTone?: OrderCardAside
  /** At-risk orders are tinted red. */
  danger?: boolean
  selected?: boolean
  onClick?: () => void
}

/** Order card (approved design): bold title left, small label right, 13px muted sub-line. */
export function OrderCard({ title, subtitle, aside, asideTone = 'plain', danger = false, selected = false, onClick }: OrderCardProps) {
  return (
    <Card
      tone={selected ? 'selected' : danger ? 'danger' : 'default'}
      onClick={onClick}
      pressed={onClick && selected ? true : undefined}
      ariaLabel={[title, aside, subtitle].filter(Boolean).join(', ')}
    >
      <div className="flex justify-between gap-2">
        <b className="min-w-0 truncate">{title}</b>
        {aside && <span className={cn('shrink-0 text-[12px]', asideClass[asideTone])}>{aside}</span>}
      </div>
      <p className="text-[13px] text-muted tabular-nums">{subtitle}</p>
    </Card>
  )
}
