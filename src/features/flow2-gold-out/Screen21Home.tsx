import { useMemo, useState } from 'react'
import { Settings } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../../app/paths'
import { AlertCard } from '../../components/AlertCard'
import { BottomNav } from '../../components/BottomNav'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { StatusChip } from '../../components/StatusChip'
import { homeAlerts, homeTotals, type AlertTarget } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { grams, greeting } from '../../lib/format'

/** Home — daily start. All numbers are computed from the data layer. */
export function Screen21Home() {
  const navigate = useNavigate()
  const [title] = useState(() => greeting(new Date()))
  const boxOnline = useAppStore((s) => s.shop.box.status === 'connected')
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)

  const totals = useMemo(() => homeTotals(karigars, ledger, orders), [karigars, ledger, orders])
  const alerts = useMemo(() => homeAlerts(orders, settlements, today()), [orders, settlements])
  const open = (t: AlertTarget) =>
    navigate(t.kind === 'settle' ? paths.settle : t.kind === 'risk' ? orderPaths.risk(t.orderNo) : orderPaths.detail(t.orderNo))

  return (
    <Screen>
      <ScreenBar
        aside={
          <>
            {boxOnline ? <StatusChip kind="boxOnline" /> : <StatusChip kind="boxOffline" />}
            <button
              type="button"
              aria-label="Settings"
              onClick={() => navigate(paths.settings)}
              className="relative text-muted after:absolute after:-inset-3 hover:text-ink"
            >
              <Settings className="size-5" strokeWidth={2} aria-hidden="true" />
            </button>
          </>
        }
      >
        {title}
      </ScreenBar>
      <ScreenBody>
        <div className="flex flex-col gap-1 rounded-panel bg-primary p-4 text-on-dark">
          <p className="text-[12px] text-on-primary-soft">Gold out with karigars</p>
          <p className="text-[30px] font-bold tabular-nums">{grams(totals.totalGrams)}</p>
          <p className="text-[12px] text-on-primary-soft">
            across {totals.karigarsWithGold} {totals.karigarsWithGold === 1 ? 'karigar' : 'karigars'} · {totals.openOrders}{' '}
            open {totals.openOrders === 1 ? 'order' : 'orders'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <PrimaryButton size="lg" label="Issue gold" onClick={() => navigate(paths.issueWho)} />
          <SecondaryButton size="lg" label="Receive piece" onClick={() => navigate(paths.receive)} />
        </div>

        {alerts.length > 0 && (
          <>
            <p className="mt-1 text-[13px] font-semibold">Needs attention</p>
            {alerts.map((a) => (
              <AlertCard
                key={`${a.title}-${a.cause}`}
                severity={a.tone}
                title={a.title}
                cause={a.cause}
                onClick={() => open(a.target)}
              />
            ))}
          </>
        )}

        <Spacer />
        <BottomNav />
      </ScreenBody>
    </Screen>
  )
}
