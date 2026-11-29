import { useParams } from 'react-router-dom'

import { firstName } from '../../data/selectors'
import { useAppStore } from '../../data/store'

/** The karigar named in the URL (/app/karigars/:karigarId, /app/settle/:karigarId). */
export function useRouteKarigar() {
  const id = useParams().karigarId ?? ''
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === id))
  return { id, karigar, first: firstName(karigar) }
}

/** Remembers the last account opened, so the Karigars list can highlight it on return. */
let lastOpened: string | null = null
export const rememberKarigar = (id: string) => {
  lastOpened = id
}
export const lastOpenedKarigar = () => lastOpened
