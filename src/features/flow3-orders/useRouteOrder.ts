import { useParams } from 'react-router-dom'

import { orderNoFromParam } from '../../app/paths'
import { useAppStore } from '../../data/store'

/** The order named in the URL (/app/orders/A-118/…) and its karigar. */
export function useRouteOrder() {
  const orderNo = orderNoFromParam(useParams().orderId)
  const order = useAppStore((s) => s.orders.find((o) => o.no === orderNo))
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === order?.karigarId))
  return { orderNo, order, karigar, firstName: karigar?.name.split(' ')[0] ?? 'the karigar' }
}
