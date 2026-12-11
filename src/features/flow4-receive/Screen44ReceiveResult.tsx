import { motion } from 'framer-motion'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { TextField } from '../../components/Field'
import { CheckGlyph, WarningGlyph } from '../../components/icons'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { SecondaryButton } from '../../components/SecondaryButton'
import { SummaryRows } from '../../components/SummaryRows'
import type { ReceiveResult } from '../../data/models'
import { channelPhrase, plural } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, percent } from '../../lib/format'
import { runOpsTask } from '../../services/opsAgentApi'
import { timing } from '../../theme/tokens'

const pct1 = (n: number) => `${n.toFixed(1)}%`

function numberRows(r: ReceiveResult) {
  return [
    { label: 'Given', value: grams(r.given) },
    { label: 'Piece + scrap', value: grams(r.piece + r.scrap) },
    { label: 'Real loss', value: grams(r.loss) },
    { label: r.wastagePct === null ? 'Allowed (not set)' : `Allowed (${percent(r.wastagePct)})`, value: grams(r.allowed) },
  ]
}

/** Check result — the system compares given vs returned vs allowed wastage (clean or flagged). */
export function Screen44ReceiveResult() {
  const result = useAppStore((s) => s.lastReceive)
  if (!result) return <Navigate to={paths.home} replace />
  return result.clean ? <CleanResult r={result} /> : <FlaggedResult r={result} />
}

