import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { karigarPaths, paths } from '../../app/paths'
import { BottomNav } from '../../components/BottomNav'
import { Card } from '../../components/Card'
import { inputClass } from '../../components/Field'
import { KarigarCard } from '../../components/KarigarCard'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { channelShort, karigarSummary } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams } from '../../lib/format'
import { lastOpenedKarigar } from './useRouteKarigar'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Karigars — everyone's live gold balance at a glance. */
export function Screen51KarigarsList() {
  const navigate = useNavigate()
  const added = (useLocation().state as { added?: string } | null)?.added
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const [query, setQuery] = useState('')
  const [highlight] = useState(lastOpenedKarigar)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (q ? karigars.filter((k) => k.name.toLowerCase().includes(q)) : karigars).map((k) => ({
      k,
      ...karigarSummary(orders, ledger, k.id),
    }))
  }, [karigars, orders, ledger, query])

  return (
    <Screen>
      <ScreenBar>Karigars</ScreenBar>
      <ScreenBody>
        <input
          type="search"
          aria-label="Search karigars"
          className={inputClass}
          placeholder="Search…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {added && (
          <Card tone="success">
            <p className="text-[13px] font-semibold text-success">{added} added</p>
            <p className="text-[13px] text-muted">Gold account opened at {grams(0)}</p>
          </Card>
        )}
        {shown.map(({ k, openJobs, flags, balance }) => (
          <KarigarCard
            key={k.id}
            name={k.name}
            subtitle={[
              openJobs > 0 && count(openJobs, 'open job', 'open jobs'),
              flags > 0 && count(flags, 'flag', 'flags'),
              channelShort(k),
            ]
              .filter(Boolean)
              .join(' · ')}
            subtitleDanger={flags > 0}
            trailing={grams(balance)}
            selected={k.id === highlight}
            onClick={() => navigate(karigarPaths.account(k.id))}
          />
        ))}
        {shown.length === 0 && <p className="text-[13px] text-muted">No karigar matches “{query}”.</p>}
        <SecondaryButton label="+ Add karigar" onClick={() => navigate(paths.addKarigar)} />
        <Spacer />
        <BottomNav />
      </ScreenBody>
    </Screen>
  )
}
