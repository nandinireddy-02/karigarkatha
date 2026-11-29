import { useEffect, useMemo } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { karigarPaths, paths, settlePaths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { CheckGlyph } from '../../components/icons'
import { LedgerList, LedgerRow } from '../../components/LedgerRow'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { LedgerEntry, Order } from '../../data/models'
import { balanceOf } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { useChainCheck } from '../../data/useChainCheck'
import { entryNoLabel, grams, shortDate, signedGrams } from '../../lib/format'
import { rememberKarigar, useRouteKarigar } from './useRouteKarigar'

const kindLabel: Record<LedgerEntry['kind'], string> = {
  goldOut: 'Gold out',
  pieceIn: 'Piece in',
  scrapIn: 'Scrap in',
  wastageAllowed: 'Wastage allowed',
  correction: 'Correction',
  payment: 'Payment recorded',
}

const proofLabel: Record<LedgerEntry['proof'], string> = {
  thumb: 'thumb',
  otp: 'OTP',
  thumbOtp: 'thumb + OTP',
  autoCheck: 'auto check',
  owner: 'by you',
}

/** "−48.200" / "+50.000" (the unit is implied in the ledger list). */
const signedValue = (g: number) => signedGrams(g).replace(/ g$/, '')

function rowFor(e: LedgerEntry, orders: Order[]) {
  const no = entryNoLabel(e.no)
  const title = e.orderNo ? `${kindLabel[e.kind]} · ${e.orderNo}` : kindLabel[e.kind]
  let meta = `${shortDate(e.at)} · ${proofLabel[e.proof]} · ${no}`
  if (e.kind === 'correction') meta = `New entry, both sides saw it · ${no}`
  if (e.kind === 'wastageAllowed') {
    const flagged = orders.find((o) => o.no === e.orderNo)?.flaggedExtraGrams
    meta = `${shortDate(e.at)} · auto check · ${flagged ? 'limit reached, extra flagged' : 'job closed'} · ${no}`
  }
  if (e.kind === 'payment') meta = `${shortDate(e.at)} · ${e.note ?? 'note'} · ${no}`
  return { title, meta, value: signedValue(e.grams), valueTone: e.grams < 0 ? ('success' as const) : ('ink' as const), highlight: e.kind === 'correction' }
}

/** Gold account — every gram in and out, newest first, on the shared hash-linked ledger. */
export function Screen52GoldAccount() {
  const navigate = useNavigate()
  const back = useBack(paths.karigars)
  const { id, karigar, first } = useRouteKarigar()
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const chain = useChainCheck()
  useEffect(() => rememberKarigar(id), [id])

  const entries = useMemo(() => ledger.filter((e) => e.karigarId === id).sort((a, b) => b.no - a.no), [ledger, id])

  if (!karigar) return <Navigate to={paths.karigars} replace />

  return (
    <Screen>
      <ScreenBar
        onBack={back}
        aside={
          <button
            type="button"
            onClick={() => navigate(karigarPaths.view(id))}
            className="shrink-0 font-body text-[13px] font-semibold text-primary hover:text-primary-dark"
          >
            Karigar's view
          </button>
        }
      >
        {first} · Gold account
      </ScreenBar>
      <ScreenBody className="gap-2.5">
        <section className="flex items-center justify-between gap-3 rounded-panel bg-primary px-4 py-[14px] text-on-dark">
          <div>
            <p className="text-[12px] text-on-primary-soft">Gold with him</p>
            <p className="text-[26px] font-bold tabular-nums">{grams(balanceOf(ledger, id))}</p>
          </div>
          <span className="shrink-0 rounded-full bg-primary-dark px-2.5 py-[5px] text-[12px]">Shared · he sees this too</span>
        </section>

        <p className="text-[13px] font-semibold">Ledger entries</p>
        {entries.length > 0 ? (
          <LedgerList label={`${karigar.name} ledger entries, newest first`}>
            {entries.map((e) => (
              <LedgerRow key={e.no} {...rowFor(e, orders)} />
            ))}
          </LedgerList>
        ) : (
          <p className="text-[13px] text-muted">No entries yet. The account opened at {grams(0)}.</p>
        )}
        <p className="text-[12px] text-muted">Entries are never edited. Each one is hash-linked to the one before it.</p>
        <p aria-live="polite" className="flex items-center gap-1.5 text-[12px] font-semibold tabular-nums">
          {chain?.status === 'ok' ? (
            <span className="flex items-center gap-1.5 text-success">
              <CheckGlyph size={14} />
              Chain verified · {chain.count} entries
            </span>
          ) : chain?.status === 'broken' ? (
            <span className="text-danger">Chain broken at entry {entryNoLabel(chain.brokenAt)}</span>
          ) : (
            <span className="text-muted">Checking chain…</span>
          )}
        </p>

        <Spacer />
        <div className="grid grid-cols-2 gap-2">
          <SecondaryButton size="compact" label="Work record" onClick={() => navigate(karigarPaths.record(id))} />
          <PrimaryButton size="compact" label="Settle month" onClick={() => navigate(settlePaths.statement(id))} />
        </div>
      </ScreenBody>
    </Screen>
  )
}
