import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { CheckGlyph } from '../../components/icons'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import type { Karigar, Settlement } from '../../data/models'
import { channelPhrase, firstName, type Statement } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { dateTime24, entryNoLabel, inr } from '../../lib/format'
import { approvedVia, statementMoney } from './settleText'

type Step = { done: boolean; current: boolean; title: string; sub: string }

/** Approved & paid — both approvals logged; the owner records the payment. */
export function Screen55ApprovedPaid({
  karigar,
  statement,
  settlement,
  onBack,
}: {
  karigar: Karigar
  statement: Statement
  settlement: Settlement
  onBack: () => void
}) {
  const navigate = useNavigate()
  const markPaid = useAppStore((s) => s.markPaid)
  const first = firstName(karigar)
  const s = settlement
  const karigarDone = s.status === 'approved' || s.status === 'paid'
  const paid = s.status === 'paid'
  const reach = channelPhrase(karigar)

  const steps: Step[] = [
    { done: true, current: false, title: 'You approved', sub: s.ownerApprovedAt ? dateTime24(s.ownerApprovedAt) : '' },
    karigarDone
      ? {
          done: true,
          current: false,
          title: `${first} approved`,
          sub: `${approvedVia(karigar)}${s.karigarApprovedAt ? ` · ${dateTime24(s.karigarApprovedAt)}` : ''}`,
        }
      : { done: false, current: true, title: `Waiting for ${first}`, sub: reach ? `Statement sent ${reach}` : 'Statement printed on his slip' },
    paid
      ? {
          done: true,
          current: false,
          title: 'Paid',
          sub: `${s.paidAt ? dateTime24(s.paidAt) : ''}${s.paymentEntryNo ? ` · ledger note ${entryNoLabel(s.paymentEntryNo)}` : ''}`,
        }
      : { done: false, current: karigarDone, title: 'Payment', sub: karigarDone ? 'Waiting for you to pay' : 'After both approve' },
  ]

  let action: ReactNode
  if (paid) action = <PrimaryButton label="Done" onClick={() => navigate(paths.settle)} />
  else action = <PrimaryButton label="Mark as paid" disabled={!karigarDone} onClick={() => markPaid(karigar.id, s.period)} />

  return (
    <Screen>
      <ScreenBar onBack={onBack}>{statement.period} statement</ScreenBar>
      <ScreenBody>
        <ol aria-label="Approvals and payment" className="flex flex-col overflow-hidden rounded-card border border-line">
          {steps.map((st, i) => (
            <li
              key={st.title}
              aria-current={st.current ? 'step' : undefined}
              className={cn('flex items-center gap-3 p-[14px]', i > 0 && 'border-t border-line', st.current && 'bg-gold-tint')}
            >
              {st.done ? (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-tint text-success">
                  <CheckGlyph size={18} />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn('size-8 shrink-0 rounded-full border-2', st.current ? 'border-gold' : 'border-line')}
                />
              )}
              <div>
                <p className="font-semibold">{st.title}</p>
                <p className={cn('text-[12px] tabular-nums', st.current ? 'text-gold-text' : 'text-muted')}>{st.sub}</p>
              </div>
            </li>
          ))}
        </ol>
        <Card row className="items-center">
          <span className="text-[14px] text-muted">Amount due</span>
          <b className="text-[20px] tabular-nums">{inr(statementMoney(statement).total)}</b>
        </Card>
        <Card tone="neutral">
          <p className="text-[13px] text-muted">
            You pay through your usual method. The agent never pays or settles a dispute on its own.
          </p>
        </Card>
        {paid && <p className="text-[12px] text-muted">Receipt sent to {first}{reach ? ` ${reach}` : ' on his slip'}</p>}
        <Spacer />
        {action}
      </ScreenBody>
    </Screen>
  )
}
