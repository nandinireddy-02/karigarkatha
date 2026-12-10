import { addDays, addMonths, differenceInCalendarDays, startOfMonth } from 'date-fns'

import { dueInLabel, grams } from '../lib/format'
import type { Karigar, LedgerEntry, Order, ReceiveResult, Settlement } from './models'

/** An open order due within this many days counts as "due soon". */
export const DUE_SOON_DAYS = 3

/** The agent starts reminding the karigar this many days before the due date (09:00). */
export const REMINDER_LEAD_DAYS = 3

const round3 = (g: number) => {
  const r = Math.round(g * 1000) / 1000
  return r === 0 ? 0 : r
}

/** Gold with a karigar = sum of his ledger entries. */
export function balanceOf(ledger: LedgerEntry[], karigarId: string): number {
  return ledger.reduce((sum, e) => (e.karigarId === karigarId ? sum + e.grams : sum), 0)
}

/** Gold handed out for one job: gold-out entries plus corrections. */
export function givenFor(ledger: LedgerEntry[], orderNo: string): number {
  return round3(
    ledger.reduce((sum, e) => (e.orderNo === orderNo && (e.kind === 'goldOut' || e.kind === 'correction') ? sum + e.grams : sum), 0),
  )
}

/** What is still with the karigar for one job. */
export function jobBalance(ledger: LedgerEntry[], orderNo: string): number {
  return round3(ledger.reduce((sum, e) => (e.orderNo === orderNo ? sum + e.grams : sum), 0))
}

export function isOpen(o: Order): boolean {
  return o.status !== 'returned'
}

/** Date the karigar now expects to finish (due date + any extra days he asked for). */
export function expectedDate(o: Order): Date {
  return addDays(o.due, o.requestedExtraDays ?? 0)
}

/** "necklace" for "Bridal necklace", "bangles" for "Bangles (pair)". */
export function itemNoun(o: Order): string {
  const name = o.shortItem ?? o.item
  if (!name) return 'piece'
  return name.trim().split(/\s+/).at(-1)!.toLowerCase()
}

export function plural(noun: string): string {
  return noun.endsWith('s') ? noun : `${noun}s`
}

/** "#A-118 Necklace" / "#A-130". */
export function orderTitle(o: Order): string {
  return o.item ? `${o.no} ${o.item}` : o.no
}

export type OrderHealthKind = 'atRisk' | 'overdue' | 'dueSoon' | 'onTime' | 'returned'
export type OrderHealth = { kind: OrderHealthKind; label: string }

/** At risk when the expected date leaves no buffer before the wedding. */
export function isAtRisk(o: Order): boolean {
  return isOpen(o) && !!o.wedding && differenceInCalendarDays(o.wedding, expectedDate(o)) <= 0
}

export function orderHealth(o: Order, today: Date): OrderHealth {
  if (!isOpen(o)) return { kind: 'returned', label: 'Returned' }
  if (isAtRisk(o)) return { kind: 'atRisk', label: 'At risk' }
  const days = differenceInCalendarDays(o.due, today)
  if (days < 0) return { kind: 'overdue', label: dueInLabel(o.due, today) }
  if (days <= DUE_SOON_DAYS) return { kind: 'dueSoon', label: dueInLabel(o.due, today) }
  return { kind: 'onTime', label: 'On time' }
}

export function isDueSoon(o: Order, today: Date): boolean {
  return isOpen(o) && differenceInCalendarDays(o.due, today) <= DUE_SOON_DAYS
}

/** Open orders due within the next 7 days (or already overdue). */
export function ordersDueThisWeek(orders: Order[], today: Date): Order[] {
  return orders.filter((o) => isOpen(o) && differenceInCalendarDays(o.due, today) <= 6)
}

