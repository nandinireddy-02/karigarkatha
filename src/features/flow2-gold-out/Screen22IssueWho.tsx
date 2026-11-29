import { useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { FieldLabel, inputClass } from '../../components/Field'
import { KarigarCard } from '../../components/KarigarCard'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { StepHeader } from '../../components/StepHeader'
import { channelLabels } from '../../data/mock/demoData'
import { balanceOf, ordersAwaitingGold } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, shortDate } from '../../lib/format'

/** Issue gold 1/3 — pick the karigar and the order. */
export function Screen22IssueWho() {
  const navigate = useNavigate()
  const searchId = useId()
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const draft = useAppStore((s) => s.issue)
  const startIssue = useAppStore((s) => s.startIssue)

  const [query, setQuery] = useState('')
  const [karigarId, setKarigarId] = useState(draft?.karigarId ?? karigars[0]?.id)
  const [pickedOrder, setPickedOrder] = useState<string | undefined>(draft?.orderNo)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? karigars.filter((k) => k.name.toLowerCase().includes(q)) : karigars
  }, [karigars, query])

  const awaiting = useMemo(() => (karigarId ? ordersAwaitingGold(orders, karigarId) : []), [orders, karigarId])
  // Default to the first order waiting for gold; a stale pick (other karigar) falls back too.
  const orderNo = awaiting.some((o) => o.no === pickedOrder) ? pickedOrder : awaiting[0]?.no

  return (
    <Screen>
      <StepHeader flow="Issue gold" step={1} totalSteps={3} onBack={() => navigate(paths.home)} />
      <ScreenBody>
        <FieldLabel htmlFor={searchId}>Karigar</FieldLabel>
        <input
          id={searchId}
          type="search"
          className={inputClass}
          placeholder="Search karigar…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {shown.map((k) => (
          <KarigarCard
            key={k.id}
            name={k.name}
            subtitle={`Balance ${grams(balanceOf(ledger, k.id))} · ${k.language ?? channelLabels[k.channel]}`}
            selected={k.id === karigarId}
            onClick={() => setKarigarId(k.id)}
          />
        ))}

        <p className="mt-1.5 text-[12px] font-medium text-muted">Order</p>
        {awaiting.map((o) => (
          <Card key={o.no} tone={o.no === orderNo ? 'selected' : 'default'} onClick={() => setPickedOrder(o.no)} pressed={o.no === orderNo}>
            <p className="font-semibold">
              {o.no}
              {o.item ? ` · ${o.item}` : ''}
            </p>
            <p className="text-[12px] text-muted">
              {o.wedding ? `Customer wedding: ${shortDate(o.wedding)}` : `Due ${shortDate(o.due)}`}
            </p>
          </Card>
        ))}
        <Card>
          <p className="font-semibold text-primary">+ New order</p>
        </Card>

        <Spacer />
        <PrimaryButton
          label="Next"
          disabled={!karigarId || !orderNo}
          onClick={() => {
            if (!karigarId || !orderNo) return
            startIssue(karigarId, orderNo)
            navigate(paths.issueTerms)
          }}
        />
      </ScreenBody>
    </Screen>
  )
}
