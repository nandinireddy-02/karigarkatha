import './theme/fonts'
import './theme/theme.css'

import { MotionConfig } from 'framer-motion'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'

import { router } from './app/router'
import { sealSeedLedger } from './data/store'
import { SiteTranslator } from './i18n/SiteTranslator'

// Hash-link the seed ledger (each entry stores hash(previous hash + entry data)).
void sealSeedLedger()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Respect the system "reduce motion" setting everywhere. */}
    <MotionConfig reducedMotion="user">
      <SiteTranslator />
      <RouterProvider router={router} />
    </MotionConfig>
  </StrictMode>,
)