/** Orders list: every job, riskiest first (at risk → overdue → due soon → flagged → on time → returned). */
export function ordersByRisk(orders: Order[], today: Date): Array<{ order: Order; health: OrderHealth }> {
  const rank = (o: Order, h: OrderHealth) =>
    ({ atRisk: 0, overdue: 1, dueSoon: 2, onTime: 4, returned: o.flaggedExtraGrams ? 3 : 5 })[h.kind]
  return orders
    .map((order) => ({ order, health: orderHealth(order, today) }))
    .sort((a, b) => rank(a.order, a.health) - rank(b.order, b.health) || a.order.due.getTime() - b.order.due.getTime())
}

/** Home hero: total gold out, karigars holding gold, open orders. */
export function homeTotals(karigars: Karigar[], ledger: LedgerEntry[], orders: Order[]) {
  const balances = karigars.map((k) => balanceOf(ledger, k.id))
  return {
    totalGrams: balances.reduce((a, b) => a + b, 0),
    karigarsWithGold: balances.filter((b) => Math.round(b * 1000) > 0).length,
    /** Karigars working on an open job with gold out (a leftover flagged balance doesn't count). */
    karigarsOnJobs: new Set(orders.filter((o) => o.status === 'inProgress').map((o) => o.karigarId)).size,
    openOrders: orders.filter(isOpen).length,
  }
}

/** Orders that are waiting for gold to go out (shown in "Issue gold · 1 of 3"). */
export function ordersAwaitingGold(orders: Order[], karigarId: string): Order[] {
  return orders.filter((o) => o.karigarId === karigarId && o.status === 'new')
}

/** Jobs a karigar can return: gold is out and the piece is not back yet. Latest handover first. */
export function openJobs(orders: Order[], ledger: LedgerEntry[], karigarId: string): Order[] {
  const lastOut = (no: string) =>
    ledger.reduce((t, e) => (e.orderNo === no && e.kind === 'goldOut' ? Math.max(t, e.at.getTime()) : t), 0)
  return orders
    .filter((o) => o.karigarId === karigarId && o.status === 'inProgress')
    .sort((a, b) => lastOut(b.no) - lastOut(a.no))
}

/** Phrase for how a karigar was reached: "on WhatsApp (Bengali)", "by SMS (Hindi)". Null without a phone. */
export function channelPhrase(k: Karigar | undefined): string | null {
  if (!k || k.channel === 'none') return null
  const how = { whatsapp: 'on WhatsApp', sms: 'by SMS', voice: 'by voice call' }[k.channel]
  return k.language ? `${how} (${k.language})` : how
}

/**
 * SPEC check rule: real loss = given − (piece + scrap); allowed = given × wastage%.
 * loss ≤ allowed → clean, else flagged with extra = loss − allowed.
 */
export function checkReturn(given: number, piece: number, scrap: number, wastagePct: number | null) {
  const loss = round3(given - piece - scrap)
  const allowed = round3((given * (wastagePct ?? 0)) / 100)
  const clean = loss <= allowed
  return { loss, allowed, clean, extra: clean ? 0 : round3(loss - allowed) }
}

/** Loss % on one returned job (from the ledger). */
function lossPct(ledger: LedgerEntry[], orderNo: string): number | null {
  const given = givenFor(ledger, orderNo)
  if (given <= 0) return null
  const back = -ledger.reduce((s, e) => (e.orderNo === orderNo && (e.kind === 'pieceIn' || e.kind === 'scrapIn') ? s + e.grams : s), 0)
  return ((given - back) / given) * 100
}

/** AI wastage check: his average loss on earlier similar jobs (or all earlier jobs if none are similar). */
export function wastageHistory(
  ledger: LedgerEntry[],
  orders: Order[],
  karigarId: string,
  order: Order,
): ReceiveResult['history'] {
  const noun = itemNoun(order)
  const earlier = orders
    .filter((o) => o.karigarId === karigarId && o.no !== order.no && o.status === 'returned')
    .map((o) => ({ noun: itemNoun(o), pct: lossPct(ledger, o.no) }))
    .filter((x): x is { noun: string; pct: number } => x.pct !== null)
  if (earlier.length === 0) return null
  const similar = earlier.filter((x) => x.noun === noun)
  const pool = similar.length > 0 ? similar : earlier
  return { averagePct: pool.reduce((s, x) => s + x.pct, 0) / pool.length, similar: similar.length > 0, noun }
}

