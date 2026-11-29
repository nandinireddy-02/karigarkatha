import { useId, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { orderNoFromParam, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { FieldLabel, inputClass } from '../../components/Field'
import { OrderCard } from '../../components/OrderCard'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { StepHeader } from '../../components/StepHeader'
import { givenFor, openJobs, orderTitle } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { grams, percent, shortDate } from '../../lib/format'

/** Receive piece 1/3 — which open job is coming back. */
export function Screen41ReceivePick() {
  const navigate = useNavigate()
  const back = useBack(paths.home)
  const selectId = useId()
  const [params] = useSearchParams()
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const draft = useAppStore((s) => s.receive)
  const startReceive = useAppStore((s) => s.startReceive)

  const withJobs = useMemo(
    () => karigars.filter((k) => openJobs(orders, ledger, k.id).length > 0),
    [karigars, orders, ledger],
  )
  // Preselect from the URL (?order=A-121, from an order), then the last draft, then the first karigar.
  const preset = orders.find((o) => o.no === orderNoFromParam(params.get('order') ?? undefined)) ?? orders.find((o) => o.no === draft?.orderNo)
  const [karigarId, setKarigarId] = useState(preset?.karigarId ?? withJobs[0]?.id)
  const [picked, setPicked] = useState(preset?.no)

  const jobs = useMemo(() => (karigarId ? openJobs(orders, ledger, karigarId) : []), [orders, ledger, karigarId])
  const orderNo = jobs.some((o) => o.no === picked) ? picked : jobs[0]?.no

  return (
    <Screen>
      <StepHeader flow="Receive piece" step={1} totalSteps={3} onBack={back} />
      <ScreenBody>
        <FieldLabel htmlFor={selectId}>Karigar</FieldLabel>
        <select
          id={selectId}
          className={cn(inputClass, 'cursor-pointer appearance-none')}
          value={karigarId ?? ''}
          disabled={withJobs.length === 0}
          onChange={(e) => setKarigarId(e.target.value)}
        >
          {withJobs.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>

        <p className="mt-1 text-[12px] font-medium text-muted">His open jobs</p>
        {jobs.map((o) => (
          <OrderCard
            key={o.no}
            title={orderTitle(o)}
            aside={o.purity ?? undefined}
            subtitle={[
              `Given ${grams(givenFor(ledger, o.no))}`,
              o.wastagePct !== null && `wastage ${percent(o.wastagePct)}`,
              `due ${shortDate(o.due)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            selected={o.no === orderNo}
            onClick={() => setPicked(o.no)}
          />
        ))}
        {withJobs.length === 0 && (
          <Card tone="neutral">
            <p className="text-[13px] text-muted">No gold is out right now, so there is nothing to receive.</p>
          </Card>
        )}

        <Spacer />
        <PrimaryButton
          label="Weigh returned piece"
          disabled={!karigarId || !orderNo}
          onClick={() => {
            if (!karigarId || !orderNo) return
            startReceive(karigarId, orderNo)
            navigate(paths.receivePiece)
          }}
        />
      </ScreenBody>
    </Screen>
  )
}
