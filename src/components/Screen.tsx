import type { ReactNode } from 'react'

import { cn } from '../lib/cn'

/** Centred content column used by every screen. */
export const screenColumn = 'mx-auto w-full max-w-[720px]'

/**
 * Full-screen scaffolding from the approved designs. The bar and background span the
 * window; the content sits in a centred column (`screenColumn`) so it stays readable on wide screens.
 *
 * - Screen: white, 16px Inter, normal line height (as in the HTML designs)
 * - ScreenBar (.bar): 20/18/12 padding, hairline below, Space Grotesk 600 17
 * - ScreenBody (.bd): 16/18 padding, 12px column gap, grows to fill
 * - Spacer: pushes the main action to the bottom
 */
export function Screen({
  children,
  className,
  background = 'surface',
}: {
  children: ReactNode
  className?: string
  /** WhatsApp previews use the chat wallpaper colour. */
  background?: 'surface' | 'whatsapp'
}) {
  return (
    <div
      className={cn(
        'flex min-h-full flex-1 flex-col font-body text-[16px] [line-height:normal] text-ink',
        background === 'whatsapp' ? 'bg-whatsapp-chat' : 'bg-surface',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function ScreenBar({
  children,
  onBack,
  aside,
}: {
  children: ReactNode
  /** Shows the muted "←" before the title. */
  onBack?: () => void
  /** Right-aligned element (e.g. "Box online"). */
  aside?: ReactNode
}) {
  return (
    <header className="border-b border-line px-[18px] pt-5 pb-3 font-heading text-[17px] font-semibold">
      <div className={cn(screenColumn, 'flex items-center gap-[10px]')}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="relative text-muted after:absolute after:-inset-3 hover:text-ink"
          >
            ←
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate">{children}</h1>
        {aside}
      </div>
    </header>
  )
}

export function ScreenBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(screenColumn, 'flex flex-1 flex-col gap-3 px-[18px] py-4', className)}>{children}</div>
}

export function Spacer() {
  return <div className="flex-1" aria-hidden="true" />
}
