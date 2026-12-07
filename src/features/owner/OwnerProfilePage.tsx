import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PhoneCall, ShieldCheck, Store, Users } from 'lucide-react'

import { karigarPaths } from '../../app/paths'
import {
  KarigarCallHistoryList,
  KarigarVoiceCallPanel,
  triggerKarigarAiCall,
} from '../../components/KarigarVoiceCallPanel'
import { useCallHistoryStore } from '../../data/callHistory'
import { balanceOf } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, initials } from '../../lib/format'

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
      <section className="rounded-2xl border border-[#E4E4E7] bg-[#18181B] p-6 text-white">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#18181B] font-heading text-[18px] font-bold text-white">
              {initials(ownerName)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[22px] font-bold text-white">{ownerName}</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#18181B] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  <ShieldCheck className="size-3.5" /> Super Admin
                </span>
              </div>
              <p className="text-[13px] text-[#A1A1AA] tabular-nums">{ownerPhone}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#A1A1AA]">
                <Store className="size-3.5" /> {shopTitle} · {shopLocation}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:min-w-[360px]">
            <div className="rounded-xl border border-white/10 bg-[#27272A] px-4 py-3">
              <p className="text-[11px] text-[#A1A1AA]">Total Gold Out</p>
              <p className="mt-0.5 font-heading text-[17px] font-bold tabular-nums text-[#FBBF24]">
                {grams(goldOut)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#27272A] px-4 py-3">
              <p className="text-[11px] text-[#A1A1AA]">Karigars</p>
              <p className="mt-0.5 font-heading text-[17px] font-bold tabular-nums text-white">
                {karigars.length}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#27272A] px-4 py-3">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] px-4 py-2 text-[13px] font-semibold !text-white transition hover:bg-[#27272A] disabled:opacity-50"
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

      {/* Step 2: Global Chronological Call History */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332]">
              Step 2 · Chronological Call History
            </p>
            <h3 className="font-heading text-[16px] font-bold">
              When called &amp; what was spoken across all karigars
            </h3>
          </div>
          <span className="text-[12px] font-semibold text-muted tabular-nums">
            {calls.length} total
          </span>
        </div>

        <KarigarCallHistoryList
          calls={calls}
          showKarigarName
          emptyLabel="No AI voice calls yet. Select a Karigar above and click Call."
          onSelectKarigar={(id) => navigate(karigarPaths.account(id))}
        />
      </section>
    </div>
  )
}
