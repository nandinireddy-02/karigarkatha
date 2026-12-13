import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'

import { Screen14AddKarigar } from '../features/flow1-setup/Screen14AddKarigar'
import { Screen22IssueWho } from '../features/flow2-gold-out/Screen22IssueWho'
import { Screen23IssueTerms } from '../features/flow2-gold-out/Screen23IssueTerms'
import { Screen24IssueWeigh } from '../features/flow2-gold-out/Screen24IssueWeigh'
import { Screen25GoldIssued } from '../features/flow2-gold-out/Screen25GoldIssued'
import { Screen32OrderDetail } from '../features/flow3-orders/Screen32OrderDetail'
import { Screen33OrderRisk } from '../features/flow3-orders/Screen33OrderRisk'
import { Screen34CustomerUpdate } from '../features/flow3-orders/Screen34CustomerUpdate'
import { Screen41ReceivePick } from '../features/flow4-receive/Screen41ReceivePick'
import { Screen42ReceivePiece } from '../features/flow4-receive/Screen42ReceivePiece'
import { Screen43ReceiveScrap } from '../features/flow4-receive/Screen43ReceiveScrap'
import { Screen44ReceiveResult } from '../features/flow4-receive/Screen44ReceiveResult'
import { KarigarView } from '../features/flow6-karigar-view/KarigarView'
import { SettingsScreen } from '../features/settings/SettingsScreen'
import { AccountsPage } from '../accounts/AccountsPage'
import { SignInPage } from '../auth/SignInPage'
import { SignUpPage } from '../auth/SignUpPage'
import { DeadlinesPage } from '../deadlines/DeadlinesPage'
import { GiveGold } from '../handover/GiveGold'
import { HandoverHome } from '../handover/HandoverHome'
import { ReceivePiece } from '../handover/ReceivePiece'
import { HomePage } from '../home/HomePage'
import { LandingPage } from '../landing/LandingPage'
import { KarigarProfile, ToProfile } from '../people/KarigarProfile'
import { PeoplePage } from '../people/PeoplePage'
import { SetupWizard } from '../setup/SetupWizard'
import { AppShell } from './AppShell'

const SettlementDetailPage = lazy(() =>
  import('../accounts/SettlementDetailPage').then((m) => ({ default: m.SettlementDetailPage })),
)
const OwnerProfilePage = lazy(() =>
  import('../features/owner/OwnerProfilePage').then((m) => ({ default: m.OwnerProfilePage })),
)
const OpsAgentPage = lazy(() =>
  import('../features/ops-agent/OpsAgentPage').then((m) => ({ default: m.OpsAgentPage })),
)
const VoiceAiAgentPage = lazy(() =>
  import('../features/voice/VoiceAiAgentPage').then((m) => ({ default: m.VoiceAiAgentPage })),
)

/** Dev-only design review. Not linked anywhere and not included in production builds. */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/gallery', lazy: () => import('../gallery/GalleryPage').then((m) => ({ Component: m.GalleryPage })) }]
  : []

export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/signup', element: <SignUpPage /> },
  { path: '/signin', element: <SignInPage /> },
  // Old setup addresses → the new sign-in / setup screens.
  { path: '/setup/counter-box', element: <Navigate to="/app/setup" replace /> },
  { path: '/setup/*', element: <Navigate to="/signin" replace /> },
  {
    path: '/app',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'home', element: <Navigate to="/app" replace /> },
      { path: 'setup', element: <SetupWizard /> },
      { path: 'handover', element: <HandoverHome /> },
      { path: 'handover/give', element: <GiveGold /> },
      { path: 'handover/receive', element: <ReceivePiece /> },
      { path: 'people', element: <PeoplePage /> },
      { path: 'deadlines', element: <DeadlinesPage /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'accounts/:karigarId', element: <Suspense fallback={null}><SettlementDetailPage /></Suspense> },
      { path: 'orders', element: <Navigate to="/app/deadlines" replace /> },
      { path: 'orders/:orderId', element: <Screen32OrderDetail /> },
      { path: 'orders/:orderId/risk', element: <Screen33OrderRisk /> },
      { path: 'orders/:orderId/customer', element: <Screen34CustomerUpdate /> },
      { path: 'karigars', element: <Navigate to="/app/people" replace /> },
      { path: 'karigars/new', element: <Screen14AddKarigar /> },
      { path: 'karigars/:karigarId', element: <KarigarProfile /> },
      { path: 'karigars/:karigarId/record', element: <ToProfile /> },
      { path: 'karigars/:karigarId/view', element: <KarigarView /> },
      { path: 'settle', element: <Navigate to="/app/accounts" replace /> },
      { path: 'settle/:karigarId', element: <ToProfile /> },
      { path: 'settings', element: <SettingsScreen /> },
      { path: 'owner-profile', element: <Suspense fallback={null}><OwnerProfilePage /></Suspense> },
      { path: 'voice-ai', element: <Suspense fallback={null}><VoiceAiAgentPage /></Suspense> },
      { path: 'ops-agent', element: <Suspense fallback={null}><OpsAgentPage /></Suspense> },
      { path: 'issue', element: <Screen22IssueWho /> },
      { path: 'issue/terms', element: <Screen23IssueTerms /> },
      { path: 'issue/weigh', element: <Screen24IssueWeigh /> },
      { path: 'issue/done', element: <Screen25GoldIssued /> },
      { path: 'receive', element: <Screen41ReceivePick /> },
      { path: 'receive/piece', element: <Screen42ReceivePiece /> },
      { path: 'receive/scrap', element: <Screen43ReceiveScrap /> },
      { path: 'receive/result', element: <Screen44ReceiveResult /> },
      { path: '*', element: <Navigate to="/app" replace /> },
    ],
  },
  ...devRoutes,
  { path: '*', element: <Navigate to="/" replace /> },
])
