import { Card } from '../../components/Card'
import { SummaryRows } from '../../components/SummaryRows'
import { grams, inr } from '../../lib/format'
import { a121, sureshBalanceBefore } from '../demoData'
import { GallerySection, StateLabel } from '../Section'

export function Summaries() {
  const { given, wastagePct } = a121
  const allowed = (given * wastagePct) / 100

  return (
    <GallerySection name="SummaryRows" usedIn="Weigh & confirm, Gold issued, Month-end draft">
      <StateLabel>Weigh & confirm · 4px rows</StateLabel>
      <Card>
        <SummaryRows
          rows={[
            { label: 'Allowed wastage (2%)', value: `up to ${grams(allowed)}` },
            { label: 'New balance', value: grams(sureshBalanceBefore + given) },
          ]}
        />
      </Card>

      <StateLabel>Gold issued · 8px rows, green values</StateLabel>
      <Card gap={8}>
        <SummaryRows
          gap={8}
          rows={[
            { label: 'Confirmed by', value: 'Thumbprint · 10:42' },
            { label: 'Slip', value: 'Printed', tone: 'success' },
            { label: 'Receipt', value: 'Sent on WhatsApp (Bengali)', tone: 'success' },
            { label: 'His balance', value: grams(sureshBalanceBefore + given) },
          ]}
        />
      </Card>

      <StateLabel>With a total · unknown money shows placeholders</StateLabel>
      <Card>
        <SummaryRows
          rows={[
            { label: 'Labour', value: inr(null) },
            { label: 'Extra-loss adjustment', value: inr(null) },
          ]}
          total={{ label: 'Total due', value: inr(null) }}
        />
      </Card>
    </GallerySection>
  )
}
