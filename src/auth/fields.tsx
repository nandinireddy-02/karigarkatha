import { motion } from 'framer-motion'
import { useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'

import { cn } from '../lib/cn'

/** Larger inputs for the desktop sign-up / sign-in forms. */
export const authInput =
  'w-full rounded-button border bg-surface px-4 py-3.5 font-body text-[16px] font-medium text-ink placeholder:text-muted/70 transition-colors focus:outline-none focus-visible:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-ground disabled:text-muted'

export function FieldShell({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string
  htmlFor?: string
  error?: string | null
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-[14px] font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="text-[13px] text-muted">{hint}</p>
      )}
    </div>
  )
}

type TextProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: ReactNode }

export function AuthTextField({ label, error, hint, className, id, ...rest }: TextProps) {
  const auto = useId()
  const fieldId = id ?? auto
  return (
    <FieldShell label={label} htmlFor={fieldId} error={error} hint={hint}>
      <input
        id={fieldId}
        aria-invalid={!!error || undefined}
        className={cn(authInput, error ? 'border-danger' : 'border-input-border', className)}
        {...rest}
      />
    </FieldShell>
  )
}

/** "+91" fixed prefix, digits only, max 10. */
export function MobileField({
  value,
  onChange,
  error,
  disabled,
  autoFocus,
}: {
  value: string
  onChange: (digits: string) => void
  error?: string | null
  disabled?: boolean
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <FieldShell label="Mobile number" htmlFor={id} error={error}>
      <div
        className={cn(
          'flex items-center rounded-button border bg-surface transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15',
          error ? 'border-danger' : 'border-input-border',
          disabled && 'bg-ground',
        )}
      >
        <span className="border-r border-line px-4 py-3.5 text-[16px] font-semibold text-muted">+91</span>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="98765 43210"
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={!!error || undefined}
          value={value.length > 5 ? `${value.slice(0, 5)} ${value.slice(5)}` : value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
          className="w-full min-w-0 bg-transparent px-4 py-3.5 font-body text-[16px] font-medium tracking-[0.02em] text-ink tabular-nums placeholder:text-muted/70 focus:outline-none focus-visible:outline-none disabled:text-muted"
        />
      </div>
    </FieldShell>
  )
}

/** Six code boxes over one real input (paste and SMS autofill work). Calls onComplete at 6 digits. */
export function OtpInput({
  value,
  onChange,
  onComplete,
  error,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  onComplete?: (v: string) => void
  error?: boolean
  disabled?: boolean
}) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <label htmlFor={id} className="sr-only">
        6-digit code
      </label>
      <input
        ref={ref}
        id={id}
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        disabled={disabled}
        value={value}
        aria-invalid={error || undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 6)
          onChange(v)
          if (v.length === 6) onComplete?.(v)
        }}
        className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <motion.div
        aria-hidden="true"
        className="grid grid-cols-6 gap-2 sm:gap-3"
        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.4 }}
      >
        {Array.from({ length: 6 }, (_, i) => {
          const active = focused && !disabled && (i === value.length || (i === 5 && value.length === 6))
          return (
            <span
              key={i}
              className={cn(
                'flex h-14 items-center justify-center rounded-button border bg-surface font-heading text-[24px] font-bold tabular-nums transition-colors',
                error ? 'border-danger' : active ? 'border-primary ring-2 ring-primary/15' : value[i] ? 'border-ink/40' : 'border-input-border',
                disabled && 'bg-ground text-muted',
              )}
            >
              {value[i] ?? ''}
            </span>
          )
        })}
      </motion.div>
    </div>
  )
}
