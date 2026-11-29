import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'

import { Screen11Login } from '../features/flow1-setup/Screen11Login'
import { Screen12Language } from '../features/flow1-setup/Screen12Language'
import { Screen13ConnectBox } from '../features/flow1-setup/Screen13ConnectBox'
import { Screen14AddKarigar } from '../features/flow1-setup/Screen14AddKarigar'
import { Screen21Home } from '../features/flow2-gold-out/Screen21Home'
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
import { IntroPage } from '../landing/IntroPage'
import { AppShell } from './AppShell'

/** Dev-only design review. Not linked anywhere and not included in production builds. */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: '/gallery', lazy: () => import('../gallery/GalleryPage').then((m) => ({ Component: m.GalleryPage })) }]
  : []

export const router = createBrowserRouter([
  { path: '/', element: <IntroPage /> },
  {
    path: '/setup',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="login" replace /> },
      { path: 'login', element: <Screen11Login /> },
      { path: 'language', element: <Screen12Language /> },
      { path: 'counter-box', element: <Screen13ConnectBox /> },
    ],
  },
  {
    path: '/app',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="home" replace /> },
      { path: 'home', element: <Screen21Home /> },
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
      { path: '*', element: <Navigate to="home" replace /> },
    ],
  },
  ...devRoutes,
  { path: '*', element: <Navigate to="/" replace /> },
])
