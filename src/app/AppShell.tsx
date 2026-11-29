import { DemoControls } from './DemoControls'
import { PageTransition } from './PageTransition'

/**
 * The app (setup + owner app), full screen: the routed screen with fade-through.
 * Tab screens include the bottom navigation themselves, as in the approved designs.
 */
export function AppShell() {
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-surface">
      <main className="relative min-h-0 flex-1">
        <PageTransition />
      </main>
      <DemoControls />
    </div>
  )
}
