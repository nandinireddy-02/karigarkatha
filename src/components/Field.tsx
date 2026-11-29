import { useId, useRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'

import { cn } from '../lib/cn'

/** Approved design .in — 1px input border, radius 12, 12/14 padding, Inter 500 15. */
export const inputClass =
  'w-full rounded-button border border-input-border bg-surface px-[14px] py-3 font-body text-[15px] font-medium text-ink placeholder:text-muted focus:border-primary focus:outline-none focus-visible:outline-none focus:ring-1 focus:ring-primary'

/** Approved design .lbl — 12px muted 500. */
export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-[12px] font-medium text-muted">
      {children}
    </label>
  )
}

/** Label above an input, 4–6px apart (as in the designs). */
function Stack({ gap, children, className }: { gap: 4 | 6; children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col', gap === 6 ? 'gap-1.5' : 'gap-1', className)}>{children}</div>
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; gap?: 4 | 6; wrapperClassName?: string }

export function TextField({ label, gap = 4, wrapperClassName, className, id, ...rest }: TextFieldProps) {
  const auto = useId()
  const fieldId = id ?? auto
  return (
    <Stack gap={gap} className={wrapperClassName}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <input id={fieldId} className={cn(inputClass, className)} {...rest} />
    </Stack>
  )
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  options: ReadonlyArray<{ value: string; label: string }>
  wrapperClassName?: string
}

/** Looks exactly like a text input (as in the design), opens the native picker. */
export function SelectField({ label, options, wrapperClassName, className, id, ...rest }: SelectFieldProps) {
  const auto = useId()
  const fieldId = id ?? auto
  return (
    <Stack gap={4} className={wrapperClassName}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <select id={fieldId} className={cn(inputClass, 'cursor-pointer appearance-none', className)} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Stack>
  )
}

/** Shows the date as text ("10 Dec 2026") and opens the native date picker on tap. */
export function DateField({
  label,
  value,
  display,
  onChange,
}: {
  label: string
  /** yyyy-mm-dd */
  value: string
  display: string
  onChange: (isoDate: string) => void
}) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  return (
    <Stack gap={4}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <div className={cn(inputClass, 'pointer-events-none')} aria-hidden="true">
          {display}
        </div>
        <input
          id={id}
          ref={ref}
          type="date"
          value={value}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={() => ref.current?.showPicker?.()}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
    </Stack>
  )
}
