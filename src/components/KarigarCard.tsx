import { cn } from '../lib/cn'
import { initials } from '../lib/format'
import { Card } from './Card'
import { StatusChip } from './StatusChip'

type KarigarCardProps = {
  name: string
  /** e.g. "Balance 32.450 g · Bengali". */
  subtitle: string
  selected?: boolean
  /** Small red "N flag(s)" chip when > 0. */
  flagCount?: number
  /** Sub-line in red (Karigars list: when he has flags). */
  subtitleDanger?: boolean
  /** Bold value on the right, e.g. his balance "32.450 g". */
  trailing?: string
  onClick?: () => void
}

/**
 * Karigar row (approved design): 36 initials avatar — green when selected —
 * then name (600) and a 12px muted sub-line. Selected card: 2px primary border on primaryTint.
 */
export function KarigarCard({
  name,
  subtitle,
  selected = false,
  flagCount = 0,
  subtitleDanger = false,
  trailing,
  onClick,
}: KarigarCardProps) {
  return (
    <Card
      tone={selected ? 'selected' : 'default'}
      onClick={onClick}
      pressed={onClick ? selected : undefined}
      ariaLabel={`${name}, ${subtitle}${trailing ? `, ${trailing}` : ''}${selected ? ', selected' : ''}`}
    >
      <div className="flex items-center gap-3">
        <KarigarAvatar name={name} selected={selected} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className={cn('truncate text-[12px] tabular-nums', subtitleDanger ? 'text-danger' : 'text-muted')}>{subtitle}</p>
        </div>
        {flagCount > 0 && (
          <StatusChip kind="flagged" label={flagCount === 1 ? '1 flag' : `${flagCount} flags`} className="shrink-0" />
        )}
        {trailing && <b className="shrink-0 tabular-nums">{trailing}</b>}
      </div>
    </Card>
  )
}

/** 36px initials avatar: line grey by default, solid green with white text when selected. */
export function KarigarAvatar({ name, selected = false }: { name: string; selected?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full font-bold transition-colors duration-150',
        selected ? 'bg-primary text-on-dark' : 'bg-line text-ink',
      )}
    >
      {initials(name)}
    </span>
  )
}
