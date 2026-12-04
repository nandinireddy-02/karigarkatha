import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'

import { Screen14AddKarigar } from '../features/flow1-setup/Screen14AddKarigar'
import { Screen22IssueWho } from '../features/flow2-gold-out/Screen22IssueWho'
import { Screen23IssueTerms } from '../features/flow2-gold-out/Screen23IssueTerms'
import { Screen24IssueWeigh } from '../features/flow2-gold-out/Screen24IssueWeigh'
import { Screen25GoldIssued } from '../features/flow2-gold-out/Screen25GoldIssued'
import { Screen31OrdersList } from '../features/flow3-orders/Screen31OrdersList'
import { Screen32OrderDetail } from '../features/flow3-orders/Screen32OrderDetail'
import { Screen33OrderRisk } from '../features/flow3-orders/Screen33OrderRisk'
import { Screen34CustomerUpdate } from '../features/flow3-orders/Screen34CustomerUpdate'
import { Screen41ReceivePick } from '../features/flow4-receive/Screen41ReceivePick'
import { Screen42ReceivePiece } from '../features/flow4-receive/Screen42ReceivePiece'
import { Screen43ReceiveScrap } from '../features/flow4-receive/Screen43ReceiveScrap'
import { Screen44ReceiveResult } from '../features/flow4-receive/Screen44ReceiveResult'
import { Screen51KarigarsList } from '../features/flow5-settle/Screen51KarigarsList'
import { Screen52GoldAccount } from '../features/flow5-settle/Screen52GoldAccount'
import { Screen53WorkRecord } from '../features/flow5-settle/Screen53WorkRecord'
import { Screen54MonthEndDraft } from '../features/flow5-settle/Screen54MonthEndDraft'
import { SettleTab } from '../features/flow5-settle/SettleTab'
import { KarigarView } from '../features/flow6-karigar-view/KarigarView'
import { SettingsScreen } from '../features/settings/SettingsScreen'
import { SignInPage } from '../auth/SignInPage'
import { SignUpPage } from '../auth/SignUpPage'
import { GiveGold } from '../handover/GiveGold'
import { HandoverHome } from '../handover/HandoverHome'
import { ReceivePiece } from '../handover/ReceivePiece'
import { HomePage } from '../home/HomePage'
import { SectionPage } from '../home/SectionPage'
import { LandingPage } from '../landing/LandingPage'
import { PeoplePage } from '../people/PeoplePage'
import { SetupWizard } from '../setup/SetupWizard'
import { AppShell } from './AppShell'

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
      { path: 'deadlines', element: <SectionPage id="deadlines" /> },
      { path: 'accounts', element: <SectionPage id="accounts" /> },
      { path: 'orders', element: <Screen31OrdersList /> },
      { path: 'orders/:orderId', element: <Screen32OrderDetail /> },
      { path: 'orders/:orderId/risk', element: <Screen33OrderRisk /> },
      { path: 'orders/:orderId/customer', element: <Screen34CustomerUpdate /> },
      { path: 'karigars', element: <Screen51KarigarsList /> },
      { path: 'karigars/new', element: <Screen14AddKarigar /> },
      { path: 'karigars/:karigarId', element: <Screen52GoldAccount /> },
      { path: 'karigars/:karigarId/record', element: <Screen53WorkRecord /> },
      { path: 'karigars/:karigarId/view', element: <KarigarView /> },
      { path: 'settle', element: <SettleTab /> },
      { path: 'settle/:karigarId', element: <Screen54MonthEndDraft /> },
      { path: 'settings', element: <SettingsScreen /> },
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
