import type { ReactNode } from 'react'

/**
 * Order timeline (approved design): a 2px rail on the left (6px in, 14px padding),
 * 12px gaps; each event is a 12px muted "date · time · who" line over 14px text.
 */
export function Timeline({ children }: { children: ReactNode }) {
  return <ol className="ml-1.5 flex flex-col gap-3 border-l-2 border-line-strong pl-[14px]">{children}</ol>
}

/** One event. Put the bold part of the text in <b>. */
export function TimelineEntry({ meta, children }: { meta: string; children: ReactNode }) {
  return (
    <li>
      <p className="text-[12px] text-muted tabular-nums">{meta}</p>
      <p className="text-[14px]">{children}</p>
    </li>
  )
}

/** Karigar reply as a green note card: meta, transcript, "Translated from …". */
export function TimelineReply({ meta, quote, footnote }: { meta: string; quote: string; footnote?: string }) {
  return (
    <li className="flex flex-col gap-1.5 rounded-card border border-primary-border bg-primary-tint px-[14px] py-3">
      <p className="text-[12px] text-muted tabular-nums">{meta}</p>
      <p className="text-[14px]">“{quote}”</p>
      {footnote && <p className="text-[12px] text-primary">{footnote}</p>}
    </li>
  )
}

/** Red 12px warning at the end of the timeline, e.g. "Wedding is on 2 Dec — no buffer". */
export function TimelineWarning({ children }: { children: ReactNode }) {
  return (
    <li>
      <p className="text-[12px] font-semibold text-danger">{children}</p>
    </li>
  )
}
