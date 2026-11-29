import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { CheckGlyph } from '../../components/icons'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { appLanguages } from '../../data/mock/demoData'
import { useAppStore } from '../../data/store'

/** Choose language — app language; each karigar picks his own later. */
export function Screen12Language() {
  const navigate = useNavigate()
  const selected = useAppStore((s) => s.shop.appLanguage)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)

  return (
    <Screen>
      <ScreenBar>Choose your language</ScreenBar>
      <ScreenBody>
        <p className="text-[14px] text-muted">Used for this app. Each karigar picks his own language separately.</p>
        <div role="radiogroup" aria-label="App language" className="flex flex-col gap-3">
          {appLanguages.map((l) => {
            const isSelected = l.code === selected
            const label = l.native === l.english ? l.english : `${l.native} · ${l.english}`
            return (
              <Card
                key={l.code}
                tone={isSelected ? 'selected' : 'default'}
                onClick={() => setAppLanguage(l.code)}
                pressed={isSelected}
              >
                <span className="flex items-center justify-between">
                  <span className="font-semibold">{label}</span>
                  {isSelected && <CheckGlyph size={20} className="text-primary" />}
                </span>
              </Card>
            )
          })}
          <Card>
            <span className="font-semibold text-muted">More languages…</span>
          </Card>
        </div>
        <Spacer />
        <PrimaryButton label="Continue" onClick={() => navigate(paths.connectBox)} />
      </ScreenBody>
    </Screen>
  )
}
