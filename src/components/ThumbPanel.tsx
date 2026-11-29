import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'framer-motion'
import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

import { cn } from '../lib/cn'
import { haptic } from '../lib/haptics'
import { timing } from '../theme/tokens'
import { AnimatedCheck } from './AnimatedCheck'
import { FingerprintGlyph } from './icons'

export type ThumbState = 'waiting' | 'scanning' | 'matched' | 'failed'

type ThumbPanelProps = {
  state: ThumbState
  /** First name is enough, e.g. "Suresh". */
  karigarName?: string
  /** Override the title / message for any state. */
  titles?: Partial<Record<ThumbState, string>>
  messages?: Partial<Record<ThumbState, string>>
  /** Extra content under the panel. */
  details?: ReactNode
  onRetry?: () => void
  /** Fallback when the thumb cannot be read (SPEC: thumb or OTP). */
  onUseOtp?: () => void
  /** Makes the panel tappable (used to simulate the counter box in the demo). */
  onPress?: () => void
  /** Vibrate on match / fail. Off for decorative previews. */
  haptics?: boolean
  /** 16px padding (Add karigar) instead of 18px (handover). */
  compact?: boolean
}

const look: Record<ThumbState, { panel: string; title: string; message: string; icon: string }> = {
  waiting: { panel: 'border-dashed border-gold bg-gold-tint', title: 'text-gold-text', message: 'text-gold-deep', icon: 'text-gold' },
  scanning: { panel: 'border-dashed border-gold bg-gold-tint', title: 'text-gold-text', message: 'text-gold-deep', icon: 'text-gold' },
  matched: { panel: 'border-solid border-success bg-success-tint', title: 'text-success', message: 'text-ink', icon: '' },
  failed: { panel: 'border-solid border-danger bg-danger-tint', title: 'text-danger', message: 'text-ink', icon: 'text-danger' },
}

/**
 * Approved design: 2px dashed gold border on goldTint, centred, 44 fingerprint,
 * bold gold-text title and a 13px line. States: waiting (soft pulse) ·
 * scanning (scan line) · matched (green + drawn tick + light haptic) · failed (red + shake + "Try again").
 */
export function ThumbPanel({
  state,
  karigarName = 'him',
  titles,
  messages,
  details,
  onRetry,
  onUseOtp,
  onPress,
  haptics = true,
  compact = false,
}: ThumbPanelProps) {
  const l = look[state]
  const [scope, animate] = useAnimate<HTMLElement>()
  const reduceMotion = useReducedMotion()

  const prev = useRef(state)
  useEffect(() => {
    if (prev.current === state) return
    prev.current = state
    if (state === 'matched') {
      if (haptics) haptic(12)
    } else if (state === 'failed') {
      if (haptics) haptic([18, 40, 18])
      if (!reduceMotion && scope.current) {
        animate(scope.current, { x: [0, -6, 6, -4, 4, -2, 0] }, { duration: 0.42, ease: 'easeOut' })
      }
    }
  }, [state, animate, scope, reduceMotion, haptics])

  const title =
    titles?.[state] ??
    {
      waiting: `Waiting for ${karigarName}'s thumb…`,
      scanning: 'Reading thumbprint…',
      matched: `Thumb matched · ${karigarName}`,
      failed: 'Thumb not recognised',
    }[state]
  const message =
    messages?.[state] ??
    {
      waiting: 'Box screen shows the same weight',
      scanning: 'Keep the thumb still on the box',
      matched: 'Handover confirmed by thumbprint',
      failed: 'The print did not match. Ask him to press firmly and try again.',
    }[state]

  const body = (
    <>
      <span className="flex h-11 items-center justify-center">
        <ThumbIcon state={state} className={l.icon} />
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={`${state}-${title}`}
          className="flex flex-col items-center gap-2"
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: timing.fast }}
        >
          <span className={cn('font-semibold', l.title)}>{title}</span>
          <span className={cn('text-center text-[13px]', l.message)}>{message}</span>
        </motion.span>
      </AnimatePresence>
    </>
  )

  const panelClass = cn(
    'flex w-full flex-col items-center gap-2 rounded-card border-2 text-center transition-colors duration-250',
    compact ? 'p-4' : 'p-[18px]',
    l.panel,
  )

  return (
    <section ref={scope} aria-live="polite" aria-label="Thumbprint" className="flex flex-col gap-2">
      {onPress ? (
        <button type="button" onClick={onPress} className={cn(panelClass, 'cursor-pointer')}>
          {body}
        </button>
      ) : (
        <div className={panelClass}>{body}</div>
      )}
      {details}
      {state === 'failed' && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-2 self-center rounded-button border-[1.5px] border-danger bg-surface px-5 py-[13px] text-[15px] font-semibold text-danger hover:bg-danger-tint"
        >
          <RefreshCw aria-hidden="true" className="size-[18px]" />
          Try again
        </button>
      )}
      {onUseOtp && (state === 'waiting' || state === 'failed') && (
        <button
          type="button"
          onClick={onUseOtp}
          className="self-center px-3 py-2 text-[14px] font-semibold text-gold-text hover:underline"
        >
          Use OTP instead
        </button>
      )}
    </section>
  )
}

function ThumbIcon({ state, className }: { state: ThumbState; className: string }) {
  if (state === 'matched') return <AnimatedCheck size={44} label="Matched" />

  if (state === 'scanning') {
    return (
      <span className={cn('relative inline-flex size-11 items-center justify-center', className)}>
        <FingerprintGlyph size={44} />
        <motion.span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-0.5 rounded-full bg-gold shadow-[0_0_8px_var(--color-gold)]"
          animate={{ y: [0, 42, 0] }}
          transition={{ duration: 1.8, ease: 'easeInOut', repeat: Infinity }}
        />
      </span>
    )
  }

  if (state === 'failed') return <FingerprintGlyph size={44} className={className} />

  // waiting — soft pulse
  return (
    <motion.span
      className={cn('inline-flex', className)}
      animate={{ scale: [1, 1.06, 1], opacity: [1, 0.75, 1] }}
      transition={{ duration: 1.8, ease: 'easeInOut', repeat: Infinity }}
    >
      <FingerprintGlyph size={44} />
    </motion.span>
  )
}
