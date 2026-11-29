import { useCallback, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { LiveScalePanel } from '../../components/LiveScalePanel'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { StepHeader } from '../../components/StepHeader'
import { SummaryRows } from '../../components/SummaryRows'
import { givenFor, itemNoun } from '../../data/selectors'
import { demoReturnWeights, useSimulatedScale } from '../../data/services/scale'
import { useAppStore } from '../../data/store'
import { grams } from '../../lib/format'

/** Receive piece 2/3 — weigh the finished piece; the running balance updates live. */
export function Screen42ReceivePiece() {
  const navigate = useNavigate()
  const draft = useAppStore((s) => s.receive)
  const order = useAppStore((s) => s.orders.find((o) => o.no === s.receive?.orderNo))
  const ledger = useAppStore((s) => s.ledger)
  const demoReturn = useAppStore((s) => s.demoReturn)
  const savePiece = useAppStore((s) => s.savePiece)

  const given = order ? givenFor(ledger, order.no) : 0
  const target = order ? demoReturnWeights(given, order.wastagePct, demoReturn).piece : 0
  const reading = useSimulatedScale(target, !!order)
  const [stable, setStable] = useState(false)
  const onStableChange = useCallback((s: boolean) => setStable(s), [])

  if (!draft || !order) return <Navigate to={paths.receive} replace />

  return (
    <Screen>
      <StepHeader
        flow="Receive piece"
        step={2}
        totalSteps={3}
        onBack={() => navigate(orderPaths.receive(order.no), { replace: true })}
      />
      <ScreenBody>
        <p className="text-[14px] text-muted">
          Weigh the <b className="text-ink">finished {itemNoun(order)}</b>
        </p>
        <LiveScalePanel grams={reading} onStableChange={onStableChange} />
        <Card gap={8}>
          <SummaryRows
            gap={8}
            rows={[
              { label: 'Gold given', value: grams(given) },
              { label: 'Piece', value: grams(reading) },
            ]}
            total={{ label: 'Still with karigar', value: grams(given - reading) }}
          />
        </Card>
        <Spacer />
        <PrimaryButton
          label="Save & weigh scrap"
          disabled={!stable || reading <= 0}
          onClick={() => {
            savePiece(reading)
            navigate(paths.receiveScrap)
          }}
        />
      </ScreenBody>
    </Screen>
  )
}
