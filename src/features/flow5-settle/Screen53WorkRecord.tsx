import { motion } from 'framer-motion'
import { useMemo } from 'react'
import { Navigate } from 'react-router-dom'

import { karigarPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { Screen, ScreenBar, ScreenBody } from '../../components/Screen'
import { workRecord } from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { timing } from '../../theme/tokens'
import { useRouteKarigar } from './useRouteKarigar'

const pct1 = (n: number) => `${n.toFixed(1)}%`

/** Work record — proof of reliability the karigar owns (last 6 months, from the ledger). */
export function Screen53WorkRecord() {
  const { id, karigar, first } = useRouteKarigar()
  const back = useBack(karigarPaths.account(id))
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const record = useMemo(() => workRecord(ledger, orders, id, today()), [ledger, orders, id])

  if (!karigar) return <Navigate to={paths.karigars} replace />

  const tiles = [
    { label: 'Jobs done', value: String(record.jobsDone) },
    { label: 'On time', value: record.onTimePct === null ? '—' : `${Math.round(record.onTimePct)}%` },
    { label: 'Avg wastage', value: record.avgWastagePct === null ? '—' : pct1(record.avgWastagePct) },
    { label: 'Flags', value: String(record.flags) },
  ]
  const top = Math.max(...record.jobs.flatMap((j) => [j.lossPct, j.agreedPct ?? 0]), 0.001)

  return (
    <Screen>
      <ScreenBar onBack={back}>{first} · Work record</ScreenBar>
      <ScreenBody>
        <p className="text-[13px] text-muted">Verified by KarigarKhata · last 6 months</p>
        <div className="grid grid-cols-2 gap-2.5">
          {tiles.map((t) => (
            <Card key={t.label}>
              <p className="text-[12px] font-medium text-muted">{t.label}</p>
              <p className="text-[24px] font-bold tabular-nums">{t.value}</p>
            </Card>
          ))}
        </div>

        <p className="text-[13px] font-semibold">Wastage per job vs agreed</p>
        {record.jobs.length > 0 ? (
          <>
            <div
              role="img"
              aria-label={record.jobs
                .map((j) => `${j.orderNo}: ${pct1(j.lossPct)}${j.agreedPct !== null ? ` of ${pct1(j.agreedPct)} agreed` : ''}${j.over ? ', over the limit' : ''}`)
                .join('; ')}
              className="flex h-[110px] items-end gap-2 border-b border-input-border px-1"
            >
              {record.jobs.map((j, i) => (
                <motion.div
                  key={j.orderNo}
                  title={`${j.orderNo} · ${pct1(j.lossPct)}`}
                  className={cn('flex-1 rounded-t-[4px]', j.over ? 'bg-danger' : 'bg-primary')}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(4, (Math.max(j.lossPct, 0) / top) * 95)}%` }}
                  transition={{ duration: timing.slow, ease: timing.easeEmphasized, delay: 0.05 * i }}
                />
              ))}
            </div>
            <p className="text-[12px] text-muted">Each bar is one returned job · red = over agreed limit</p>
          </>
        ) : (
          <p className="text-[13px] text-muted">No returned jobs in the last 6 months yet.</p>
        )}

        <Card tone="note">
          <p className="text-[13px] text-primary">
            {first} can share this record (with his consent) to get bigger work or a loan.
          </p>
        </Card>
      </ScreenBody>
    </Screen>
  )
}