function CleanResult({ r }: { r: ReceiveResult }) {
  const navigate = useNavigate()
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === r.karigarId))
  const used = r.allowed > 0 ? Math.max(0, Math.round((r.loss / r.allowed) * 100)) : null
  const firstName = karigar?.name.split(' ')[0]
  const [smsStatus, setSmsStatus] = useState<string | null>(null)
  const [sendingSms, setSendingSms] = useState(false)

  async function sendReceiptSms() {
    setSendingSms(true)
    setSmsStatus(null)
    try {
      const res = await runOpsTask('wastage_check_notify', {
        order_no: r.orderNo,
        karigar_name: karigar?.name ?? 'Karigar',
        karigar_language: karigar?.language ?? 'English',
        karigar_phone: karigar?.phone ?? null,
        issued_grams: r.given,
        piece_grams: r.piece,
        scrap_grams: r.scrap,
        agreed_wastage_pct: r.wastagePct ?? 0,
        historical_avg_pct: r.history?.averagePct ?? null,
        send_real_sms: Boolean(karigar?.phone),
      })
      const del = res.delivery as { status?: string } | undefined
      setSmsStatus(`Wastage receipt SMS: ${del?.status ?? 'sent'}`)
    } catch (err) {
      setSmsStatus(err instanceof Error ? err.message : 'SMS failed')
    } finally {
      setSendingSms(false)
    }
  }

  return (
    <Screen>
      <ScreenBar>Check result</ScreenBar>
      <ScreenBody>
        <section className="flex flex-col items-center gap-1 rounded-panel bg-success-tint p-4 text-center">
          <CheckGlyph size={36} className="text-success" />
          <p className="text-[20px] font-bold text-success">Order closed cleanly</p>
          <p className="text-[13px] text-success-deep">Loss is within the agreed limit</p>
        </section>
        <Card gap={8}>
          <SummaryRows gap={8} rows={numberRows(r)} />
        </Card>
        {used !== null && (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[12px] text-muted tabular-nums">
              <span>Loss used</span>
              <span>{used}% of limit</span>
            </div>
            <div
              role="meter"
              aria-label="Loss used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={used}
              className="h-[10px] rounded-[5px] bg-line"
            >
              <motion.div
                className="h-[10px] rounded-[5px] bg-success"
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(used, 100)}%` }}
                transition={{ duration: timing.slow, ease: timing.easeEmphasized, delay: 0.15 }}
              />
            </div>
          </div>
        )}
        <Card row>
          <span className="text-[14px] text-muted">{r.orderNo} balance</span>
          <b className="tabular-nums">{grams(r.jobBalance)}</b>
        </Card>
        <p className="text-[12px] text-muted">
          Slip printed{karigar && karigar.channel !== 'none' ? ` · receipt sent to ${firstName}` : ''}
        </p>
        <Spacer />
        {smsStatus && <p className="text-[12px] font-semibold text-success">{smsStatus}</p>}
        <SecondaryButton
          label={sendingSms ? 'Sending SMS...' : 'Send Wastage Receipt SMS'}
          disabled={sendingSms}
          onClick={() => void sendReceiptSms()}
        />
        <PrimaryButton label="Done" onClick={() => navigate(paths.home)} />
      </ScreenBody>
    </Screen>
  )
}

function FlaggedResult({ r }: { r: ReceiveResult }) {
  const navigate = useNavigate()
  const karigar = useAppStore((s) => s.karigars.find((k) => k.id === r.karigarId))
  const inSettlement = useAppStore((s) => s.orders.find((o) => o.no === r.orderNo)?.inSettlement)
  const addToSettlement = useAppStore((s) => s.addToSettlement)
  const logEvent = useAppStore((s) => s.logEvent)
  const firstName = karigar?.name.split(' ')[0] ?? 'the karigar'

  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  const [noteSent, setNoteSent] = useState(false)
  const [smsStatus, setSmsStatus] = useState<string | null>(null)
  const [sendingSms, setSendingSms] = useState(false)

  async function sendReceiptSms() {
    setSendingSms(true)
    setSmsStatus(null)
    try {
      const res = await runOpsTask('wastage_check_notify', {
        order_no: r.orderNo,
        karigar_name: karigar?.name ?? 'Karigar',
        karigar_language: karigar?.language ?? 'English',
        karigar_phone: karigar?.phone ?? null,
        issued_grams: r.given,
        piece_grams: r.piece,
        scrap_grams: r.scrap,
        agreed_wastage_pct: r.wastagePct ?? 0,
        historical_avg_pct: r.history?.averagePct ?? null,
        send_real_sms: Boolean(karigar?.phone),
      })
      const del = res.delivery as { status?: string } | undefined
      setSmsStatus(`Wastage receipt SMS: ${del?.status ?? 'sent'}`)
    } catch (err) {
      setSmsStatus(err instanceof Error ? err.message : 'SMS failed')
    } finally {
      setSendingSms(false)
    }
  }

  const thisJob = r.given > 0 ? (r.loss / r.given) * 100 : 0
  const h = r.history
  const check = h
    ? `His average on ${h.similar ? `similar ${plural(h.noun)}` : 'earlier jobs'} is ${pct1(h.averagePct)}. This job: ${pct1(thisJob)}.`
    : `No earlier returned jobs to compare yet. This job: ${pct1(thisJob)}.`
  const reach = channelPhrase(karigar)

  return (
    <Screen>
      <ScreenBar>Check result</ScreenBar>
      <ScreenBody>
        <section className="flex flex-col items-center gap-1 rounded-panel border border-danger-border bg-danger-tint p-4 text-center">
          <WarningGlyph size={36} strokeWidth={2.2} className="text-danger" />
          <p className="text-[20px] font-bold text-danger tabular-nums">Extra loss: {grams(r.extra)}</p>
          <p className="text-[13px] text-danger-deep">Flagged to you and the karigar</p>
        </section>
        <Card gap={8}>
          <SummaryRows gap={8} rows={numberRows(r)} />
        </Card>
        <Card tone="neutral">
          <p className="text-[13px] font-semibold">AI wastage check</p>
          <p className="text-[13px] text-muted tabular-nums">{check}</p>
        </Card>

        {noteSent && (
          <p className="text-[12px] text-muted">
            Note sent to {firstName}
            {reach ? ` ${reach}` : ' on his slip'}
          </p>
        )}
        {noteOpen && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              const text = note.trim()
              if (!text) return
              logEvent({ orderNo: r.orderNo, kind: 'note', text })
              setNoteOpen(false)
              setNoteSent(true)
            }}
          >
            <TextField label={`Note for ${firstName}`} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
            <PrimaryButton type="submit" label="Send note" disabled={!note.trim()} />
          </form>
        )}

        <Spacer />
        {smsStatus && <p className="text-[12px] font-semibold text-success">{smsStatus}</p>}
        <SecondaryButton
          label={sendingSms ? 'Sending SMS...' : 'Send Wastage Receipt SMS'}
          disabled={sendingSms}
          onClick={() => void sendReceiptSms()}
        />
        <PrimaryButton
          label={inSettlement ? 'Added to month-end settlement' : 'Add to month-end settlement'}
          disabled={inSettlement}
          onClick={() => {
            addToSettlement(r.orderNo)
            navigate(paths.accounts)
          }}
        />
        {!noteOpen && !noteSent && (
          <SecondaryButton label={`Add a note for ${firstName}`} onClick={() => setNoteOpen(true)} />
        )}
      </ScreenBody>
    </Screen>
  )
}
