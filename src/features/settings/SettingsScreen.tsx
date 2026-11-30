import { useState } from 'react'

import { paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import { CheckGlyph } from '../../components/icons'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { appLanguages } from '../../data/mock/demoData'
import { useAppStore } from '../../data/store'

/** Settings (gear on Home): app language and resetting the sample data. */
export function SettingsScreen() {
  const back = useBack(paths.home)
  const selected = useAppStore((s) => s.shop.appLanguage)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)
  const resetSampleData = useAppStore((s) => s.resetSampleData)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState(false)

  return (
    <Screen>
      <ScreenBar onBack={back}>Settings</ScreenBar>
      <ScreenBody>
        <p className="text-[13px] font-semibold">App language</p>
        <div role="radiogroup" aria-label="App language" className="flex flex-col gap-3">
          {appLanguages.map((l) => {
            const isSelected = l.code === selected
            return (
              <Card
                key={l.code}
                tone={isSelected ? 'selected' : 'default'}
                onClick={() => setAppLanguage(l.code)}
                pressed={isSelected}
              >
                <span className="flex items-center justify-between">
                  <span className="font-semibold">{l.native === l.english ? l.english : `${l.native} · ${l.english}`}</span>
                  {isSelected && <CheckGlyph size={20} className="text-primary" />}
                </span>
              </Card>
            )
          })}
        </div>
        <p className="text-[12px] text-muted">Each karigar still gets his messages in his own language.</p>

        <p className="mt-2 text-[13px] font-semibold">Sample data</p>
        <Card tone="neutral">
          <p className="text-[13px] text-muted">
            Puts back the sample karigars, orders, ledger and statements. Everything you changed is cleared.
          </p>
        </Card>
        {done && <p className="text-[13px] font-semibold text-success">Sample data restored.</p>}
        {confirming ? (
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton size="compact" label="Cancel" onClick={() => setConfirming(false)} />
            <PrimaryButton
              size="compact"
              label="Reset now"
              onClick={() => {
                resetSampleData()
                setConfirming(false)
                setDone(true)
              }}
            />
          </div>
        ) : (
          <SecondaryButton
            label="Reset sample data"
            onClick={() => {
              setDone(false)
              setConfirming(true)
            }}
          />
        )}
      </ScreenBody>
    </Screen>
  )
}
