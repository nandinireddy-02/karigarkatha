import { addDays } from 'date-fns'

import type { LedgerEntry, Order, OrderEvent } from '../../data/models'
import { REMINDER_LEAD_DAYS } from '../../data/selectors'

/** Gold with him right after entry `no` (running balance). */
export function balanceAfter(ledger: LedgerEntry[], karigarId: string, no: number): number {
  return ledger.reduce((s, e) => (e.karigarId === karigarId && e.no <= no ? s + e.grams : s), 0)
}

/** His latest receipt: the last time gold was handed to him. */
export function latestReceipt(ledger: LedgerEntry[], orders: Order[], karigarId: string) {
  const entry = ledger.findLast((e) => e.karigarId === karigarId && e.kind === 'goldOut')
  if (!entry) return null
  return { entry, order: orders.find((o) => o.no === entry.orderNo), balance: balanceAfter(ledger, karigarId, entry.no) }
}

/** His latest handover at the counter box (gold out or piece in) — what the box shows and the slip prints. */
export function latestHandover(ledger: LedgerEntry[], orders: Order[], karigarId: string) {
  const entry = ledger.findLast((e) => e.karigarId === karigarId && (e.kind === 'goldOut' || e.kind === 'pieceIn'))
  if (!entry) return null
  const scrap =
    entry.kind === 'pieceIn'
      ? ledger.find((e) => e.kind === 'scrapIn' && e.orderNo === entry.orderNo && e.at.getTime() === entry.at.getTime())
      : undefined
  return { entry, scrap, order: orders.find((o) => o.no === entry.orderNo), balance: balanceAfter(ledger, karigarId, entry.no) }
}

export type ReminderThread = {
  order: Order
  at: Date
  replies: Array<Extract<OrderEvent, { kind: 'voiceReply' }>>
  newDates: Array<Extract<OrderEvent, { kind: 'expectedDate' }>>
}

/**
 * Reminders the agent has sent for his open jobs: logged reminders, or the scheduled one
 * (REMINDER_LEAD_DAYS before the due date, 09:00) once that time has passed. With his replies.
 */
export function reminderThreads(orders: Order[], events: OrderEvent[], karigarId: string, now: Date): ReminderThread[] {
  const threads: ReminderThread[] = []
  for (const o of orders) {
    if (o.karigarId !== karigarId || o.status !== 'inProgress') continue
    const mine = events.filter((e) => e.orderNo === o.no)
    const logged = mine.find((e) => e.kind === 'reminder')
    const scheduled = addDays(o.due, -REMINDER_LEAD_DAYS)
    scheduled.setHours(9, 0, 0, 0)
    const at = logged?.at ?? (scheduled <= now ? scheduled : null)
    if (!at) continue
    threads.push({
      order: o,
      at,
      replies: mine.filter((e): e is ReminderThread['replies'][number] => e.kind === 'voiceReply'),
      newDates: mine.filter((e): e is ReminderThread['newDates'][number] => e.kind === 'expectedDate'),
    })
  }
  return threads.sort((a, b) => a.at.getTime() - b.at.getTime())
}
