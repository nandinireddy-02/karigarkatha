import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Buttons } from './sections/Buttons'
import { AlertCards, KarigarCards, OrderCards } from './sections/Cards'
import { Chips } from './sections/Chips'
import { ColourTokens, Typography } from './sections/Foundations'
import { BottomNavDemo, StepHeaders } from './sections/Navigation'
import { Ledger, Loading, Timeline } from './sections/Records'
import { Scale } from './sections/Scale'
import { Summaries } from './sections/Summary'
import { Check, Thumb } from './sections/Thumb'

const sections = [
  ColourTokens,
  Typography,
  Buttons,
  Chips,
  KarigarCards,
  OrderCards,
  AlertCards,
  Summaries,
  Scale,
  Thumb,
  Check,
  StepHeaders,
  Ledger,
  Timeline,
  BottomNavDemo,
  Loading,
]

/**
 * Dev-only design review: every shared component in every state, with SPEC.md
 * demo data. Registered only in development and not linked from anywhere.
 */
export function GalleryPage() {
  return (
    <div className="min-h-dvh bg-ground">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-end justify-between gap-4 px-5 py-7">
          <div>
            <p className="type-overline text-gold">Design review · dev only</p>
            <h1 className="mt-1 type-title-24 text-ink">Component gallery</h1>
            <p className="mt-1 max-w-xl type-body text-muted">
              Every shared component in all of its states, using the demo data from the spec. Interactive demos say
              “try it”.
            </p>
          </div>
          <Link to="/app" className="inline-flex items-center gap-1.5 type-strong-sm text-primary hover:underline">
            Open the app <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1360px] grid-cols-1 justify-items-start gap-x-12 gap-y-14 px-5 py-10 md:grid-cols-2 xl:grid-cols-3">
        {sections.map((Section, i) => (
          <Section key={i} />
        ))}
      </main>
    </div>
  )
}
