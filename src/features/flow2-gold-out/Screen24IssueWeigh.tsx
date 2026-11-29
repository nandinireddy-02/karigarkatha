import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { TextField } from '../../components/Field'
import { LiveScalePanel } from '../../components/LiveScalePanel'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { StepHeader } from '../../components/StepHeader'
import { SummaryRows } from '../../components/SummaryRows'
import { ThumbPanel, type ThumbState } from '../../components/ThumbPanel'
import { balanceOf } from '../../data/selectors'
import { useSimulatedScale } from '../../data/services/scale'
import { useAppStore } from '../../data/store'
import { grams, percent } from '../../lib/format'

/** What the simulated scale settles on (SPEC demo: 50.000 g out for #A-121). */
const DEMO_SCALE_GRAMS = 50

/** Issue gold 3/3 — live weight from the scale, then the karigar's thumb. */
export function Screen24IssueWeigh() {
  const navigate = useNavigate()
  const commitIssue = useAppStore((s) => s.commitIssue)
  // Snapshot when the screen opens: committing clears the draft and adds the new entry,
  // and the screen must keep showing the handover as it was until it moves on.
  const [snap] = useState(() => {
    const s = useAppStore.getState()
    const draft = s.issue
    return {
      draft,
      karigar: s.karigars.find((k) => k.id === draft?.karigarId),
      balanceBefore: draft ? balanceOf(s.ledger, draft.karigarId) : 0,
    }
  })
  const { draft, karigar, balanceBefore } = snap

  // Manual fallback: scale without a data port.
  const [manualOpen, setManualOpen] = useState(false)
  const [manualText, setManualText] = useState('')
  const [manualGrams, setManualGrams] = useState<number | null>(null)

  const scaleReading = useSimulatedScale(DEMO_SCALE_GRAMS, !manualOpen)
  const reading = manualGrams ?? (manualOpen ? 0 : scaleReading)

  const [stable, setStable] = useState(false)
  const onStableChange = useCallback((s: boolean) => setStable(s), [])
  const ready = reading > 0 && (manualGrams !== null || stable)

  // Counter box (simulated): once the weight is stable, the karigar's thumb is read and matched.
  const [thumb, setThumb] = useState<ThumbState>('waiting')
  const [committed, setCommitted] = useState(false)
  useEffect(() => {
    if (!ready || committed) return
    const t1 = window.setTimeout(() => setThumb('scanning'), 1200)
    const t2 = window.setTimeout(() => {
      setThumb('matched')
      setCommitted(true)
      commitIssue(reading, manualGrams !== null)
    }, 2600)
    return () => [t1, t2].forEach((t) => window.clearTimeout(t))
  }, [ready, committed, reading, manualGrams, commitIssue])

  // Hold the matched state for a moment, then show the receipt screen.
  useEffect(() => {
    if (!committed) return
    const t = window.setTimeout(() => navigate(paths.issueDone, { replace: true }), 1000)
    return () => window.clearTimeout(t)
  }, [committed, navigate])

  if (!draft) return <Navigate to={paths.issueWho} replace />
  const wastagePct = draft.wastagePct
  const firstName = karigar?.name.split(' ')[0] ?? 'him'

  return (
    <Screen>
      <StepHeader flow="Issue gold" step={3} totalSteps={3} onBack={() => navigate(paths.issueTerms)} />
      <ScreenBody>
        <p className="text-[14px] text-muted">{manualGrams !== null ? 'Weight entered manually' : 'Place gold on the scale'}</p>
        <LiveScalePanel
          grams={reading}
          label={manualGrams !== null ? 'ENTERED MANUALLY' : 'LIVE FROM SCALE'}
          stable={manualGrams !== null ? true : undefined}
          onStableChange={onStableChange}
        />
        <Card>
          <SummaryRows
            rows={[
              { label: `Allowed wastage (${percent(wastagePct)})`, value: `up to ${grams((reading * wastagePct) / 100)}` },
              { label: 'New balance', value: grams(balanceBefore + reading) },
            ]}
          />
        </Card>
        <ThumbPanel state={thumb} karigarName={firstName} />

        <Spacer />
        {manualOpen && manualGrams === null ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              const n = parseFloat(manualText)
              if (Number.isFinite(n) && n > 0) setManualGrams(Math.round(n * 1000) / 1000)
            }}
          >
            <TextField
              label="Weight (g), from the scale display"
              inputMode="decimal"
              placeholder="0.000"
              autoFocus
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
            />
            <PrimaryButton type="submit" label="Use this weight" disabled={!(parseFloat(manualText) > 0)} />
          </form>
        ) : (
          manualGrams === null && (
            <SecondaryButton label="No data port? Enter weight manually" onClick={() => setManualOpen(true)} />
          )
        )}
      </ScreenBody>
    </Screen>
  )
}
