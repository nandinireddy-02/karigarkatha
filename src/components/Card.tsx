import type { ReactNode } from 'react'

import { cn } from '../lib/cn'

export type CardTone = 'default' | 'selected' | 'danger' | 'warning' | 'success' | 'info' | 'note' | 'neutral'

const toneClass: Record<CardTone, string> = {
  default: 'bg-surface border-line',
  // Selected: primaryTint fill + 2px primary border (1px border + 1px inset ring → no layout shift).
  selected: 'bg-primary-tint border-primary ring-1 ring-inset ring-primary',
  danger: 'bg-danger-tint border-danger-border',
  warning: 'bg-gold-tint border-gold-border',
  success: 'bg-success-tint border-success-border',
  info: 'bg-primary-tint border-line',
  /** Green info note (approved design: primaryTint with a soft green border). */
  note: 'bg-primary-tint border-primary-border',
  /** Grey note (approved design: #F1F3F0 with the hairline border). */
  neutral: 'bg-neutral-tint border-line',
}

type CardProps = {
  children: ReactNode
  tone?: CardTone
  padding?: 'none' | 'md' | 'lg'
  /** Gap between children in px (approved designs use 4, 8 and 10). */
  gap?: 0 | 4 | 8 | 10
  /** Lay children out in a row, spaced apart (summary cards such as "Gold given … Due"). */
  row?: boolean
  className?: string
  onClick?: () => void
  /** For selectable cards (karigar / order pickers). */
  pressed?: boolean
  ariaLabel?: string
}

/**
 * Base card: white, 1px `line` border, radius 14, no heavy shadow.
 * Renders a real <button> when clickable so it is keyboard accessible.
 */
export function Card({
  children,
  tone = 'default',
  padding = 'md',
  gap = 4,
  row = false,
  className,
  onClick,
  pressed,
  ariaLabel,
}: CardProps) {
  const classes = cn(
    'flex w-full rounded-card border text-left',
    row ? 'flex-row justify-between' : 'flex-col',
    { 0: 'gap-0', 4: 'gap-1', 8: 'gap-2', 10: 'gap-2.5' }[gap],
    'transition-[background-color,border-color,box-shadow] duration-150 ease-standard',
    toneClass[tone],
    padding === 'md' && 'px-[14px] py-3',
    padding === 'lg' && 'p-5',
    onClick && 'hover:shadow-soft active:brightness-[0.985]',
    className,
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={ariaLabel} className={classes}>
        {children}
      </button>
    )
  }
  return (
    <div className={classes} aria-label={ariaLabel}>
      {children}
    </div>
  )
}
