import { cn } from '../lib/cn'
import { Card, type CardTone } from './Card'

export type AlertSeverity = 'danger' | 'warning' | 'neutral'

const look: Record<AlertSeverity, { card: CardTone; title: string }> = {
  danger: { card: 'danger', title: 'text-danger' },
  warning: { card: 'warning', title: 'text-gold-text' },
  neutral: { card: 'default', title: 'text-ink' },
}

type AlertCardProps = {
  title: string
  cause: string
  severity?: AlertSeverity
  onClick?: () => void
}

/** "Needs attention" card (approved design): tinted by severity, 13px bold title, 13px muted cause. */
export function AlertCard({ title, cause, severity = 'danger', onClick }: AlertCardProps) {
  const l = look[severity]
  return (
    <Card tone={l.card} onClick={onClick} ariaLabel={`${title}. ${cause}`}>
      <p className={cn('text-[13px] font-semibold', l.title)}>{title}</p>
      <p className="text-[13px] text-muted tabular-nums">{cause}</p>
    </Card>
  )
}
