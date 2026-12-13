import { Lock, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useAuthStore } from '../data/authStore'
import { useAppStore } from '../data/store'

export function VaultLockModal() {
  const unlocked = useAuthStore((s) => s.unlocked)
  const usingDefaultPin = useAuthStore((s) => s.usingDefaultPin)
  const checkStatus = useAuthStore((s) => s.checkStatus)
  const unlockWithPin = useAuthStore((s) => s.unlockWithPin)
  const hydrateFromVault = useAppStore((s) => s.hydrateFromVault)

  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!unlocked) {
      void checkStatus()
    }
  }, [unlocked, checkStatus])

  if (unlocked) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pin.trim()) return
    setBusy(true)
    setError(null)
    try {
      await unlockWithPin(pin)
      setPin('')
      void hydrateFromVault()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Owner PIN')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/90 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-[24px] border border-line bg-surface p-7 shadow-mock">
        <div className="mb-5 flex flex-col items-center text-center">
          <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary-tint text-primary">
            <Lock className="size-5" aria-hidden="true" />
          </span>
          <h2 className="font-heading text-[20px] font-bold tracking-tight text-ink">
            KarigarKhata Security Vault
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            AES-256-GCM encrypted workspace. Enter Owner PIN to unlock.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter Owner PIN"
            className="w-full rounded-xl border border-line bg-canvas px-4 py-3 text-center font-heading text-[18px] font-bold tracking-[0.25em] text-ink focus:border-primary focus:bg-surface focus:outline-none"
          />

          {usingDefaultPin && (
            <p className="text-center text-[11.5px] text-muted">
              Default initial PIN: <span className="font-semibold text-primary">2610</span> (change in Settings)
            </p>
          )}

          {error && (
            <p className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2 text-center text-[12px] font-medium text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !pin.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-[14px] font-semibold text-on-dark transition-colors hover:bg-primary-dark disabled:opacity-60"
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            {busy ? 'Unlocking Vault…' : 'Unlock Vault'}
          </button>
        </form>
      </div>
    </div>
  )
}
