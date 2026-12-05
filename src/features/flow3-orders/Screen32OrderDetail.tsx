import { differenceInCalendarDays } from 'date-fns'
import { Fragment, useMemo, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { Timeline, TimelineEntry, TimelineReply, TimelineWarning } from '../../components/TimelineItem'
import type { Karigar, LedgerEntry, Order, OrderEvent } from '../../data/models'
import { channelPhrase, expectedDate, givenFor, isAtRisk, orderTitle } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { dateTime24, duration, grams, shortDate, signedGrams } from '../../lib/format'
import { useRouteOrder } from './useRouteOrder'

type Row = { at: Date; key: string; node: ReactNode }

const proofText: Record<LedgerEntry['proof'], string> = {
  thumb: 'thumb confirmed',
  otp: 'OTP confirmed',
  thumbOtp: 'thumb + OTP confirmed',
  autoCheck: 'auto check',
  owner: 'recorded by you',
}

/** Ledger handovers for this job, shown as timeline rows (a return groups piece + scrap + check). */
function ledgerRows(order: Order, entries: LedgerEntry[]): Row[] {
  const rows: Row[] = []
  for (const e of entries) {
    const meta = dateTime24(e.at)
    if (e.kind === 'goldOut') {
      rows.push({
        at: e.at,
        key: `l${e.no}`,
        node: (
          <TimelineEntry meta={meta}>
            <b>Gold issued</b> · {proofText[e.proof]}
          </TimelineEntry>
        ),
      })
    } else if (e.kind === 'correction') {
      rows.push({
        at: e.at,
        key: `l${e.no}`,
        node: (
          <TimelineEntry meta={meta}>
            <b>Correction {signedGrams(e.grams)}</b> · {proofText[e.proof]}
          </TimelineEntry>
        ),
      })
    } else if (e.kind === 'pieceIn') {
      const scrap = entries.find((x) => x.kind === 'scrapIn' && x.at.getTime() === e.at.getTime())
      rows.push({
        at: e.at,
        key: `l${e.no}`,
        node: (
          <TimelineEntry meta={meta}>
            <b>Piece returned</b> · {grams(-e.grams)}
            {scrap ? ` + scrap ${grams(-scrap.grams)}` : ''} · {proofText[e.proof]}
          </TimelineEntry>
        ),
      })
      rows.push({
        at: e.at,
        key: `c${e.no}`,
        node: (
          <TimelineEntry meta={`${meta} · Auto check`}>
            {order.flaggedExtraGrams ? (
              <>
                <b>Extra loss flagged</b> · {grams(order.flaggedExtraGrams)} over limit
              </>
            ) : (
              <>
                <b>Closed cleanly</b> · loss within limit
              </>
            )}
          </TimelineEntry>
        ),
      })
    }
  }
  return rows
}

function eventRow(e: OrderEvent, k: Karigar | undefined, firstName: string, i: number): Row {
  const meta = dateTime24(e.at)
  const reach = channelPhrase(k)
  const key = `e${i}`
  const entry = (who: string, body: ReactNode) => ({
    at: e.at,
    key,
    node: <TimelineEntry meta={`${meta} · ${who}`}>{body}</TimelineEntry>,
  })
  switch (e.kind) {
    case 'reminder':
      return entry('AI agent', <><b>Reminder sent</b>{reach ? ` ${reach}` : ''}</>)
    case 'voiceReply':
      return {
        at: e.at,
        key,
        node: (
          <TimelineReply
            meta={`${meta} · ${firstName} · voice note ${duration(e.durationSec)}`}
            quote={e.transcript}
            footnote={`Translated from ${e.language}`}
          />
        ),
      }
    case 'expectedDate':
      return entry('AI agent', <b>Expected date → {shortDate(e.date)}</b>)
    case 'askedEarlier':
      return entry('AI agent', <><b>Asked to finish by {shortDate(e.date)}</b>{reach ? ` ${reach}` : ''}</>)
    case 'called':
      return entry('You', <b>Called {firstName}</b>)
    case 'dateAccepted':
      return entry('You', <b>New date accepted: {shortDate(e.date)}</b>)
    case 'customerMessage':
      return entry(
        'AI agent',
        e.message === 'expected' ? (
          <><b>Customer told</b> · expected ready date {shortDate(e.date)}</>
        ) : (
          <><b>Customer told</b> · piece is ready</>
        ),
      )
    case 'note':
      return entry('You', <><b>Note for {firstName}</b> · “{e.text}”</>)
    case 'addedToSettlement':
      return entry('You', <><b>Added to month-end settlement</b> · {grams(e.grams)}</>)
  }
}

/** Order detail — summary and the job's full history. */
export function Screen32OrderDetail() {
  const navigate = useNavigate()
  const back = useBack(paths.deadlines)
  const { order, karigar, firstName } = useRouteOrder()
  const ledger = useAppStore((s) => s.ledger)
  const allEvents = useAppStore((s) => s.events)
  const startIssue = useAppStore((s) => s.startIssue)
  const tellCustomerReady = useAppStore((s) => s.tellCustomerReady)
  const addToSettlement = useAppStore((s) => s.addToSettlement)

  const entries = useMemo(() => ledger.filter((e) => e.orderNo === order?.no), [ledger, order?.no])
  const events = useMemo(() => allEvents.filter((e) => e.orderNo === order?.no), [allEvents, order?.no])

  const rows = useMemo(() => {
    if (!order) return []
    return [...ledgerRows(order, entries), ...events.map((e, i) => eventRow(e, karigar, firstName, i))].sort(
      (a, b) => a.at.getTime() - b.at.getTime(),
    )
  }, [order, entries, events, karigar, firstName])

  if (!order) return <Navigate to={paths.deadlines} replace />

  const given = givenFor(ledger, order.no)
  const atRisk = isAtRisk(order)
  const toldReady = events.some((e) => e.kind === 'customerMessage' && e.message === 'ready')
  const customerMessages = events.some((e) => e.kind === 'customerMessage')
  const afterWedding = order.wedding && differenceInCalendarDays(order.wedding, expectedDate(order)) < 0

  let action: ReactNode = null
  if (atRisk) {
    action = <PrimaryButton label="See what to do" onClick={() => navigate(orderPaths.risk(order.no))} />
  } else if (order.status === 'inProgress') {
    action = <PrimaryButton label="Receive piece" onClick={() => navigate(orderPaths.receive(order.no))} />
  } else if (order.status === 'new') {
    action = (
      <PrimaryButton
        label="Issue gold"
        onClick={() => {
          startIssue(order.karigarId, order.no)
          navigate(paths.issueTerms)
        }}
      />
    )
  } else if (order.flaggedExtraGrams && !order.inSettlement) {
    action = (
      <PrimaryButton
        label="Add to month-end settlement"
        onClick={() => {
          addToSettlement(order.no)
          navigate(paths.accounts)
        }}
      />
    )
  } else if (order.wedding && !order.flaggedExtraGrams && !toldReady) {
    action = (
      <PrimaryButton
        label="Tell customer it's ready"
        onClick={() => {
          tellCustomerReady(order.no)
          navigate(orderPaths.customer(order.no))
        }}
      />
    )
  }

  return (
    <Screen>
      <ScreenBar onBack={back}>{orderTitle(order)}</ScreenBar>
      <ScreenBody className="gap-2.5">
        <Card row>
          <div>
            <p className="text-[12px] font-medium text-muted">Gold given</p>
            <b className="tabular-nums">
              {grams(given)}
              {order.purity ? ` · ${order.purity}` : ''}
            </b>
          </div>
          <div className="text-right">
            <p className="text-[12px] font-medium text-muted">Due</p>
            <b>{shortDate(order.due)}</b>
          </div>
        </Card>

        <p className="text-[13px] font-semibold">Timeline</p>
        {rows.length > 0 || atRisk ? (
          <Timeline>
            {rows.map((r) => (
              <Fragment key={r.key}>{r.node}</Fragment>
            ))}
            {atRisk && order.wedding && (
              <TimelineWarning>
                Wedding is on {shortDate(order.wedding)} — {afterWedding ? 'new date is after it' : 'no buffer'}
              </TimelineWarning>
            )}
          </Timeline>
        ) : (
          <p className="text-[13px] text-muted">No gold issued yet.</p>
        )}

        <Spacer />
        {action}
        {customerMessages && (
          <SecondaryButton label="Customer messages" onClick={() => navigate(orderPaths.customer(order.no))} />
        )}
      </ScreenBody>
    </Screen>
  )
}
