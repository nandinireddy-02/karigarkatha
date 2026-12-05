import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Check, Eye } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'

import { appWrap, AppTopBar } from '../app/AppTopBar'
import { karigarPaths, paths } from '../app/paths'
import type { Karigar, Settlement } from '../data/models'
import { balanceOf, channelShort, firstName, goldLines, monthBill, monthStatement, workRecord, type GoldLine } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { useChainCheck } from '../data/useChainCheck'
import { useRouteKarigar } from '../features/flow5-settle/useRouteKarigar'
import { cn } from '../lib/cn'
import { dateTime24, grams, gramsValue, initials, inr, shortDate } from '../lib/format'
import { timing } from '../theme/tokens'

/** Lines shown before "Show all". */
const FIRST_LINES = 8

/** One karigar on one page: gold with him, every handover in plain words, his work and this month's bill. */
export function KarigarProfile() {
  const { id, karigar } = useRouteKarigar()
  const ledger = useAppStore((s) => s.ledger)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])

  if (!karigar) return <Navigate to={paths.people} replace />

  return (
    <div className="min-h-full bg-canvas font-body text-[16px] [line-height:normal] text-ink">
      <AppTopBar />
      <main className={cn(appWrap, 'flex flex-col gap-8 py-10 lg:py-14')}>
        <Link to={paths.people} className="flex w-fit items-center gap-2 text-[15px] font-semibold text-primary no-underline hover:text-primary-dark">
          <ArrowLeft className="size-[18px]" aria-hidden="true" /> Karigars
        </Link>

        <motion.header
          className="flex flex-col gap-8 rounded-[24px] border border-line bg-surface p-8 sm:p-10 lg:flex-row lg:items-center lg:justify-between"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: timing.easeEmphasized }}
        >
          <div className="flex items-center gap-5">
            <span
              aria-hidden="true"
              className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-[22px] font-bold text-gold-bright"
            >
              {initials(karigar.name)}
            </span>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-heading text-[clamp(28px,3.2vw,40px)] leading-[1.1] font-bold tracking-[-0.02em]">{karigar.name}</h1>
              <p className="text-[16px] text-muted">{[karigar.language, channelShort(karigar)].filter(Boolean).join(' · ')}</p>
              <Link
                to={karigarPaths.view(id)}
                className="mt-1 flex w-fit items-center gap-1.5 text-[14px] font-semibold text-primary no-underline hover:text-primary-dark"
              >
                <Eye className="size-4" aria-hidden="true" /> See what he gets
              </Link>
            </div>
          </div>
          <div className="shrink-0 lg:text-right">
            <p className="text-[15px] font-semibold text-muted">Gold with him</p>
            <p className="mt-1 font-heading text-[clamp(40px,5vw,56px)] leading-none font-bold text-primary tabular-nums">
              {gramsValue(balanceOf(ledger, id))}
              <span className="ml-1.5 text-[0.5em] font-semibold">g</span>
            </p>
          </div>
        </motion.header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <GoldGivenReturned karigarId={id} />
          <div className="flex flex-col gap-6">
            <HisWork karigarId={id} />
            <MonthBill karigar={karigar} />
          </div>
        </div>
      </main>
    </div>
  )
}

/** Old gold-account / work-record / statement addresses → the one karigar profile. */
export function ToProfile() {
  const id = useParams().karigarId ?? ''
  return <Navigate to={karigarPaths.account(id)} replace />
}

function Panel({ title, aside, sub, children, id }: { title: string; aside?: ReactNode; sub?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="flex flex-col gap-5 rounded-[20px] border border-line bg-surface p-6 sm:p-8">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[22px] font-bold">{title}</h2>
          {aside}
        </div>
        {sub && <p className="text-[14px] text-muted">{sub}</p>}
      </div>
      {children}
    </section>
  )
}

function TamperProofBadge() {
  const check = useChainCheck()
  if (check?.status === 'broken') {
    return <span className="shrink-0 rounded-full bg-danger-tint px-3 py-1 text-[13px] font-semibold text-danger">Changed after saving</span>
  }
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold',
        check?.status === 'ok' ? 'bg-success-tint text-success' : 'bg-ground text-muted',
      )}
      title="Saved entries can't be changed or deleted"
    >
      Tamper-proof {check?.status === 'ok' ? <Check className="size-3.5" strokeWidth={3} aria-label="checked" /> : '…'}
    </span>
  )
}

function lineText(l: GoldLine): ReactNode {
  if (l.kind === 'gave') return <>Gave <b>{grams(l.grams)}</b> for {l.what}</>
  if (l.kind === 'gaveMore') return <>Gave <b>{grams(l.grams)}</b> more for {l.what} (weight corrected)</>
  return <>Got back {l.what} · <b>{grams(l.grams)}</b></>
}

function lineNote(l: GoldLine): ReactNode {
  if (l.kind !== 'gotBack') return null
  const parts = [l.scrap > 0 && `${grams(l.scrap)} scrap`, l.lossAllowed > 0 && `${grams(l.lossAllowed)} loss allowed`].filter(Boolean)
  return (
    <>
      {parts.length > 0 && <span>+ {parts.join(' · ')}</span>}
      {l.over > 0 && <span className="text-danger">{parts.length > 0 && ' · '}{grams(l.over)} lost over the limit, still with him</span>}
    </>
  )
}

