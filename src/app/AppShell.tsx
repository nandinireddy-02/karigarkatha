import { useLocation } from 'react-router-dom'

import { SaaSLayout } from '../components/Layout'
import { DemoControls } from './DemoControls'
import { PageTransition } from './PageTransition'

/**
 * The app (setup + owner app): wraps owner workspace routes in the VoicePulse-style SaaSLayout,
 * while keeping SetupWizard and KarigarView full-screen.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const isFullScreenFlow = pathname.startsWith('/app/setup')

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
    </div>
  )
}