/** First name, e.g. "Suresh" for "Suresh Das". */
export function firstName(k: Karigar | undefined, fallback = 'the karigar'): string {
  return k?.name.split(' ')[0] ?? fallback
}

/** Short channel label for lists: "WhatsApp", "SMS", "Voice call", "No phone · slip only". */
export function channelShort(k: Karigar): string {
  return { whatsapp: 'WhatsApp', sms: 'SMS', voice: 'Voice call', none: 'No phone · slip only' }[k.channel]
}

/** Open jobs that still hold gold, and returned jobs flagged over the limit. */
export function karigarSummary(orders: Order[], ledger: LedgerEntry[], karigarId: string) {
  const mine = orders.filter((o) => o.karigarId === karigarId)
  return {
    openJobs: mine.filter((o) => o.status === 'inProgress').length,
    flags: mine.filter((o) => o.flaggedExtraGrams).length,
    balance: balanceOf(ledger, karigarId),
  }
}

export type Statement = {
  period: string
  opening: number
  given: number
  /** Pieces + scrap returned and wastage allowed this month. */
  returned: number
  closing: number
  /** Open jobs still holding gold, e.g. ["#A-118"]. */
  openOrderNos: string[]
  jobsClosed: number
  /** Extra loss flagged on jobs returned this month. */
  flaggedGrams: number
  /** Jobs returned this month with extra loss, e.g. ["#A-109"]. */
  flaggedOrderNos: string[]
  /** Finished pieces returned this month (labour is paid on their weight). */
  piecesBack: number
  pieceGrams: number
}

/** Month-end statement for one karigar, built from the ledger (month of `today`). */
export function monthStatement(ledger: LedgerEntry[], orders: Order[], karigarId: string, today: Date): Statement {
  const start = startOfMonth(today)
  const end = addMonths(start, 1)
  let opening = 0
  let given = 0
  let returned = 0
  let pieceGrams = 0
  const closedThisMonth = new Set<string>()
  for (const e of ledger) {
    if (e.karigarId !== karigarId || e.at >= end) continue
    if (e.at < start) {
      opening += e.grams
      continue
    }
    if (e.grams > 0) given += e.grams
    else returned -= e.grams
    if (e.kind === 'pieceIn') {
      closedThisMonth.add(e.orderNo)
      pieceGrams -= e.grams
    }
  }
  const mine = orders.filter((o) => o.karigarId === karigarId)
  return {
    period: start.toLocaleString('en-IN', { month: 'long' }),
    opening: round3(opening),
    given: round3(given),
    returned: round3(returned),
    closing: round3(opening + given - returned),
    openOrderNos: mine.filter((o) => isOpen(o) && jobBalance(ledger, o.no) > 0).map((o) => o.no),
    jobsClosed: closedThisMonth.size,
    flaggedGrams: round3(mine.filter((o) => closedThisMonth.has(o.no)).reduce((s, o) => s + (o.flaggedExtraGrams ?? 0), 0)),
    flaggedOrderNos: mine.filter((o) => closedThisMonth.has(o.no) && o.flaggedExtraGrams).map((o) => o.no),
    piecesBack: closedThisMonth.size,
    pieceGrams: round3(pieceGrams),
  }
}

/**
 * The month's bill: making charge × weight of the pieces he returned this month.
 * Extra loss is not charged in money — it stays in the gold he still holds.
 */
export function monthBill(s: Statement, k: Karigar | undefined) {
  const rate = k?.labourPerGram ?? null
  const labour = rate === null ? null : Math.round(s.pieceGrams * rate)
  return { rate, labour, toPay: labour }
}