function GoldGivenReturned({ karigarId }: { karigarId: string }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const lines = useMemo(() => goldLines(ledger, orders, karigarId), [ledger, orders, karigarId])
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, FIRST_LINES)

  return (
    <Panel title="Gold given & returned" aside={<TamperProofBadge />} sub="Newest first. He sees the same list.">
      {lines.length === 0 ? (
        <p className="text-[15px] text-muted">Nothing given yet. His account opened at {grams(0)}.</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((l) => {
            const note = lineNote(l)
            return (
              <li key={l.key} className="flex items-start gap-4 border-b border-line py-3.5 first:pt-0 last:border-b-0 last:pb-0">
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                    l.direction === 'out' ? 'bg-gold-tint text-gold-text' : 'bg-success-tint text-success',
                  )}
                >
                  {l.direction === 'out' ? <ArrowUpRight className="size-4" /> : <ArrowDownLeft className="size-4" />}
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-[15px] leading-[1.45]">
                    <span className="text-muted tabular-nums">{shortDate(l.at)} · </span>
                    {lineText(l)}
                  </p>
                  {note && <p className="text-[13px] text-muted tabular-nums">{note}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {lines.length > FIRST_LINES && (
        <button type="button" onClick={() => setAll((v) => !v)} className="w-fit text-[14px] font-semibold text-primary hover:text-primary-dark">
          {all ? 'Show less' : `Show all ${lines.length}`}
        </button>
      )}
    </Panel>
  )
}

function HisWork({ karigarId }: { karigarId: string }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const r = useMemo(() => workRecord(ledger, orders, karigarId, today()), [ledger, orders, karigarId])
  const stats = [
    { label: 'Jobs done', value: String(r.jobsDone) },
    { label: 'On time', value: r.onTimePct === null ? '—' : `${Math.round(r.onTimePct)}%` },
    { label: 'Average loss', value: r.avgWastagePct === null ? '—' : `${r.avgWastagePct.toFixed(1)}%` },
  ]

  return (
    <Panel title="His work" sub="Last 6 months">
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-[14px] bg-canvas px-3 py-4 text-center">
            <dt className="text-[13px] text-muted">{s.label}</dt>
            <dd className="font-heading text-[26px] leading-none font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
      {r.jobsDone > 0 && (
        <p className={cn('text-[14px]', r.flags > 0 ? 'text-danger' : 'text-muted')}>
          {r.flags === 0
            ? 'No job lost more gold than agreed.'
            : `${r.flags === 1 ? '1 job' : `${r.flags} jobs`} lost more gold than agreed.`}
        </p>
      )}
    </Panel>
  )
}

const howHeApproves: Record<Karigar['channel'], string> = {
  whatsapp: 'He gets it on WhatsApp and approves with one tap.',
  sms: 'He gets it by SMS and approves by replying.',
  voice: 'A voice call reads it to him; he presses 1 to approve.',
  none: 'It prints on his slip; he approves by thumb at the counter box.',
}

function MonthBill({ karigar }: { karigar: Karigar }) {
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const statement = useMemo(() => monthStatement(ledger, orders, karigar.id, today()), [ledger, orders, karigar.id])
  const settlement = useAppStore((s) => s.settlements.find((x) => x.karigarId === karigar.id && x.period === statement.period))
  const approveAndPay = useAppStore((s) => s.approveAndPay)
  const bill = monthBill(statement, karigar)
  const status: Settlement['status'] = settlement?.status ?? 'draft'
  const first = firstName(karigar)
  const flaggedThisMonth = orders.filter((o) => statement.flaggedOrderNos.includes(o.no))

  const rows = [
    {
      label: 'Pieces returned',
      value: statement.piecesBack === 0 ? 'None yet' : `${statement.piecesBack} · ${grams(statement.pieceGrams)}`,
    },
    { label: 'Making charge', value: bill.rate === null ? 'Not set' : `${inr(bill.rate)} per gram` },
    { label: 'Labour earned', value: inr(bill.labour) },
  ]

  return (
    <Panel id="bill" title="This month's bill" sub={statement.period}>
      <dl className="flex flex-col gap-3 text-[15px]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">{r.label}</dt>
            <dd className="font-semibold tabular-nums">{r.value}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line pt-4">
          <dt className="font-semibold">Amount to pay</dt>
          <dd className="font-heading text-[30px] leading-none font-bold text-primary tabular-nums">{inr(bill.toPay)}</dd>
        </div>
      </dl>

      {flaggedThisMonth.map((o) => (
        <p key={o.no} className="rounded-[12px] bg-danger-tint px-3.5 py-2.5 text-[13px] text-danger">
          {grams(o.flaggedExtraGrams ?? 0)} extra loss on {o.no} is not taken from his pay. It stays in the gold with him.
        </p>
      ))}

      {!bill.toPay ? (
        <p className="text-[14px] text-muted">Nothing to pay yet. The bill fills in as he returns pieces.</p>
      ) : status === 'draft' ? (
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => approveAndPay(karigar.id, statement.period)}
            className="flex items-center justify-center rounded-button bg-primary px-5 py-3.5 text-[16px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
          >
            Approve &amp; pay {inr(bill.toPay)}
          </button>
          <p className="text-[13px] text-muted">{howHeApproves[karigar.channel]}</p>
        </div>
      ) : status === 'paid' ? (
        <p role="status" className="flex items-center gap-2 rounded-[12px] bg-success-tint px-4 py-3 text-[15px] font-semibold text-success">
          <Check className="size-[18px]" strokeWidth={3} aria-hidden="true" />
          Paid{settlement?.paidAt ? ` · ${dateTime24(settlement.paidAt)}` : ''}
        </p>
      ) : (
        <p role="status" className="flex items-center gap-2.5 rounded-[12px] bg-gold-tint px-4 py-3 text-[15px] font-semibold text-gold-text">
          <span className="relative flex size-2.5" aria-hidden="true">
            <span className="absolute inset-0 animate-ping rounded-full bg-gold opacity-60" />
            <span className="relative size-2.5 rounded-full bg-gold" />
          </span>
          Waiting for {first} to approve
        </p>
      )}
    </Panel>
  )
}
