import { CalendarClock, Scale, Users, Wallet, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'

import { paths } from '../app/paths'
import { homeAlerts, homeTotals, isAtRisk, ordersDueThisWeek } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'

export type SectionId = 'handover' | 'people' | 'deadlines' | 'accounts'

export type Section = {
  id: SectionId
  title: string
  description: string
  icon: LucideIcon
  path: string
  /** Shortcuts into the screens that already exist for this section. */
  actions: Array<{ label: string; to: string; primary?: boolean }>
}

export const sections: Section[] = [
  {
    id: 'handover',
    title: 'Gold handover',
    description: 'Issue gold or receive a finished piece, weighed by the scale and confirmed by thumb.',
    icon: Scale,
    path: paths.handover,
    actions: [
      { label: 'Issue gold', to: paths.issueWho, primary: true },
      { label: 'Receive piece', to: paths.receive },
    ],
  },
  {
    id: 'people',
    title: 'Karigars',
    description: "Every karigar's live gold balance, shared ledger and work record.",
    icon: Users,
    path: paths.people,
    actions: [
      { label: 'All karigars', to: paths.karigars, primary: true },
      { label: 'Add karigar', to: paths.addKarigar },
    ],
  },
  {
    id: 'deadlines',
    title: 'Deadlines',
    description: 'Orders due, reminders sent by the agent and wedding dates at risk.',
    icon: CalendarClock,
    path: paths.deadlines,
    actions: [{ label: 'All orders', to: paths.orders, primary: true }],
  },
  {
    id: 'accounts',
    title: 'Accounts',
    description: 'Month-end statements drafted by the AI agent and approved by both sides.',
    icon: Wallet,
    path: paths.accounts,
    actions: [{ label: 'Statements', to: paths.settle, primary: true }],
  },
]

export type SectionStat = { value: number; decimals: number; unit?: string; caption: string }

/** Live numbers for the summary strip and the four tiles, all from the store. */
export function useHomeStats() {
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)

  return useMemo(() => {
    const t = today()
    const totals = homeTotals(karigars, ledger, orders)
    const due = ordersDueThisWeek(orders, t)
    const atRisk = orders.filter(isAtRisk).length
    const alerts = homeAlerts(orders, settlements, t).length
    const drafts = settlements.filter((x) => x.status === 'draft' || x.status === 'ownerApproved').length
    const payments = settlements.filter((x) => x.status === 'approved').length
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

    const tiles: Record<SectionId, SectionStat> = {
      handover: {
        value: totals.totalGrams,
        decimals: 3,
        unit: 'g',
        caption: `out on ${plural(totals.openOrders, 'open order', 'open orders')}`,
      },
      people: {
        value: karigars.length,
        decimals: 0,
        caption: `${karigars.length === 1 ? 'karigar' : 'karigars'} · ${totals.karigarsOnJobs} holding gold`,
      },
      deadlines: {
        value: due.length,
        decimals: 0,
        caption: `due this week${atRisk ? ` · ${atRisk} at risk` : ''}`,
      },
      accounts: {
        value: drafts,
        decimals: 0,
        caption: drafts === 1 ? 'statement to approve' : `statements to approve${payments ? ` · ${payments} to pay` : ''}`,
      },
    }
    return { totalGrams: totals.totalGrams, dueThisWeek: due.length, alerts, tiles }
  }, [karigars, ledger, orders, settlements])
}
