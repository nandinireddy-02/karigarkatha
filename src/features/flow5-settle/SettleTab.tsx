import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

import { settlePaths } from '../../app/paths'
import { BottomNav } from '../../components/BottomNav'
import { OrderCard } from '../../components/OrderCard'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { firstName, monthStatement } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { grams, inr } from '../../lib/format'
import { statementMoney, statusLabel } from './settleText'

/** Settle tab — this month's statements drafted by the agent. */
export function SettleTab() {
  const navigate = useNavigate()
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)

  const rows = useMemo(
    () =>
      settlements.flatMap((st) => {
        const k = karigars.find((x) => x.id === st.karigarId)
        if (!k) return []
        return [{ st, k, statement: monthStatement(ledger, orders, k.id, today()) }]
      }),
    [settlements, karigars, ledger, orders],
  )
  const period = monthStatement(ledger, orders, '', today()).period

  return (
    <Screen>
      <ScreenBar>Settle</ScreenBar>
      <ScreenBody>
        <p className="text-[13px] text-muted">{period} statements · drafted by the AI agent, approved by both sides</p>
        {rows.map(({ st, k, statement }) => {
          const s = statusLabel(st.status, firstName(k))
          return (
            <OrderCard
              key={`${st.karigarId}-${st.period}`}
              title={k.name}
              aside={s.label}
              asideTone={s.tone}
              subtitle={`Still with him ${grams(statement.closing)} · due ${inr(statementMoney(statement).total)}`}
              onClick={() => navigate(settlePaths.statement(k.id))}
            />
          )
        })}
        {rows.length === 0 && <p className="text-[13px] text-muted">No statements this month yet.</p>}
        <Spacer />
        <BottomNav />
      </ScreenBody>
    </Screen>
  )
}