/** One line in "Gold given & returned": gold going out, or a piece coming back (with its scrap and allowed loss). */
export type GoldLine = {
  key: string
  entryNo: number
  at: Date
  direction: 'out' | 'in'
  grams: number
  /** "necklace #A-118" / "job #A-130". */
  what: string
  kind: 'gave' | 'gaveMore' | 'gotBack'
  scrap: number
  lossAllowed: number
  /** Loss over the agreed limit, still with him. */
  over: number
  otpVerified?: boolean
  otpVerifiedAt?: string
  verificationToken?: string
  otpMaskedPhone?: string
}

/** His ledger as plain sentences, newest first. Payment notes are left out. */
export function goldLines(ledger: LedgerEntry[], orders: Order[], karigarId: string): GoldLine[] {
  const what = (no: string) => {
    const o = orders.find((x) => x.no === no)
    return o?.item ? `${itemNoun(o)} ${no}` : `job ${no}`
  }
  const lines: GoldLine[] = []
  const back = new Map<string, GoldLine>()
  for (const e of ledger) {
    if (e.karigarId !== karigarId || e.kind === 'payment') continue
    if (e.kind === 'goldOut' || e.kind === 'correction') {
      lines.push({
        key: String(e.no),
        entryNo: e.no,
        at: e.at,
        direction: 'out',
        grams: e.grams,
        what: what(e.orderNo),
        kind: e.kind === 'goldOut' ? 'gave' : 'gaveMore',
        scrap: 0,
        lossAllowed: 0,
        over: 0,
        otpVerified: e.otpVerified,
        otpVerifiedAt: e.otpVerifiedAt,
        verificationToken: e.verificationToken,
        otpMaskedPhone: e.otpMaskedPhone,
      })
      continue
    }
    const id = `${e.orderNo}@${e.at.getTime()}`
    let line = back.get(id)
    if (!line) {
      line = {
        key: `in-${e.no}`,
        entryNo: e.no,
        at: e.at,
        direction: 'in',
        grams: 0,
        what: what(e.orderNo),
        kind: 'gotBack',
        scrap: 0,
        lossAllowed: 0,
        over: 0,
        otpVerified: e.otpVerified,
        otpVerifiedAt: e.otpVerifiedAt,
        verificationToken: e.verificationToken,
        otpMaskedPhone: e.otpMaskedPhone,
      }
      line.over = orders.find((o) => o.no === e.orderNo)?.flaggedExtraGrams ?? 0
      back.set(id, line)
      lines.push(line)
    }
    if (e.otpVerified) {
      line.otpVerified = true
      line.otpVerifiedAt = e.otpVerifiedAt
      line.verificationToken = e.verificationToken
      line.otpMaskedPhone = e.otpMaskedPhone
    }
    if (e.kind === 'pieceIn') line.grams = -e.grams
    if (e.kind === 'scrapIn') line.scrap = -e.grams
    if (e.kind === 'wastageAllowed') line.lossAllowed = -e.grams
  }
  return lines.sort((a, b) => b.at.getTime() - a.at.getTime() || Number(b.direction === 'in') - Number(a.direction === 'in'))
}

export type WorkJob = { orderNo: string; lossPct: number; agreedPct: number | null; over: boolean; onTime: boolean }

