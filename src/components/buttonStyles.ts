/**
 * Button class lists, matching the approved screen designs (.btn / .btn2):
 * radius 12, Inter 600, filled green or white with a 1.5px green border.
 * Shared by PrimaryButton / SecondaryButton and any link styled as a button.
 *
 * Sizes (padding as in the designs):
 * - md: 14px (btn2 13px + 1.5px border), 15px text — the default
 * - lg: 18px 10px (btn2 17px 10px) — the two big actions on Home
 * - sm: 11px 0 (btn2 10px 0), 14px text — purity pills
 * - compact: 12px (btn2 11px), 15px text — two buttons side by side (gold account)
 */
export type ButtonSize = 'sm' | 'compact' | 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2.5 rounded-button font-body font-semibold leading-[1.2] transition-colors duration-150'

const primarySize: Record<ButtonSize, string> = {
  sm: 'px-0 py-[11px] text-[14px]',
  compact: 'p-3 text-[15px]',
  md: 'px-5 py-[14px] text-[15px]',
  lg: 'px-[10px] py-[18px] text-[15px]',
}
const secondarySize: Record<ButtonSize, string> = {
  sm: 'px-0 py-[10px] text-[14px]',
  compact: 'p-[11px] text-[15px]',
  md: 'px-5 py-[13px] text-[15px]',
  lg: 'px-[10px] py-[17px] text-[15px]',
}

export function primaryButtonClass(size: ButtonSize = 'md'): string {
  return [
    base,
    primarySize[size],
    'bg-primary text-on-dark hover:bg-primary-dark active:bg-primary-dark',
    'disabled:bg-line disabled:text-muted',
  ].join(' ')
}

export function secondaryButtonClass(size: ButtonSize = 'md'): string {
  return [
    base,
    secondarySize[size],
    'border-[1.5px] border-primary bg-surface text-primary',
    'hover:bg-primary-tint active:border-primary-dark active:bg-primary-tint active:text-primary-dark',
    'disabled:border-line disabled:bg-surface disabled:text-muted',
  ].join(' ')
}
