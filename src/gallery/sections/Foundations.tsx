import { useState } from 'react'

import { Card } from '../../components/Card'
import { grams } from '../../lib/format'
import { swatches } from '../../theme/tokens'
import { GallerySection } from '../Section'

function readHex(cssVar: string): string {
  if (typeof window === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${cssVar}`).trim().toUpperCase()
}

export function ColourTokens() {
  // Read the live values from theme.css so this board can never drift from it.
  const [hex] = useState(() => Object.fromEntries(swatches.map(([, v]) => [v, readHex(v)])))
  return (
    <GallerySection name="Colour tokens" usedIn="every screen" wide>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7 xl:grid-cols-10">
        {swatches.map(([name, v]) => (
          <div key={name}>
            <div className="h-12 rounded-[10px] border border-line" style={{ background: `var(--color-${v})` }} />
            <div className="mt-1.5 type-caption font-semibold text-ink">{name}</div>
            <div className="type-caption text-muted tabular-nums">{hex[v]}</div>
          </div>
        ))}
      </div>
    </GallerySection>
  )
}

const specimens = [
  ['Space Grotesk 700 · 44 · tabular', 'type-number-44', '48.200 g'],
  ['Space Grotesk 700 · 30 · tabular', 'type-number-30', '115.900 g'],
  ['Space Grotesk 700 · 24 · screen title', 'type-title-24', 'Issue gold'],
  ['Space Grotesk 600 · 20', 'type-title-20', 'Needs attention'],
  ['Inter 600 · 15', 'type-strong', 'Suresh Das'],
  ['Inter 400 · 15 · body', 'type-body-lg', 'Gold is weighed by machine and confirmed by thumb.'],
  ['Inter 500 · 13 · label', 'type-label', 'Bengali · WhatsApp'],
  ['Inter 600 · 11.5 · overline', 'type-overline text-gold', 'Step 2 of 3'],
  ['Noto Sans Devanagari / Bengali fallback', 'type-body-lg', 'हिन्दी · বাংলা'],
] as const

export function Typography() {
  return (
    <GallerySection name="Typography" usedIn="every screen">
      <Card padding="lg">
        <div className="flex flex-col gap-3.5">
          {specimens.map(([spec, cls, sample]) => (
            <div key={spec}>
              <div className="type-caption text-muted">{spec}</div>
              <div className={cls}>{sample}</div>
            </div>
          ))}
          <div>
            <div className="type-caption text-muted">Tabular figures keep columns aligned</div>
            {[50, 1, 32.45, 111.111].map((g) => (
              <div key={g} className="text-right type-value">
                {grams(g)}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </GallerySection>
  )
}
