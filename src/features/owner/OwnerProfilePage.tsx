import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PhoneCall, ShieldCheck, Store, Users } from 'lucide-react'

import { karigarPaths, paths } from '../../app/paths'
import { useBack } from '../../app/useBack'
import { Card } from '../../components/Card'
import {
  KarigarCallHistoryList,
  KarigarVoiceCallPanel,
  triggerKarigarAiCall,
} from '../../components/KarigarVoiceCallPanel'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { useCallHistoryStore } from '../../data/callHistory'
import { balanceOf } from '../../data/selectors'
import { useAppStore } from '../../data/store'
import { grams, initials } from '../../lib/format'

/** Super Admin (Shop Owner) Profile, Quick AI Call Console, and Global Call Logs. */
export function OwnerProfilePage() {
  const navigate = useNavigate()
  const back = useBack(paths.home)
  const shop = useAppStore((s) => s.shop)
  const karigars = useAppStore((s) => s.karigars)
  const ledger = useAppStore((s) => s.ledger)
  const orders = useAppStore((s) => s.orders)
  const calls = useCallHistoryStore((s) => s.calls)
  const addCall = useCallHistoryStore((s) => s.addCall)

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
    <Screen>
      <ScreenBar onBack={back}>Shop Owner · Super Admin</ScreenBar>
      <ScreenBody className="gap-3.5">
        {/* Step 1: Super Admin Profile Card */}
        <section className="rounded-panel bg-primary p-4 text-on-dark">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-dark font-heading text-[16px] font-bold text-gold-bright">
                {initials(ownerName)}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-[18px] font-bold">{ownerName}</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-gold-bright px-2 py-0.5 text-[11px] font-bold text-ink">
                    <ShieldCheck className="size-3" /> Super Admin
                  </span>
                </div>
                <p className="text-[13px] text-on-primary-soft tabular-nums">{ownerPhone}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-on-primary-soft">
                  <Store className="size-3.5" /> {shopTitle} · {shopLocation}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-card bg-primary-dark/70 px-3 py-2">
              <p className="text-[11px] text-on-primary-soft">Gold out</p>
              <p className="text-[15px] font-bold tabular-nums">{grams(goldOut)}</p>
            </div>
            <div className="rounded-card bg-primary-dark/70 px-3 py-2">
              <p className="text-[11px] text-on-primary-soft">Karigars</p>
              <p className="text-[15px] font-bold tabular-nums">{karigars.length}</p>
            </div>
            <div className="rounded-card bg-primary-dark/70 px-3 py-2">
              <p className="text-[11px] text-on-primary-soft">AI Calls</p>
              <p className="text-[15px] font-bold tabular-nums">{calls.length}</p>
            </div>
          </div>
        </section>

        {/* Step 2: Voice AI Quick Call Workflow */}
        <Card padding="md" gap={10}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                Step 1 · Voice AI Call Console
              </p>
              <p className="text-[14px] font-semibold">Call any Karigar with live khata context</p>
            </div>
            <Users className="size-4 text-muted" />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="Select karigar"
              value={selectedKarigar?.id ?? ''}
              onChange={(e) => setSelectedKarigarId(e.target.value)}
              className="rounded-card border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink sm:col-span-2"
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
              className="rounded-card border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink"
            >
              <option value="1002">SIP 1002 (Softphone)</option>
              <option value="1001">SIP 1001 (Local)</option>
            </select>
          </div>

          {selectedKarigar && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-canvas px-3 py-2">
              <p className="text-[12px] text-muted">{activeContext}</p>
              <button
                type="button"
                disabled={calling}
                onClick={() => void handleLaunchCall()}
                className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3 py-1.5 text-[12px] font-semibold text-on-dark transition hover:bg-primary-dark disabled:opacity-50"
              >
                <PhoneCall className="size-3.5" />
                {calling ? 'Calling...' : `Call ${selectedKarigar.name}`}
              </button>
            </div>
          )}
        </Card>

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

        {/* Step 3: Global Call History */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
              Step 2 · Call History &amp; Transcripts
            </p>
            <p className="text-[14px] font-semibold">When called &amp; what was spoken</p>
          </div>
          <span className="text-[12px] text-muted tabular-nums">{calls.length} total</span>
        </div>

        <KarigarCallHistoryList
          calls={calls}
          showKarigarName
          emptyLabel="No AI voice calls yet. Select a Karigar above and click Call."
          onSelectKarigar={(id) => navigate(karigarPaths.account(id))}
        />

        <Spacer />
      </ScreenBody>
    </Screen>
  )
}
