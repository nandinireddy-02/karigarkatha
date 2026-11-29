import type { ReactNode } from 'react'

import { screenColumn } from '../../components/Screen'
import { cn } from '../../lib/cn'
import type { Message } from './messages'

/** Message text with bold parts. */
export function MessageBody({ message }: { message: Message }) {
  return (
    <p>
      {message.body.map((part, i) => (typeof part === 'string' ? part : <b key={i}>{part.b}</b>))}
    </p>
  )
}

/** The 12px "EN: …" line under a translated message. */
export function EnglishLine({ text }: { text?: string }) {
  if (!text) return null
  return <p className="border-t border-line pt-1.5 text-[12px] text-muted">{text}</p>
}

/** A full-width preview area with its own background; content in the centred column. */
export function PreviewArea({ className, children }: { className: string; children: ReactNode }) {
  return (
    <section className={cn('flex flex-1 flex-col', className)}>
      <div className={cn(screenColumn, 'flex flex-1 flex-col')}>{children}</div>
    </section>
  )
}
