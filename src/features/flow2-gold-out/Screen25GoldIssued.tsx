import { Navigate, useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { SuccessBadge } from '../../components/SuccessBadge'
import { SummaryRows } from '../../components/SummaryRows'
import type { Karigar } from '../../data/models'
import { useAppStore } from '../../data/store'
import { entryNoLabel, grams, time24 } from '../../lib/format'

function receiptText(k: Karigar | undefined): string {
  if (!k) return 'Sent'
  const lang = k.language ? ` (${k.language})` : ''
  switch (k.channel) {
    case 'whatsapp':
      return `Sent on WhatsApp${lang}`
    case 'sms':
      return `Sent by SMS${lang}`
    case 'voice':
      return `Voice call${lang}`
    case 'none':
      return 'Slip only (no phone)'
  }
}

/** Gold issued — locked ledger entry, paper slip and phone receipt. */
export function Screen25GoldIssued() {
  const navigate = useNavigate()
  const result = useAppStore((s) => s.lastIssue)
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === s.lastIssue?.karigarId))

  if (!result) return <Navigate to={paths.home} replace />

  return (
    <Screen>
      <ScreenBar>Gold issued</ScreenBar>
      <ScreenBody className="items-center text-center">
        <div className="mt-3">
          <SuccessBadge />
        </div>
        <h2 className="font-heading text-[24px] font-bold tabular-nums">{grams(result.grams)} given</h2>
        <p className="text-[14px] text-muted">
          to {karigar?.name} · {result.orderNo} · {result.purity}
        </p>
        <Card gap={8} className="text-left">
          <SummaryRows
            gap={8}
            rows={[
              { label: 'Confirmed by', value: `Thumbprint · ${time24(result.at)}` },
              { label: 'Slip', value: 'Printed', tone: 'success' },
              { label: 'Receipt', value: receiptText(karigar), tone: 'success' },
              { label: 'His balance', value: grams(result.balanceAfter) },
            ]}
          />
        </Card>
        <p className="text-[12px] text-muted">
          Entry {entryNoLabel(result.entryNo)} added to shared ledger · cannot be edited
        </p>
        <Spacer />
        <PrimaryButton label="Done" onClick={() => navigate(paths.home)} />
        <SecondaryButton label="Issue more gold" onClick={() => navigate(paths.issueWho)} />
      </ScreenBody>
    </Screen>
  )
}
