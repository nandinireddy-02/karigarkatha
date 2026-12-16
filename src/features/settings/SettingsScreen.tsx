import { Check, Globe, Moon, RotateCcw, Sun } from 'lucide-react'
import { useState } from 'react'

import { appLanguages } from '../../data/mock/demoData'
import { useAppStore } from '../../data/store'
import { useThemeStore } from '../../data/themeStore'

/** Settings: appearance (dark/light), app language selector, and sample data reset. */
export function SettingsScreen() {
  const selected = useAppStore((s) => s.shop.appLanguage)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)
  const resetSampleData = useAppStore((s) => s.resetSampleData)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[#F4F4F5] text-[#18181B]">
            {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
          </span>
          <div>
            <h2 className="font-heading text-[16px] font-bold text-[#18181B]">Appearance</h2>
            <p className="text-[12px] text-[#71717A]">
              Switch between Light Mode and Dark Mode across the entire KarigarKhata workspace.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-[14px] transition ${
              theme === 'light'
                ? 'border-primary bg-primary font-semibold text-on-dark'
                : 'border-[#E4E4E7] bg-[#FAFAFA] font-medium text-[#18181B] hover:bg-[#F4F4F5]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Sun className="size-4" />
              Light Mode
            </span>
            {theme === 'light' && <Check className="size-4 shrink-0 text-white" />}
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-[14px] transition ${
              theme === 'dark'
                ? 'border-primary bg-primary font-semibold text-on-dark'
                : 'border-[#E4E4E7] bg-[#FAFAFA] font-medium text-[#18181B] hover:bg-[#F4F4F5]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Moon className="size-4" />
              Dark Mode
            </span>
            {theme === 'dark' && <Check className="size-4 shrink-0 text-white" />}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[#F4F4F5] text-[#18181B]">
            <Globe className="size-4" />
          </span>
          <div>
            <h2 className="font-heading text-[16px] font-bold text-[#18181B]">App Language</h2>
            <p className="text-[12px] text-[#71717A]">
              Choose your shop workspace language. Each karigar still receives AI voice calls in their own Preferred Call Language.
            </p>
          </div>
        </div>

        <div role="radiogroup" aria-label="App language" data-no-translate="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {appLanguages.map((l) => {
            const isSelected = l.code === selected
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setAppLanguage(l.code)}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-[14px] transition ${
                  isSelected
                    ? 'border-primary bg-primary font-semibold text-on-dark'
                    : 'border-[#E4E4E7] bg-[#FAFAFA] font-medium text-[#18181B] hover:bg-[#F4F4F5]'
                }`}
              >
                <span>{l.native === l.english ? l.english : `${l.native} · ${l.english}`}</span>
                {isSelected && <Check className="size-4 shrink-0 text-white" />}
              </button>
            )
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-heading text-[15px] font-bold text-[#18181B]">Sample Workspace Data</h3>
            <p className="mt-0.5 text-[13px] text-[#71717A]">
              Restore sample karigars, orders, ledger entries, and statements.
            </p>
            {done && <p className="mt-1.5 text-[13px] font-semibold text-success">Sample data restored.</p>}
          </div>
          {confirming ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-xl border border-[#E4E4E7] bg-white px-4 py-2 text-[13px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  resetSampleData()
                  setConfirming(false)
                  setDone(true)
                }}
                className="rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                Reset now
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDone(false)
                setConfirming(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2 text-[13px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
            >
              <RotateCcw className="size-3.5" />
              Reset sample data
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
