import { useState } from 'react'
import { Navigate } from 'react-router-dom'

import { karigarPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Screen, ScreenBar, screenColumn } from '../../components/Screen'
import { cn } from '../../lib/cn'
import { useRouteKarigar } from '../flow5-settle/useRouteKarigar'
import { Screen61WhatsApp } from './Screen61WhatsApp'
import { Screen63Sms } from './Screen63Sms'
import { Screen64VoiceCall } from './Screen64VoiceCall'
import { Screen65CounterBox } from './Screen65CounterBox'

type Tab = 'phone' | 'box'

const phoneTab = { whatsapp: 'WhatsApp', sms: 'SMS', voice: 'Voice call' } as const

/** Karigar's view — what he sees on his own channel (he never installs an app). */
export function KarigarView() {
  const { id, karigar, first } = useRouteKarigar()
  const back = useBack(karigarPaths.account(id))
  const hasPhone = !!karigar && karigar.channel !== 'none'
  const [tab, setTab] = useState<Tab>(hasPhone ? 'phone' : 'box')

  if (!karigar) return <Navigate to={paths.karigars} replace />

  const tabs: Array<{ key: Tab; label: string }> = [
    ...(karigar.channel !== 'none' ? [{ key: 'phone' as const, label: phoneTab[karigar.channel] }] : []),
    { key: 'box', label: 'Counter box & slip' },
  ]

  return (
    <Screen>
      <ScreenBar onBack={back}>{first} · Karigar's view</ScreenBar>
      <div className={cn(screenColumn, 'flex gap-1.5 px-[18px] py-3 text-[13px] font-semibold')} role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'rounded-full px-3 py-[7px] transition-colors duration-150',
              tab === t.key ? 'bg-primary text-on-dark' : 'bg-neutral-tint text-ink hover:bg-line',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'box' || karigar.channel === 'none' ? (
        <Screen65CounterBox karigar={karigar} />
      ) : karigar.channel === 'whatsapp' ? (
        <Screen61WhatsApp karigar={karigar} />
      ) : karigar.channel === 'sms' ? (
        <Screen63Sms karigar={karigar} />
      ) : (
        <Screen64VoiceCall karigar={karigar} onHangUp={back} />
      )}
    </Screen>
  )
}
