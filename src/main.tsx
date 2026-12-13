import './theme/fonts'
import './theme/theme.css'

import { MotionConfig } from 'framer-motion'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'

import { router } from './app/router'
import { installAuthFetchInterceptor } from './data/authStore'
import { sealSeedLedger } from './data/store'

// Attach Bearer JWT automatically to /api/* requests and handle 401 Vault lock.
installAuthFetchInterceptor()

// Hash-link the seed ledger (each entry stores hash(previous hash + entry data)).
void sealSeedLedger()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Respect the system "reduce motion" setting everywhere. */}
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  </StrictMode>,
)
