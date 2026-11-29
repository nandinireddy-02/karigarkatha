import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { LiveScalePanel } from '../../components/LiveScalePanel'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { StepHeader } from '../../components/StepHeader'
import { ThumbPanel, type ThumbState } from '../../components/ThumbPanel'
import { givenFor } from '../../data/selectors'
import { demoReturnWeights, useSimulatedScale } from '../../data/services/scale'
import { useAppStore } from '../../data/store'
import { grams } from '../../lib/format'

/** Receive piece 3/3 — weigh the scrap; the karigar confirms piece + scrap with one thumb. */
export function Screen43ReceiveScrap() {
  const navigate = useNavigate()
  const commitReceive = useAppStore((s) => s.commitReceive)
  const demoReturn = useAppStore((s) => s.demoReturn)
  // Snapshot when the screen opens: committing clears the draft.
  const [snap] = useState(() => {
    const s = useAppStore.getState()
    const draft = s.receive
    const order = s.orders.find((o) => o.no === draft?.orderNo)
    return {
      draft,
      order,
      karigar: s.karigars.find((k) => k.id === draft?.karigarId),
      given: order ? givenFor(s.ledger, order.no) : 0,
    }
  })
  const { draft, order, karigar, given } = snap
  const piece = draft?.piece ?? 0

  const [committed, setCommitted] = useState(false)
  const target = order ? demoReturnWeights(given, order.wastagePct, demoReturn).scrap : 0
  const reading = useSimulatedScale(target, !!order)

  const [stable, setStable] = useState(false)
  const onStableChange = useCallback((s: boolean) => setStable(s), [])
  const ready = stable && (reading > 0 || target === 0)

  // Counter box (simulated): once the scrap weight is stable, the thumb is read and matched.
  const [thumb, setThumb] = useState<ThumbState>('waiting')
  useEffect(() => {
    if (!ready || committed) return
    const t1 = window.setTimeout(() => setThumb('scanning'), 1200)
    const t2 = window.setTimeout(() => {
      setThumb('matched')
      setCommitted(true)
      commitReceive(reading)
    }, 2600)
    return () => [t1, t2].forEach((t) => window.clearTimeout(t))
  }, [ready, committed, reading, commitReceive])

  useEffect(() => {
    if (!committed) return
    const t = window.setTimeout(() => navigate(paths.receiveResult, { replace: true }), 1000)
    return () => window.clearTimeout(t)
  }, [committed, navigate])

  if (!draft || !order || draft.piece === null) return <Navigate to={paths.receive} replace />
  const firstName = karigar?.name.split(' ')[0] ?? 'Karigar'
  const both = `Piece ${grams(piece)} + scrap ${grams(reading)}`

  return (
    <Screen>
      <StepHeader flow="Receive piece" step={3} totalSteps={3} onBack={() => navigate(paths.receivePiece)} />
      <ScreenBody>
        <p className="text-[14px] text-muted">
          Weigh the <b className="text-ink">leftover scrap</b>
        </p>
        <LiveScalePanel grams={reading} onStableChange={onStableChange} />
        <ThumbPanel
          state={thumb}
          karigarName={firstName}
          titles={{ waiting: `${firstName}, confirm with your thumb` }}
          messages={{ waiting: both, scanning: both, matched: both }}
        />
        <Spacer />
        <SecondaryButton
          label="Cancel"
          disabled={committed}
          onClick={() => navigate(orderPaths.receive(order.no), { replace: true })}
        />
      </ScreenBody>
    </Screen>
  )
}
