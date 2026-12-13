import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { SaaSLayout } from '../components/Layout'
import { VaultLockModal } from '../components/VaultLockModal'
import { useAuthStore } from '../data/authStore'
import { useAppStore } from '../data/store'
import { DemoControls } from './DemoControls'
import { PageTransition } from './PageTransition'

/**
 * The app (setup + owner app): wraps owner workspace routes in the VoicePulse-style SaaSLayout,
 * while keeping SetupWizard and KarigarView full-screen.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const unlocked = useAuthStore((s) => s.unlocked)
  const hydrateFromVault = useAppStore((s) => s.hydrateFromVault)
  const isFullScreenFlow = pathname.startsWith('/app/setup')

  useEffect(() => {
    if (unlocked) {
      void hydrateFromVault()
    }
  }, [unlocked, hydrateFromVault])

  return (
    <div className="relative min-h-dvh w-full bg-ground">
      {isFullScreenFlow ? (
        <main className="relative min-h-dvh w-full">
          <PageTransition fullScreen />
        </main>
      ) : (
        <SaaSLayout>
          <PageTransition />
        </SaaSLayout>
      )}
      <DemoControls />
      <VaultLockModal />
    </div>
  )
}
