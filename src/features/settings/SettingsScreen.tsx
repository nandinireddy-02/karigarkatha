import { Check, CloudUpload, Globe, Lock, Moon, RotateCcw, ShieldCheck, Sun } from 'lucide-react'
import { useState } from 'react'

import { appLanguages } from '../../data/mock/demoData'
import { useAuthStore } from '../../data/authStore'
import { useAppStore } from '../../data/store'
import { useThemeStore } from '../../data/themeStore'
import { exportVaultBackupBundle } from '../../services/opsAgentApi'

/** Settings: appearance (dark/light), app language selector, and sample data reset. */
export function SettingsScreen() {
  const selected = useAppStore((s) => s.shop.appLanguage)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)
  const resetSampleData = useAppStore((s) => s.resetSampleData)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState(false)
  const lockVault = useAuthStore((s) => s.lockVault)
  const setUsingDefaultPin = useAuthStore((s) => s.setUsingDefaultPin)
  const [oldPin, setOldPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [pinMsg, setPinMsg] = useState<string | null>(null)
  const [backupMsg, setBackupMsg] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)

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

        <div role="radiogroup" aria-label="App language" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

      <section className="rounded-2xl border border-[#E4E4E7] bg-white p-6">
        <div className="mb-4 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary-tint text-primary">
              <ShieldCheck className="size-4" />
            </span>
            <div>
              <h2 className="font-heading text-[16px] font-bold text-[#18181B]">Security Vault &amp; Google Drive Backup</h2>
              <p className="text-[12px] text-[#71717A]">
                AES-256-GCM encrypted SQLite vault, PBKDF2 Owner PIN, and 1-click encrypted backup (drive.file).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => lockVault()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-[12px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <Lock className="size-3.5" />
            Lock Vault Now
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setPinMsg(null)
              try {
                const res = await fetch('/api/auth/change-pin', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ old_pin: oldPin, new_pin: newPin }),
                })
                const d = await res.json().catch(() => ({}))
                if (!res.ok) throw new Error(d.detail || 'PIN update failed')
                setUsingDefaultPin(false)
                setOldPin('')
                setNewPin('')
                setPinMsg('✓ Owner Vault PIN updated')
              } catch (err) {
                setPinMsg(err instanceof Error ? err.message : 'PIN update failed')
              }
            }}
            className="flex flex-col gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4"
          >
            <p className="text-[13px] font-semibold text-[#18181B]">Change Owner Vault PIN</p>
            <input
              type="password"
              value={oldPin}
              onChange={(e) => setOldPin(e.target.value)}
              placeholder="Current PIN"
              className="rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-[13px] text-[#18181B]"
            />
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="New PIN (4-12 digits)"
              className="rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-[13px] text-[#18181B]"
            />
            <button
              type="submit"
              className="rounded-lg bg-primary px-3 py-2 text-[12.5px] font-semibold text-on-dark hover:bg-primary-dark"
            >
              Update Vault PIN
            </button>
            {pinMsg && <p className="text-[12px] font-medium text-primary">{pinMsg}</p>}
          </form>

          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
            <div>
              <p className="text-[13px] font-semibold text-[#18181B]">Encrypted Backup (Google Drive Hook)</p>
              <p className="mt-1 text-[12px] text-[#71717A]">
                Exports an AES-256-GCM encrypted `.kkvault` snapshot ready for Google Drive (`drive.file` scope).
              </p>
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={async () => {
                setBackupBusy(true)
                setBackupMsg(null)
                try {
                  const res = await exportVaultBackupBundle()
                  const blob = new Blob([res.encrypted_bundle], { type: res.mime_type })
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = res.filename
                  a.click()
                  URL.revokeObjectURL(url)
                  setBackupMsg(`✓ Encrypted bundle ready (${res.filename})`)
                } catch (err) {
                  setBackupMsg(err instanceof Error ? err.message : 'Backup export failed')
                } finally {
                  setBackupBusy(false)
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-[12.5px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
            >
              <CloudUpload className="size-3.5" />
              {backupBusy ? 'Encrypting Vault…' : 'Export Encrypted .kkvault Backup'}
            </button>
            {backupMsg && <p className="text-[12px] font-medium text-primary">{backupMsg}</p>}
          </div>
        </div>
      </section>
    </div>
  )
}
