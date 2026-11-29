import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { TextField } from '../../components/Field'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { SummaryRows } from '../../components/SummaryRows'
import { monthStatement } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { grams, inr } from '../../lib/format'
import { Screen55ApprovedPaid } from './Screen55ApprovedPaid'
import { sentLine, statementMoney } from './settleText'
import { useRouteKarigar } from './useRouteKarigar'

/** Month-end statement route: the agent's draft until the owner approves, then approvals & payment. */
export function Screen54MonthEndDraft() {
  const { id, karigar, first } = useRouteKarigar()
  const back = useBack(paths.settle)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const statement = useMemo(() => monthStatement(ledger, orders, id, today()), [ledger, orders, id])
  const settlement = useAppStore((s) => s.settlements.find((x) => x.karigarId === id && x.period === statement.period))
  const approve = useAppStore((s) => s.approveStatement)
  const raiseQuestion = useAppStore((s) => s.raiseQuestion)
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')

  if (!karigar) return <Navigate to={paths.settle} replace />
  if (settlement && settlement.status !== 'draft') {
    return <Screen55ApprovedPaid karigar={karigar} statement={statement} settlement={settlement} onBack={back} />
  }

  const money = statementMoney(statement)
  const still = statement.openOrderNos.length ? `Still with him (${statement.openOrderNos.join(', ')} open)` : 'Still with him'
  const jobs = statement.jobsClosed === 1 ? '1 job closed' : `${statement.jobsClosed} jobs closed`

  return (
    <Screen>
      <ScreenBar onBack={back}>{statement.period} statement</ScreenBar>
      <ScreenBody className="gap-2.5">
        <span className="self-start rounded-full bg-gold-tint px-2.5 py-1 text-[12px] font-semibold text-gold-text">
          Draft by AI agent · needs approval
        </span>
        <Card gap={8}>
          <p className="text-[12px] font-medium text-muted">Gold</p>
          <SummaryRows
            gap={8}
            rows={[
              { label: 'Opening balance', value: grams(statement.opening) },
              { label: 'Given this month', value: grams(statement.given) },
              { label: 'Returned + allowed wastage', value: grams(statement.returned) },
            ]}
            total={{ label: still, value: grams(statement.closing), labelTone: 'ink' }}
          />
        </Card>
        <Card gap={8}>
          <p className="text-[12px] font-medium text-muted">Money</p>
          <SummaryRows
            gap={8}
            rows={[
              { label: `Labour · ${jobs}`, value: inr(money.labour) },
              {
                label: statement.flaggedGrams > 0 ? `Extra loss adjustment · ${grams(statement.flaggedGrams)}` : 'Extra loss adjustment',
                value: inr(money.extra),
              },
            ]}
            total={{ label: `Due to ${first}`, value: inr(money.total), labelTone: 'strong' }}
          />
        </Card>
        <p className="text-[12px] text-muted">{sentLine(karigar)}</p>
        {settlement?.question && (
          <Card tone="neutral">
            <p className="text-[13px] font-semibold">Your question</p>
            <p className="text-[13px] text-muted">
              “{settlement.question}” · the agent passed it on to {first}. The draft stays open until you both approve.
            </p>
          </Card>
        )}
        {asking && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (!question.trim()) return
              raiseQuestion(id, statement.period, question.trim())
              setAsking(false)
              setQuestion('')
            }}
          >
            <TextField label="Your question" autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} />
            <PrimaryButton type="submit" label="Send question" disabled={!question.trim()} />
          </form>
        )}

        <Spacer />
        <PrimaryButton label="Approve statement" onClick={() => approve(id, statement.period)} />
        {!asking && <SecondaryButton label="Raise a question" onClick={() => setAsking(true)} />}
      </ScreenBody>
    </Screen>
  )
}