/** Work record: returned jobs in the last 6 months — count, on-time %, average wastage, flags. */
export function workRecord(ledger: LedgerEntry[], orders: Order[], karigarId: string, today: Date) {
  const since = addMonths(today, -6)
  const jobs: WorkJob[] = []
  for (const o of orders) {
    if (o.karigarId !== karigarId || o.status !== 'returned') continue
    const back = ledger.find((e) => e.orderNo === o.no && e.kind === 'pieceIn')
    const pct = lossPct(ledger, o.no)
    if (!back || back.at < since || pct === null) continue
    jobs.push({
      orderNo: o.no,
      lossPct: pct,
      agreedPct: o.wastagePct,
      over: !!o.flaggedExtraGrams,
      onTime: differenceInCalendarDays(back.at, o.due) <= 0,
    })
  }
  const n = jobs.length
  return {
    jobs,
    jobsDone: n,
    onTimePct: n ? (jobs.filter((j) => j.onTime).length / n) * 100 : null,
    avgWastagePct: n ? jobs.reduce((s, j) => s + j.lossPct, 0) / n : null,
    flags: jobs.filter((j) => j.over).length,
  }
}

/** Rebuilds the check result of a job that already came back, from its ledger entries (e.g. #A-109). */
export function resultFromLedger(ledger: LedgerEntry[], orders: Order[], orderNo: string): ReceiveResult | null {
  const order = orders.find((o) => o.no === orderNo)
  const pieceEntry = ledger.find((e) => e.orderNo === orderNo && e.kind === 'pieceIn')
  if (!order || !pieceEntry) return null
  const sum = (kind: LedgerEntry['kind']) => -ledger.reduce((t, e) => (e.orderNo === orderNo && e.kind === kind ? t + e.grams : t), 0)
  const given = givenFor(ledger, orderNo)
  const piece = round3(sum('pieceIn'))
  const scrap = round3(sum('scrapIn'))
  const check = checkReturn(given, piece, scrap, order.wastagePct)
  return {
    orderNo,
    karigarId: order.karigarId,
    given,
    piece,
    scrap,
    wastagePct: order.wastagePct,
    ...check,
    jobBalance: jobBalance(ledger, orderNo),
    at: pieceEntry.at,
    history: wastageHistory(ledger, orders, order.karigarId, order),
  }
}

export type AlertTarget = { kind: 'risk' | 'order'; orderNo: string } | { kind: 'settle' }
export type Alert = { tone: 'danger' | 'warning' | 'neutral'; title: string; cause: string; target: AlertTarget }

function dueIn(due: Date, today: Date): string {
  const n = differenceInCalendarDays(due, today)
  if (n < 0) return n === -1 ? 'overdue by 1 day' : `overdue by ${-n} days`
  if (n === 0) return 'due today'
  if (n === 1) return 'due tomorrow'
  return `due in ${n} days`
}

/** "Needs attention" on Home: orders at risk, extra loss flagged, settlements to approve. */
export function homeAlerts(orders: Order[], settlements: Settlement[], today: Date): Alert[] {
  const alerts: Alert[] = []

  for (const o of orders) {
    if (!isAtRisk(o)) continue
    const asked = o.requestedExtraDays ? ` · karigar asked for ${o.requestedExtraDays} more` : ''
    alerts.push({
      tone: 'danger',
      title: 'Wedding order at risk',
      cause: `${o.shortItem ?? o.item ?? 'Order'} ${o.no} · ${dueIn(o.due, today)}${asked}`,
      target: { kind: 'risk', orderNo: o.no },
    })
  }

  for (const o of orders) {
    if (o.flaggedExtraGrams && !o.inSettlement) {
      alerts.push({
        tone: 'warning',
        title: 'Extra loss flagged',
        cause: `${o.shortItem ?? o.item ?? 'Order'} ${o.no} · ${grams(o.flaggedExtraGrams)} over limit`,
        target: { kind: 'order', orderNo: o.no },
      })
    }
  }

  const drafts = settlements.filter((s) => s.status === 'draft')
  if (drafts.length > 0) {
    const periods = [...new Set(drafts.map((s) => s.period))].join(', ')
    alerts.push({
      tone: 'neutral',
      title: drafts.length === 1 ? '1 settlement to approve' : `${drafts.length} settlements to approve`,
      cause: `${periods} draft${drafts.length === 1 ? '' : 's'} ready`,
      target: { kind: 'settle' },
    })
  }
  return alerts
}
