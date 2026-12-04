import { useParams } from 'react-router-dom'

import { firstName } from '../../data/selectors'
import { useAppStore } from '../../data/store'

/** The karigar named in the URL (/app/karigars/:karigarId). */
export function useRouteKarigar() {
  const id = useParams().karigarId ?? ''
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === id))
  return { id, karigar, first: firstName(karigar) }
}
