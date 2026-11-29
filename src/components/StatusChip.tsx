import { cn } from '../lib/cn'
import { chipPresets, type ChipKind, type ChipPreset, type ChipTone } from './chipPresets'

export type { ChipKind, ChipTone } from './chipPresets'

const toneClass: Record<ChipTone, string> = {
  success: 'bg-success-tint text-success',
  warning: 'bg-gold-tint text-gold-text',
  danger: 'bg-danger-tint text-danger',
  neutral: 'bg-ground text-muted',
  onPrimary: 'bg-primary-dark text-on-dark',
}

type StatusChipProps =
  | { kind: ChipKind; label?: string; className?: string }
  | ({ kind?: undefined; className?: string } & ChipPreset)

/** Full-pill status label. Use a `kind` preset, or pass `label` + `tone` directly. */
export function StatusChip(props: StatusChipProps) {
  const preset: ChipPreset = props.kind ? { ...chipPresets[props.kind] } : props
  const label = props.label ?? preset.label
  const Icon = preset.icon

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-[10px] py-1 font-body text-[12px] leading-[1.2] font-semibold whitespace-nowrap',
        toneClass[preset.tone],
        props.className,
      )}
    >
      {preset.dot && (
        <span
          aria-hidden="true"
          className={cn('size-[7px] shrink-0 rounded-full bg-current', preset.pulse && 'animate-breathe')}
        />
      )}
      {!preset.dot && Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />}
      <span className="truncate">{label}</span>
    </span>
  )
}
