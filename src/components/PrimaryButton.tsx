import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'

import { cn } from '../lib/cn'
import { primaryButtonClass, type ButtonSize } from './buttonStyles'

export type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'onAnimationStart' | 'onDrag' | 'onDragStart' | 'onDragEnd'
> & {
  label: string
  icon?: LucideIcon
  /** Shows a progress ring next to `loadingLabel` (never a spinner alone) and ignores taps. */
  loading?: boolean
  loadingLabel?: string
  /** Full width (default) or fit content. */
  expand?: boolean
  size?: ButtonSize
}

/** Filled green button, white 15/600, radius 12, 52 tall. Pressed → primaryDark. */
export function PrimaryButton({
  label,
  icon,
  loading = false,
  loadingLabel,
  expand = true,
  size = 'md',
  disabled,
  className,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      whileTap={disabled || loading ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.12 }}
      className={cn(primaryButtonClass(size), expand ? 'w-full' : 'w-auto', className)}
    >
      <ButtonContent label={loading ? (loadingLabel ?? label) : label} icon={icon} loading={loading} />
    </motion.button>
  )
}

/** Label row shared by PrimaryButton and SecondaryButton. */
export function ButtonContent({ label, icon: Icon, loading }: { label: string; icon?: LucideIcon; loading: boolean }) {
  return (
    <>
      {loading ? (
        <svg className="size-[18px] animate-spin" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
          <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      ) : (
        Icon && <Icon className="size-5" strokeWidth={2} aria-hidden="true" />
      )}
      <span className="truncate">{label}</span>
    </>
  )
}
