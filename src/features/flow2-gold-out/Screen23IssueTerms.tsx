import { addDays, differenceInCalendarDays, format, parse } from 'date-fns'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { DateField, FieldLabel, TextField } from '../../components/Field'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { StepHeader } from '../../components/StepHeader'
import type { Purity } from '../../data/models'
import { REMINDER_LEAD_DAYS } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { longDate, shortDate } from '../../lib/format'

const PURITIES: Purity[] = ['24K', '22K', '18K', '14K', '999', '925']
/** The agent starts reminding the karigar this many days before the due date. */

/** Issue gold 2/3 — agree the terms up front (purity, wastage, labour, due date). */
export function Screen23IssueTerms() {
  const navigate = useNavigate()
  const draft = useAppStore((s) => s.issue)
  const order = useAppStore((s) => s.orders.find((o) => o.no === s.issue?.orderNo))
  const updateIssue = useAppStore((s) => s.updateIssue)

  const [wastageText, setWastageText] = useState(() => (draft ? `${draft.wastagePct} %` : ''))
  const [labourText, setLabourText] = useState(() => (draft?.labourPerGram != null ? String(draft.labourPerGram) : ''))

  if (!draft) return <Navigate to={paths.issueWho} replace />

  const wedding = order?.wedding ?? null
  const reminderFrom = addDays(draft.due, -REMINDER_LEAD_DAYS)
  const buffer = wedding ? differenceInCalendarDays(wedding, draft.due) : null
  const note =
    buffer === null
      ? `The agent will remind him from ${shortDate(reminderFrom)}.`
      : buffer > 0
        ? `Due ${buffer} ${buffer === 1 ? 'day' : 'days'} before the wedding (${shortDate(wedding!)}). The agent will remind him from ${shortDate(reminderFrom)}.`
        : `Due ${buffer === 0 ? 'on the wedding day' : `${-buffer} ${buffer === -1 ? 'day' : 'days'} after the wedding`} (${shortDate(wedding!)}). Choose an earlier date.`

  return (
    <Screen>
      <StepHeader flow="Issue gold" step={2} totalSteps={3} onBack={() => navigate(paths.issueWho)} />
      <ScreenBody>
        <FieldLabel>Purity</FieldLabel>
        <div role="radiogroup" aria-label="Purity" className="grid grid-cols-3 gap-1.5">
          {PURITIES.map((p) =>
            p === draft.purity ? (
              <PrimaryButton key={p} size="sm" label={p} role="radio" aria-checked onClick={() => updateIssue({ purity: p })} />
            ) : (
              <SecondaryButton
                key={p}
                size="sm"
                label={p}
                role="radio"
                aria-checked={false}
                onClick={() => updateIssue({ purity: p })}
              />
            ),
          )}
        </div>

        <TextField
          label="Agreed wastage"
          inputMode="decimal"
          value={wastageText}
          onChange={(e) => {
            setWastageText(e.target.value)
            const n = parseFloat(e.target.value)
            if (Number.isFinite(n) && n >= 0) updateIssue({ wastagePct: n })
          }}
          onBlur={() => setWastageText(`${draft.wastagePct} %`)}
        />
        <TextField
          label="Labour charge"
          inputMode="decimal"
          placeholder="₹ [RATE] per gram"
          value={labourText}
          onChange={(e) => {
            setLabourText(e.target.value)
            const n = parseFloat(e.target.value.replace(/[^\d.]/g, ''))
            updateIssue({ labourPerGram: Number.isFinite(n) ? n : null })
          }}
          onBlur={() => setLabourText(draft.labourPerGram != null ? `₹ ${draft.labourPerGram} per gram` : '')}
        />
        <DateField
          label="Due date"
          value={format(draft.due, 'yyyy-MM-dd')}
          display={longDate(draft.due)}
          onChange={(iso) => updateIssue({ due: parse(iso, 'yyyy-MM-dd', new Date()) })}
        />

        <Card tone={buffer !== null && buffer <= 0 ? 'danger' : 'note'}>
          <p className={buffer !== null && buffer <= 0 ? 'text-[13px] text-danger' : 'text-[13px] text-primary'}>{note}</p>
        </Card>

        <Spacer />
        <PrimaryButton label="Send to counter box" onClick={() => navigate(paths.issueWeigh)} />
      </ScreenBody>
    </Screen>
  )
}
