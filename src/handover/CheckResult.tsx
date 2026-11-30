import { motion } from 'framer-motion'

import { CheckGlyph, WarningGlyph } from '../components/icons'
import type { ReceiveResult } from '../data/models'
import { channelPhrase, firstName, plural } from '../data/selectors'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams, percent, shortDate, time24 } from '../lib/format'
import { timing } from '../theme/tokens'
import { Panel } from './Shell'

const pct1 = (n: number) => `${n.toFixed(1)}%`

/** The automatic check: green "Closed cleanly" with the loss bar, or red "Extra loss flagged" with the numbers. */
export function CheckResult({ result: r }: { result: ReceiveResult }) {
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === r.karigarId))
  const order = useAppStore((s) => s.orders.find((o) => o.no === r.orderNo))
  const addToSettlement = useAppStore((s) => s.addToSettlement)
  const first = firstName(karigar)
  const used = r.allowed > 0 ? Math.max(0, Math.round((r.loss / r.allowed) * 100)) : null
  const allowedLabel = r.wastagePct === null ? 'Allowed (not set)' : `Allowed (${percent(r.wastagePct)})`
  const reach = channelPhrase(karigar)

  const numbers = [
    { label: 'Given', value: grams(r.given) },
    { label: 'Piece + scrap', value: grams(r.piece + r.scrap) },
    { label: 'Real loss', value: grams(r.loss), danger: !r.clean },
    { label: allowedLabel, value: grams(r.allowed) },
  ]

  return (
    <div className="flex flex-col gap-5">
      <motion.section
        initial={{ opacity: 0, scale: 0.98 }}
        animate={r.clean ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, x: [0, -6, 6, -3, 3, 0] }}
        transition={{ duration: 0.45, ease: timing.easeEmphasized }}
        className={cn(
          'flex flex-col items-start gap-5 rounded-[24px] border p-7 sm:flex-row sm:items-center sm:p-9',
          r.clean ? 'border-success-border bg-success-tint' : 'border-danger-border bg-danger-tint',
        )}
      >
        <span
          className={cn(
            'flex size-16 shrink-0 items-center justify-center rounded-full bg-surface',
            r.clean ? 'text-success' : 'text-danger',
          )}
        >
          {r.clean ? <CheckGlyph size={32} /> : <WarningGlyph size={32} strokeWidth={2.2} />}
        </span>
        <div className="flex flex-col gap-1">
          <p className={cn('text-[13px] font-bold tracking-[0.1em] uppercase', r.clean ? 'text-success' : 'text-danger')}>
            {r.orderNo}
            {order?.item ? ` · ${order.item}` : ''} · {karigar?.name}
          </p>
          <h2 className={cn('font-heading text-[clamp(28px,3vw,38px)] font-bold tracking-[-0.02em]', r.clean ? 'text-success' : 'text-danger')}>
            {r.clean ? 'Closed cleanly' : 'Extra loss flagged'}
          </h2>
          <p className={cn('text-[16px] tabular-nums', r.clean ? 'text-success-deep' : 'text-danger-deep')}>
            {r.clean
              ? 'Loss is within the agreed limit.'
              : `${grams(r.extra)} over the limit · flagged to you and ${first}. The fix is agreed at month-end settlement.`}
          </p>
        </div>
      </motion.section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {numbers.map((n) => (
          <div key={n.label} className="rounded-[18px] border border-line bg-surface p-5">
            <p className="text-[13px] font-medium text-muted">{n.label}</p>
            <p className={cn('mt-1 font-heading text-[26px] font-bold tabular-nums', n.danger && 'text-danger')}>{n.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {r.clean ? (
          <Panel className="flex flex-col gap-4">
            {used !== null && (
              <div className="flex flex-col gap-2.5">
                <div className="flex justify-between text-[14px] tabular-nums">
                  <span className="font-semibold">Loss used</span>
                  <span className="text-muted">{used}% of limit</span>
                </div>
                <div role="meter" aria-label="Loss used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className="h-3 rounded-full bg-line">
                  <motion.div
                    className="h-3 rounded-full bg-success"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(used, 100)}%` }}
                    transition={{ duration: 0.9, ease: timing.easeEmphasized, delay: 0.2 }}
                  />
                </div>
              </div>
            )}
            <p className="flex justify-between text-[15px]">
              <span className="text-muted">{r.orderNo} balance</span>
              <b className="tabular-nums">{grams(r.jobBalance)}</b>
            </p>
          </Panel>
        ) : (
          <Panel className="flex flex-col gap-2 bg-neutral-tint">
            <h3 className="text-[15px] font-semibold">AI wastage check</h3>
            <p className="text-[15px] leading-[1.55] text-muted tabular-nums">
              {r.history
                ? `His average on ${r.history.similar ? `similar ${plural(r.history.noun)}` : 'earlier jobs'} is ${pct1(r.history.averagePct)}. This job: ${pct1((r.loss / r.given) * 100)}.`
                : `No earlier returned jobs to compare yet. This job: ${pct1((r.loss / r.given) * 100)}.`}
            </p>
            <p className="text-[14px] text-muted tabular-nums">Still with {first} for this job: {grams(r.jobBalance)}</p>
          </Panel>
        )}
        <Panel className="flex flex-col gap-3">
          <h3 className="text-[15px] font-semibold">Recorded</h3>
          <p className="flex items-center gap-2 text-[15px] text-success">
            <CheckGlyph size={16} /> Piece and scrap confirmed by thumbprint · {shortDate(r.at)} {time24(r.at)}
          </p>
          <p className="flex items-center gap-2 text-[15px] text-success">
            <CheckGlyph size={16} /> Slip printed{reach ? ` · receipt sent to ${first} ${reach}` : ''}
          </p>
          {!r.clean &&
            (order?.inSettlement ? (
              <p className="flex items-center gap-2 text-[15px] text-success">
                <CheckGlyph size={16} /> Added to the month-end settlement
              </p>
            ) : (
              <button
                type="button"
                onClick={() => addToSettlement(r.orderNo)}
                className="mt-1 rounded-button bg-primary px-5 py-3.5 text-[15px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
              >
                Add to month-end settlement
              </button>
            ))}
        </Panel>
      </div>
    </div>
  )
}
