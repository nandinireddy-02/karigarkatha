import { ChevronRight, FileDown, Send, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { KarigarAvatar } from '../components/KarigarCard'
import { OtpVerificationModal } from '../components/OtpVerificationModal'
import type { Karigar, Settlement } from '../data/models'
import { firstName, monthBill, monthStatement } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { SectionFrame } from '../home/SectionPage'
import { cn } from '../lib/cn'
import { grams, inr } from '../lib/format'
import {
  fetchSignedMediaUrl,
  generateAndSendSettlementStatement,
  runOpsTask,
} from '../services/opsAgentApi'

const cols = 'md:grid md:grid-cols-[minmax(0,1fr)_170px_140px_190px_20px] md:items-center md:gap-5'

function status(s: Settlement['status'], first: string, nothing: boolean): { label: string; tone: string; dot: string } {
  if (nothing) return { label: 'Nothing to pay yet', tone: 'text-muted', dot: 'bg-line' }
  switch (s) {
    case 'draft':
      return { label: 'Needs your approval', tone: 'text-gold-text', dot: 'bg-gold' }
    case 'ownerApproved':
    case 'approved':
      return { label: `Waiting for ${first}`, tone: 'text-gold-text', dot: 'bg-gold' }
    case 'paid':
      return { label: 'Paid', tone: 'text-success', dot: 'bg-success' }
  }
}

/** Accounts — this month's bill for every karigar; each row opens his profile at the bill. */
export function AccountsPage() {
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)
  const markSettlementOtpVerified = useAppStore((s) => s.markSettlementOtpVerified)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const [otpTarget, setOtpTarget] = useState<{ k: Karigar; period: string; grams: number } | null>(null)
  const [draftNotice, setDraftNotice] = useState<string | null>(null)
  const [draftingId, setDraftingId] = useState<string | null>(null)
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null)

  const rows = useMemo(
    () =>
      karigars.map((k) => {
        const statement = monthStatement(ledger, orders, k.id, today())
        const bill = monthBill(statement, k)
        const st = settlements.find((x) => x.karigarId === k.id && x.period === statement.period)
        return { k, statement, bill, settlement: st, status: status(st?.status ?? 'draft', firstName(k), !bill.toPay) }
      }),
    [karigars, ledger, orders, settlements],
  )
  const period = monthStatement(ledger, orders, '', today()).period
  const total = rows.reduce((s, r) => s + (r.bill.toPay ?? 0), 0)

  return (
    <SectionFrame id="accounts">
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-[22px] font-bold">{period} bills</h2>
          <p className="text-[15px] text-muted">
            Labour this month <b className="text-ink tabular-nums">{inr(total)}</b>
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
          <div className={cn(cols, 'hidden border-b border-line bg-canvas px-6 py-3 text-[11px] font-medium uppercase tracking-[0.06em] text-muted')}>
            <span>Karigar</span>
            <span>Pieces returned</span>
            <span className="text-right">Amount to pay</span>
            <span>Status</span>
            <span />
          </div>
          <ul>
            {rows.map(({ k, statement, bill, settlement: st, status: s }) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line last:border-b-0">
                <Link
                  to={`${paths.accounts}/${encodeURIComponent(k.id)}`}
                  className={cn(cols, 'group flex min-w-0 flex-1 items-center gap-4 px-5 py-4 text-ink no-underline transition-colors hover:bg-canvas hover:text-ink sm:px-6')}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3.5">
                    <KarigarAvatar name={k.name} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{k.name}</span>
                      <span className={cn('mt-0.5 flex items-center gap-2 text-[13px] font-semibold md:hidden', s.tone)}>
                        <span aria-hidden="true" className={cn('size-2 rounded-full', s.dot)} />
                        {s.label}
                      </span>
                    </span>
                  </span>
                  <span className="hidden text-[14px] tabular-nums md:block">
                    {statement.piecesBack === 0 ? <span className="text-muted">—</span> : `${statement.piecesBack} · ${grams(statement.pieceGrams)}`}
                  </span>
                  <b className="shrink-0 text-right text-[16px] tabular-nums">{inr(bill.toPay ?? null)}</b>
                  <span className={cn('hidden items-center gap-2 text-[14px] font-semibold md:flex', s.tone)}>
                    <span aria-hidden="true" className={cn('size-2 rounded-full', s.dot)} />
                    {s.label}
                  </span>
                  <ChevronRight className="hidden size-5 text-muted transition-transform group-hover:translate-x-0.5 md:block" aria-hidden="true" />
                </Link>
                <div className="flex flex-wrap items-center gap-2 pr-5 pb-3 md:pb-0">
                  <button
                    type="button"
                    disabled={draftingId === k.id}
                    onClick={async () => {
                      setDraftingId(k.id)
                      setDraftNotice(null)
                      try {
                        const res = await runOpsTask('settlement_draft_notify', {
                          karigar_name: k.name,
                          karigar_language: k.language ?? 'English',
                          karigar_phone: k.phone ?? null,
                          period: statement.period,
                          opening_gold: statement.opening,
                          given_gold: statement.given,
                          returned_gold: statement.returned,
                          closing_gold: statement.closing,
                          piece_grams: statement.pieceGrams,
                          labour_per_gram: bill.rate ?? 0,
                          labour_due: bill.labour ?? 0,
                          adjustments: 0,
                          net_money_due: bill.toPay ?? 0,
                          flagged_excluded_grams: statement.flaggedGrams,
                          send_real_sms: Boolean(k.phone),
                        })
                        const del = res.delivery as { status?: string } | undefined
                        setDraftNotice(`Settlement draft for ${k.name} (${statement.period}): ${del?.status ?? 'ready'}`)
                      } catch (err) {
                        setDraftNotice(err instanceof Error ? err.message : 'Draft failed')
                      } finally {
                        setDraftingId(null)
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                  >
                    <Send className="size-3" />
                    {draftingId === k.id ? 'Drafting...' : 'Draft & Send Settlement SMS'}
                  </button>
                  {st?.otpVerified ? (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2.5 py-1 text-[11px] font-semibold text-success">
                        <ShieldCheck className="size-3" />
                        SMS OTP Verified
                      </span>
                      <button
                        type="button"
                        disabled={pdfBusyId === k.id}
                        onClick={async () => {
                          setPdfBusyId(k.id)
                          setDraftNotice(null)
                          try {
                            const res = await generateAndSendSettlementStatement({
                              karigar_name: k.name,
                              karigar_phone: k.phone,
                              order_id: statement.period,
                              pieces_returned: statement.piecesBack,
                              gold_issued_g: statement.given,
                              gold_returned_g: statement.pieceGrams,
                              wastage_pct:
                                statement.given > 0
                                  ? Number(
                                      (
                                        ((statement.returned - statement.pieceGrams) / statement.given) *
                                        100
                                      ).toFixed(2),
                                    )
                                  : 0,
                              pure_gold_balance_g: statement.closing,
                              labour_inr: bill.toPay ?? 0,
                              otp_verified_at: st.otpVerifiedAt,
                              otp_id: st.verificationToken ?? 'SMS-OTP-VERIFIED',
                              send_whatsapp: Boolean(k.phone),
                            })
                            let openUrl = res.pdf_url
                            try {
                              const signed = await fetchSignedMediaUrl('statement', res.filename)
                              openUrl = signed.url
                            } catch {
                              // Fallback to direct URL if signed-url endpoint unavailable
                            }
                            window.open(openUrl, '_blank', 'noopener,noreferrer')
                            if (res.delivery_mode === 'pdf_document' && res.whatsapp_sent) {
                              setDraftNotice(`✓ PDF Bill Sent on WhatsApp (${res.filename})`)
                            } else if (res.whatsapp_sent) {
                              setDraftNotice(`✓ PDF (${res.filename}) downloaded & WhatsApp summary sent`)
                            } else {
                              setDraftNotice(
                                `✓ PDF (${res.filename}) generated${res.whatsapp_error ? ` · WhatsApp: ${res.whatsapp_error}` : ''}`,
                              )
                            }
                          } catch (err) {
                            setDraftNotice(err instanceof Error ? err.message : 'PDF statement failed')
                          } finally {
                            setPdfBusyId(null)
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-primary bg-primary-tint px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-dark disabled:opacity-60"
                      >
                        <FileDown className="size-3" />
                        {pdfBusyId === k.id ? 'Generating PDF…' : 'Download PDF & Send on WhatsApp'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setOtpTarget({ k, period: statement.period, grams: statement.pieceGrams })}
                      className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
                    >
                      Verify via SMS OTP
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
        {draftNotice && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-emerald-800">
            {draftNotice}
          </p>
        )}
        <p className="text-[13px] text-muted">Making charge × weight of the pieces returned this month. Open a karigar to approve and pay.</p>
      </section>

      <OtpVerificationModal
        open={Boolean(otpTarget)}
        onClose={() => setOtpTarget(null)}
        purpose="settlement"
        karigarName={otpTarget?.k.name}
        goldGrams={otpTarget?.grams}
        language={otpTarget?.k.language || 'English'}
        initialPhone={otpTarget?.k.phone}
        referenceId={otpTarget ? `settlement-${otpTarget.k.id}-${otpTarget.period}` : undefined}
        onVerified={(res) => {
          if (!otpTarget) return
          if (!otpTarget.k.phone && res.phone) {
            updateKarigarPhone(otpTarget.k.id, res.phone)
          }
          markSettlementOtpVerified(otpTarget.k.id, otpTarget.period, {
            otpVerifiedAt: res.verified_at,
            verificationToken: res.verification_token,
            otpMaskedPhone: res.masked_phone,
          })
        }}
      />
    </SectionFrame>
  )
}
