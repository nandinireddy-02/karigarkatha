import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LockKeyhole, PhoneCall, ShieldCheck, Smartphone, Store, Users } from 'lucide-react'

import { karigarPaths } from '../../app/paths'
import {
  KarigarCallHistoryList,
  KarigarVoiceCallPanel,
  triggerKarigarAiCall,
} from '../../components/KarigarVoiceCallPanel'
import { OtpVerificationModal } from '../../components/OtpVerificationModal'
import { useCallHistoryStore } from '../../data/callHistory'
import { balanceOf } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, initials } from '../../lib/format'
import {
  fetchOtpAudit,
  fetchOtpStatus,
  type OtpAuditRecord,
  type OtpStatusResponse,
} from '../../services/otpApi'

/** Super Admin (Shop Owner) Profile, Quick AI Call Console, and Global Call Logs. */
export function OwnerProfilePage() {
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const calls = useCallHistoryStore((s) => s.calls)
  const addCall = useCallHistoryStore((s) => s.addCall)
  const syncFromBackend = useCallHistoryStore((s) => s.syncFromBackend)

  useEffect(() => {
    void syncFromBackend(karigars)
  }, [karigars, syncFromBackend])

  const [selectedKarigarId, setSelectedKarigarId] = useState<string>(karigars[0]?.id ?? '')
  const [extension, setExtension] = useState<'1002' | '1001'>('1002')
  const [calling, setCalling] = useState(false)
  const [activeCallId, setActiveCallId] = useState<string | null>(null)
  const [callError, setCallError] = useState<string | null>(null)
  const [otpStatus, setOtpStatus] = useState<OtpStatusResponse | null>(null)
  const [otpAudit, setOtpAudit] = useState<OtpAuditRecord[]>([])
  const [testOtpPhone, setTestOtpPhone] = useState(shop.owner?.mobile ? `+91${shop.owner.mobile}` : '')
  const [testOtpOpen, setTestOtpOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'calls' | 'otp'>('calls')
  const [filterKarigar, setFilterKarigar] = useState<string>('all')

  const filteredCalls = useMemo(() => {
    if (filterKarigar === 'all') return calls
    return calls.filter(
      (c) => c.karigarId === filterKarigar || c.karigarName.toLowerCase() === filterKarigar.toLowerCase(),
    )
  }, [calls, filterKarigar])

  const refreshOtpData = useCallback(async () => {
    try {
      const [st, audit] = await Promise.all([fetchOtpStatus(), fetchOtpAudit()])
      setOtpStatus(st)
      setOtpAudit(audit)
    } catch {
      // ignore transient error
    }
  }, [])

  useEffect(() => {
    void refreshOtpData()
  }, [refreshOtpData])

  const ownerName = shop.owner?.name || 'Shop owner'
  const ownerPhone = shop.owner?.mobile ? `+91 ${shop.owner.mobile}` : '+91 6281349993'
  const shopTitle = shop.name || 'Your shop'
  const shopLocation = [shop.city, shop.state].filter(Boolean).join(', ') || 'KarigarKhata Workshop'

  const goldOut = useMemo(
    () => karigars.reduce((sum, k) => sum + balanceOf(ledger, k.id), 0),
    [karigars, ledger],
  )
  const selectedKarigar = karigars.find((k) => k.id === selectedKarigarId) ?? karigars[0] ?? null

  const activeContext = useMemo(() => {
    if (!selectedKarigar) return ''
    const bal = balanceOf(ledger, selectedKarigar.id)
    const open = orders.filter((o) => o.karigarId === selectedKarigar.id && o.status !== 'returned').length
    return `Gold balance: ${grams(bal)} • ${open} open job${open === 1 ? '' : 's'}${
      selectedKarigar.language ? ` • Language: ${selectedKarigar.language}` : ''
    }`
  }, [selectedKarigar, ledger, orders])

  const handleLaunchCall = async () => {
    if (!selectedKarigar || calling) return
    const recordId = `call-${Date.now()}`
    setCalling(true)
    setCallError(null)
    setActiveCallId(recordId)
    addCall({
      id: recordId,
      karigarId: selectedKarigar.id,
      karigarName: selectedKarigar.name,
      extension,
      startedAt: new Date().toISOString(),
      context: activeContext,
      callerTranscript: '',
      aiReply: '',
      turns: 0,
      creditsUsed: 0,
      status: 'Ringing',
    })
    try {
      const res = await triggerKarigarAiCall({
        extension,
        contactName: selectedKarigar.name,
        context: activeContext,
        language: selectedKarigar.language || 'English',
      })
      if (!res.initiated) {
        setCallError(res.detail || `Failed to ring SIP ${extension}`)
      }
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Unable to initiate AI call')
    } finally {
      setCalling(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Super Admin Profile Card */}
      <section className="rounded-2xl border border-primary bg-primary p-6 text-on-dark">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-dark font-heading text-[18px] font-bold text-white">
              {initials(ownerName)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[22px] font-bold text-white">{ownerName}</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-dark px-2.5 py-0.5 text-[11px] font-bold text-gold-bright">
                  <ShieldCheck className="size-3.5" /> Super Admin
                </span>
              </div>
              <p className="text-[13px] text-on-primary-soft tabular-nums">{ownerPhone}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-on-primary-soft">
                <Store className="size-3.5" /> {shopTitle} · {shopLocation}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:min-w-[360px]">
            <div className="rounded-xl border border-white/10 bg-primary-dark px-4 py-3">
              <p className="text-[11px] text-[#A1A1AA]">Total Gold Out</p>
              <p className="mt-0.5 font-heading text-[17px] font-bold tabular-nums text-[#FBBF24]">
                {grams(goldOut)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-primary-dark px-4 py-3">
              <p className="text-[11px] text-[#A1A1AA]">Karigars</p>
              <p className="mt-0.5 font-heading text-[17px] font-bold tabular-nums text-white">
                {karigars.length}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-primary-dark px-4 py-3">
              <p className="text-[11px] text-[#A1A1AA]">AI Calls</p>
              <p className="mt-0.5 font-heading text-[17px] font-bold tabular-nums text-white">
                {calls.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Step 1: Quick AI Call Console */}
      <section className="rounded-2xl border border-[#E6DFD1] bg-white p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[#E6DFD1] pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332]">
              Step 1 · Quick AI Call Console
            </p>
            <h3 className="font-heading text-[16px] font-bold">
              Select a karigar &amp; SIP extension to launch a live AI voice call
            </h3>
          </div>
          <Users className="size-5 text-muted" />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            aria-label="Select karigar"
            value={selectedKarigar?.id ?? ''}
            onChange={(e) => setSelectedKarigarId(e.target.value)}
            className="rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] px-3.5 py-2.5 text-[14px] font-medium text-ink sm:col-span-2 focus:border-[#1B4332] focus:outline-none"
          >
            {karigars.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({grams(balanceOf(ledger, k.id))})
              </option>
            ))}
          </select>

          <select
            aria-label="Select SIP extension"
            value={extension}
            onChange={(e) => setExtension(e.target.value as '1002' | '1001')}
            className="rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] px-3.5 py-2.5 text-[14px] font-medium text-ink focus:border-[#1B4332] focus:outline-none"
          >
            <option value="1002">SIP 1002 (Softphone)</option>
            <option value="1001">SIP 1001 (Local)</option>
          </select>
        </div>

        {selectedKarigar && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] px-4 py-3">
            <p className="text-[13px] text-muted tabular-nums">{activeContext}</p>
            <button
              type="button"
              disabled={calling}
              onClick={() => void handleLaunchCall()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold !text-white transition hover:bg-primary-dark disabled:opacity-50"
            >
              <PhoneCall className="size-4 text-white" />
              <span>{calling ? 'Calling...' : `Call ${selectedKarigar.name}`}</span>
            </button>
          </div>
        )}
      </section>

      {activeCallId && selectedKarigar && (
        <KarigarVoiceCallPanel
          karigar={selectedKarigar}
          extension={extension}
          contextSummary={activeContext}
          callError={callError}
          callRecordId={activeCallId}
          onClose={() => setActiveCallId(null)}
        />
      )}

      {/* Clean Tab Bar: Call History vs SMS OTP Gateway */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DFD1] pb-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`rounded-xl px-4 py-2 text-[13px] font-semibold transition ${
              activeTab === 'calls'
                ? 'bg-primary text-on-dark'
                : 'border border-[#E6DFD1] bg-white text-[#18181B] hover:bg-[#FAF7F2]'
            }`}
          >
            Call History &amp; Recordings ({calls.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('otp')}
            className={`rounded-xl px-4 py-2 text-[13px] font-semibold transition ${
              activeTab === 'otp'
                ? 'bg-primary text-on-dark'
                : 'border border-[#E6DFD1] bg-white text-[#18181B] hover:bg-[#FAF7F2]'
            }`}
          >
            SMS OTP Gateway &amp; Audit ({otpAudit.length})
          </button>
        </div>
        {activeTab === 'calls' && (
          <select
            aria-label="Filter calls by karigar"
            value={filterKarigar}
            onChange={(e) => setFilterKarigar(e.target.value)}
            className="rounded-xl border border-[#E6DFD1] bg-white px-3 py-1.5 text-[13px] font-medium text-[#18181B] focus:border-[#1B4332] focus:outline-none"
          >
            <option value="all">All Karigars ({calls.length})</option>
            {karigars.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Step 2: Global Chronological Call History */}
      {activeTab === 'calls' && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332]">
                Step 2 · Chronological Call History
              </p>
              <h3 className="font-heading text-[16px] font-bold">
                Compact call summaries, voice recordings &amp; expandable transcripts
              </h3>
            </div>
            <span className="text-[12px] font-semibold text-muted tabular-nums">
              {filteredCalls.length} shown
            </span>
          </div>

          <KarigarCallHistoryList
            calls={filteredCalls}
            showKarigarName
            compactByDefault
            emptyLabel="No AI voice calls yet. Select a Karigar above and click Call."
            onSelectKarigar={(id) => navigate(karigarPaths.account(id))}
          />
        </section>
      )}

      {/* Step 3: Live SMS OTP Gateway & Audit */}
      {activeTab === 'otp' && (
        <section className="rounded-2xl border border-[#E6DFD1] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DFD1] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#1B4332] text-[#E5B84B]">
              <LockKeyhole className="size-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332]">
                Step 3 · Owner Security &amp; Android SMS Gateway
              </p>
              <h3 className="font-heading text-[16px] font-bold text-[#18181B]">
                Live SMS OTP Verification &amp; Audit Trail
              </h3>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
              otpStatus?.gateway_configured
                ? 'bg-success-tint text-success'
                : 'bg-[#FEF7E6] text-[#7A4A06]'
            }`}
          >
            <span
              className={`size-2 rounded-full ${
                otpStatus?.gateway_configured ? 'bg-success' : 'bg-[#B45309]'
              }`}
            />
            Android Cloud SMS Gateway:{' '}
            {otpStatus?.gateway_configured ? 'Ready' : 'Not Configured'}
          </span>
        </div>

        {/* Compact Test Real SMS OTP Widget */}
        <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-[13px] font-semibold text-[#18181B]">Test Real SMS OTP</p>
            <p className="text-[12px] text-[#71717A]">
              {otpStatus?.gateway_url_host || 'api.sms-gate.app'} · SIM {otpStatus?.sim_number || '1'} ·{' '}
              {otpStatus?.total_verified ?? 0} verified total
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Smartphone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#71717A]" />
              <input
                type="tel"
                value={testOtpPhone}
                onChange={(e) => setTestOtpPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-48 rounded-xl border border-[#E6DFD1] bg-white py-2 pr-3 pl-9 text-[13px] font-medium text-[#18181B] tabular-nums focus:border-[#1B4332] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setTestOtpOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-[13px] font-semibold !text-white transition hover:bg-[#143326]"
            >
              <ShieldCheck className="size-4 text-white" />
              <span>Send Test OTP</span>
            </button>
          </div>
        </div>

        {/* Recent OTP Verifications Audit Table */}
        <div className="mt-5">
          <p className="mb-2.5 text-[12px] font-bold uppercase tracking-wider text-[#71717A]">
            Recent OTP Verifications
          </p>
          {otpAudit.length === 0 ? (
            <p className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-[13px] text-[#71717A]">
              No OTP verifications recorded yet. Click &ldquo;Send Test OTP&rdquo; above or verify a gold handover.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E4E4E7]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
                  <tr>
                    <th className="px-4 py-2.5">Mobile</th>
                    <th className="px-4 py-2.5">Purpose</th>
                    <th className="px-4 py-2.5">Karigar</th>
                    <th className="px-4 py-2.5">Delivery</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {otpAudit.map((r) => (
                    <tr key={r.otp_id} className="bg-white">
                      <td className="px-4 py-2.5 font-medium text-[#18181B] tabular-nums">{r.masked_phone}</td>
                      <td className="px-4 py-2.5 text-[#71717A]">{r.purpose}</td>
                      <td className="px-4 py-2.5 text-[#18181B]">
                        {r.karigar_name || '—'}
                        {r.gold_grams ? ` (${r.gold_grams.toFixed(2)}g)` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-[12px] text-[#71717A]">{r.delivery_mode}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            r.status === 'verified'
                              ? 'bg-success-tint text-success'
                              : r.status === 'failed' || r.status === 'expired'
                                ? 'bg-danger-tint text-danger'
                                : 'bg-[#FEF7E6] text-[#7A4A06]'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[12px] text-[#71717A] tabular-nums">
                        {new Date(r.verified_at || r.created_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      )}

      <OtpVerificationModal
        open={testOtpOpen}
        onClose={() => {
          setTestOtpOpen(false)
          void refreshOtpData()
        }}
        purpose="test"
        karigarName={shop.owner?.name || 'Shop Owner'}
        language="English"
        initialPhone={testOtpPhone}
        onVerified={() => {
          void refreshOtpData()
        }}
      />
    </div>
  )
}
