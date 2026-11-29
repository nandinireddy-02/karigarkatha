import { useEffect, useState } from 'react'

import { verifyChain, type ChainCheck } from './services/hash'
import { useAppStore } from './store'

/** Re-verifies the whole hash chain whenever the ledger changes (including when new hashes are sealed). */
export function useChainCheck(): ChainCheck | null {
  const ledger = useAppStore((s) => s.ledger)
  const [check, setCheck] = useState<{ ledger: typeof ledger; result: ChainCheck } | null>(null)

  useEffect(() => {
    let alive = true
    void verifyChain(ledger).then((result) => {
      if (alive) setCheck({ ledger, result })
    })
    return () => {
      alive = false
    }
  }, [ledger])

  // Only report a result for the ledger currently shown.
  return check?.ledger === ledger ? check.result : null
}
