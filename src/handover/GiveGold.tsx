import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, Check, Fingerprint, Plus, RotateCcw, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { AuthTextField, FieldShell } from '../auth/fields'
import { KarigarAvatar } from '../components/KarigarCard'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { SuccessBadge } from '../components/SuccessBadge'
import { channelLabels } from '../data/mock/demoData'
import type { IssueResult, Karigar, Order, Purity } from '../data/models'
import { balanceOf, firstName, ordersAwaitingGold, REMINDER_LEAD_DAYS } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { endSentence, entryNoLabel, grams, longDate, percent, shortDate, time24 } from '../lib/format'
import { timing } from '../theme/tokens'
import { Actions, HandoverShell, Panel, Row } from './Shell'

const STEPS = ['Verify & select', 'Order & terms', 'Assign & confirm', 'Done'] as const
const PURITIES: Purity[] = ['24K', '22K', '18K', '14K', '999', '925']
const METALS = ['Gold', 'Silver', 'Diamond', 'Platinum'] as const

type MetalType = (typeof METALS)[number]
type VerifyMethod = 'thumb' | 'camera'

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function receiptLine(k: Karigar | undefined): string {
  if (!k || k.channel === 'none') return 'Slip only (no phone)'
  const lang = k.language ? ` (${k.language})` : ''
  return { whatsapp: `Sent on WhatsApp${lang}`, sms: `Sent by SMS${lang}`, voice: `Voice call${lang}` }[k.channel]
}

type Terms = { purity: Purity | null; wastage: string; due: string; weightGrams: string }
type Plan = { orderNo: string; terms: Omit<Terms, 'purity'> & { purity: Purity } }

const termsFor = (o: Order | undefined): Terms => ({
  purity: o?.purity ?? null,
  wastage: o?.wastagePct != null ? String(o.wastagePct) : '',
  due: o?.due ? iso(o.due) : '',
  weightGrams: '',
})

/** Give handover: verify (thumb/camera) + karigar + metal → order & terms → manual weight confirm → done. */
export function GiveGold() {
  const navigate = useNavigate()
  const orders = useAppStore((s) => s.orders)
  const karigars = useAppStore((s) => s.karigars)
  const startIssue = useAppStore((s) => s.startIssue)
  const updateIssue = useAppStore((s) => s.updateIssue)

  const [step, setStep] = useState(0)
  const [karigarId, setKarigarId] = useState<string | null>(null)
  const [metal, setMetal] = useState<MetalType | null>(null)
  const [verifyMethod, setVerifyMethod] = useState<VerifyMethod>('thumb')
  const [verified, setVerified] = useState(false)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [result, setResult] = useState<IssueResult | null>(null)

  const karigar = karigars.find((k) => k.id === karigarId)
  const order = orders.find((o) => o.no === plan?.orderNo)

  const back = () => {
    if (step === 0 || step === 3) navigate(paths.handover)
    else setStep((s) => s - 1)
  }

  return (
    <HandoverShell
      crumbs={[{ label: 'Gold handover', to: paths.handover }, { label: 'Give metal' }]}
      title={metal ? `Give ${metal.toLowerCase()}` : 'Give metal'}
      lead="Verify with thumb or camera, choose or add the karigar and metal, then assign the exact weight manually."
      onBack={back}
      backLabel={step === 0 || step === 3 ? 'Gold handover' : 'Back'}
      steps={STEPS}
      current={step}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: timing.easeStandard }}
        >
          {step === 0 && (
            <VerifyAndSelectStep
              karigarId={karigarId}
              metal={metal}
              verifyMethod={verifyMethod}
              verified={verified}
              onSelectKarigar={(id) => {
                if (id !== karigarId) setPlan(null)
                setKarigarId(id)
              }}
              onSelectMetal={(m) => {
                if (m !== metal) setPlan(null)
                setMetal(m)
              }}
              onChangeMethod={(m) => {
                setVerifyMethod(m)
                setVerified(false)
              }}
              onVerifiedChange={setVerified}
              onNext={() => setStep(1)}
            />
          )}
          {step === 1 && karigar && metal && (
            <OrderTermsStep
              karigar={karigar}
              metal={metal}
              initial={plan}
              onNext={(p) => {
                setPlan(p)
                startIssue(karigar.id, p.orderNo)
                updateIssue({ purity: p.terms.purity, wastagePct: Number(p.terms.wastage), due: fromIso(p.terms.due) })
                setStep(2)
              }}
            />
          )}
          {step === 2 && karigar && order && plan && metal && (
            <WeighStep
              karigar={karigar}
              metal={metal}
              verifyMethod={verifyMethod}
              orderLabel={order.item ? `${order.no} · ${order.item}` : order.no}
              purity={plan.terms.purity}
              wastagePct={Number(plan.terms.wastage)}
              initialWeight={plan.terms.weightGrams}
              onDone={(r) => {
                setResult(r)
                setStep(3)
              }}
            />
          )}
          {step === 3 && result && (
            <SuccessStep
              result={result}
              metal={metal ?? 'Gold'}
              verifyMethod={verifyMethod}
              karigar={karigars.find((k) => k.id === result.karigarId)}
              onMore={() => {
                setResult(null)
                setPlan(null)
                setKarigarId(null)
                setMetal(null)
                setVerified(false)
                setStep(0)
              }}
              onHandover={() => navigate(paths.handover)}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </HandoverShell>
  )
}

function VerifyAndSelectStep({
  karigarId,
  metal,
  verifyMethod,
  verified,
  onSelectKarigar,
  onSelectMetal,
  onChangeMethod,
  onVerifiedChange,
  onNext,
}: {
  karigarId: string | null
  metal: MetalType | null
  verifyMethod: VerifyMethod
  verified: boolean
  onSelectKarigar: (id: string) => void
  onSelectMetal: (m: MetalType) => void
  onChangeMethod: (m: VerifyMethod) => void
  onVerifiedChange: (v: boolean) => void
  onNext: () => void
}) {
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const addKarigar = useAppStore((s) => s.addKarigar)

  const [thumbScanning, setThumbScanning] = useState(false)
  const [addingKarigar, setAddingKarigar] = useState(false)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newLang, setNewLang] = useState('')
  const [newAadhaar, setNewAadhaar] = useState('')
  const [aadhaarError, setAadhaarError] = useState<string | null>(null)
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }

  useEffect(() => {
    if (verifyMethod !== 'camera' || verified) {
      return
    }
    let cancelled = false
    if (!navigator.mediaDevices?.getUserMedia) {
      return
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        setCameraError(null)
        setCameraActive(true)
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraActive(false)
          setCameraError('Camera permission denied or unavailable — use Simulate Capture below.')
        }
      })
    return () => {
      cancelled = true
      stopTracks()
    }
  }, [verifyMethod, verified])

  const handleThumbScan = () => {
    setThumbScanning(true)
    window.setTimeout(() => {
      setThumbScanning(false)
      onVerifiedChange(true)
    }, 650)
  }

  const handleCapturePhoto = () => {
    const video = videoRef.current
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(video, 0, 0)
        setCapturedPhoto(canvas.toDataURL('image/jpeg', 0.85))
      }
    } else {
      setCapturedPhoto('simulated')
    }
    stopTracks()
    setCameraActive(false)
    onVerifiedChange(true)
  }

  const selectedKarigar = karigars.find((k) => k.id === karigarId) ?? null
  const ready = !!selectedKarigar && !!metal && verified

  const note = !selectedKarigar
    ? 'Select or add a karigar'
    : !metal
      ? 'Select metal (Gold, Silver, Diamond, Platinum)'
      : !verified
        ? `Complete ${verifyMethod === 'thumb' ? 'Thumb' : 'Camera'} verification`
        : `${selectedKarigar.name} · ${metal} · ${verifyMethod === 'thumb' ? 'Thumb' : 'Camera'} verified`

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
        {/* Left: 2 Verification Options — Thumb or Camera */}
        <section
          aria-live="polite"
          className="flex min-h-[400px] flex-col justify-between gap-6 rounded-[24px] bg-device p-7 text-on-dark"
        >
          <div className="flex items-center justify-center gap-2 rounded-full bg-white/10 p-1.5 self-center">
            <button
              type="button"
              onClick={() => {
                setCapturedPhoto(null)
                stopTracks()
                setCameraActive(false)
                setCameraError(null)
                onChangeMethod('thumb')
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-semibold transition-colors',
                verifyMethod === 'thumb' ? 'bg-primary text-on-dark shadow-sm' : 'text-on-dark-soft hover:text-on-dark',
              )}
            >
              <Fingerprint className="size-4" aria-hidden="true" />
              Thumb
            </button>
            <button
              type="button"
              onClick={() => {
                setCapturedPhoto(null)
                setCameraError(null)
                onChangeMethod('camera')
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-semibold transition-colors',
                verifyMethod === 'camera' ? 'bg-primary text-on-dark shadow-sm' : 'text-on-dark-soft hover:text-on-dark',
              )}
            >
              <Camera className="size-4" aria-hidden="true" />
              Camera
            </button>
          </div>

          {verifyMethod === 'thumb' ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
              <div
                className={cn(
                  'flex size-24 items-center justify-center rounded-[24px] transition-colors duration-300',
                  verified
                    ? 'bg-success text-on-dark'
                    : thumbScanning
                      ? 'bg-gold/25 text-gold-bright'
                      : 'bg-white/10 text-on-dark-soft',
                )}
              >
                {verified ? <Check className="size-10" aria-hidden="true" /> : <Fingerprint className="size-11" aria-hidden="true" />}
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="font-heading text-[22px] font-bold">
                  {verified ? 'Thumb verified' : thumbScanning ? 'Reading thumbprint…' : 'Verify with thumb'}
                </p>
                <p className="text-[14px] text-on-dark-soft">
                  {verified
                    ? 'Ready for next step once karigar and metal are selected'
                    : 'Tap below when the karigar places his thumb on the scanner'}
                </p>
              </div>
              {verified ? (
                <button
                  type="button"
                  onClick={() => onVerifiedChange(false)}
                  className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-gold-bright hover:underline"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" /> Scan again
                </button>
              ) : (
                <button
                  type="button"
                  disabled={thumbScanning}
                  onClick={handleThumbScan}
                  className="rounded-button bg-primary px-6 py-3 text-[15px] font-semibold text-on-dark transition-colors hover:bg-primary-dark disabled:opacity-60"
                >
                  {thumbScanning ? 'Scanning…' : 'Verify Thumb'}
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
              {verified ? (
                <>
                  {capturedPhoto && capturedPhoto !== 'simulated' ? (
                    <img
                      src={capturedPhoto}
                      alt="Captured verification"
                      className="h-44 w-64 rounded-[16px] border border-white/20 object-cover"
                    />
                  ) : (
                    <div className="flex size-24 items-center justify-center rounded-[24px] bg-success text-on-dark">
                      <Check className="size-10" aria-hidden="true" />
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <p className="font-heading text-[22px] font-bold">Camera verified</p>
                    <p className="text-[14px] text-on-dark-soft">Photo captured for this handover</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedPhoto(null)
                      onVerifiedChange(false)
                    }}
                    className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-gold-bright hover:underline"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" /> Retake photo
                  </button>
                </>
              ) : (
                <>
                  {cameraActive ? (
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="h-44 w-full max-w-[300px] rounded-[16px] border border-white/15 bg-black/40 object-cover"
                    />
                  ) : (
                    <div className="flex size-24 items-center justify-center rounded-[24px] bg-white/10 text-on-dark-soft">
                      <Camera className="size-10" aria-hidden="true" />
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <p className="font-heading text-[22px] font-bold">Verify with camera</p>
                    <p className="text-[13px] text-on-dark-soft">
                      {cameraError ?? 'Capture a live photo of the karigar / metal handover'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    className="inline-flex items-center gap-2 rounded-button bg-primary px-6 py-3 text-[15px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
                  >
                    <Camera className="size-4" aria-hidden="true" />
                    {cameraActive ? 'Capture Photo' : 'Simulate Camera Capture'}
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {/* Right: Manual Karigar Selection / Add Karigar + Metal Type */}
        <Panel className="flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            {/* Karigar selector + inline Add */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold tracking-[0.06em] text-muted uppercase">1. Karigar</span>
                <button
                  type="button"
                  onClick={() => setAddingKarigar((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
                >
                  <UserPlus className="size-3.5" aria-hidden="true" />
                  {addingKarigar ? 'Cancel' : '+ Add new karigar'}
                </button>
              </div>

              {addingKarigar ? (
                <form
                  className="flex flex-col gap-3 rounded-[16px] border border-dashed border-input-border bg-canvas p-4"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const trimmed = newName.trim()
                    if (!trimmed) return
                    const digits = newAadhaar.replace(/\D+/g, '')
                    if (!/^[2-9]\d{11}$/.test(digits)) {
                      setAadhaarError('Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1)')
                      return
                    }
                    const created = addKarigar({
                      name: trimmed,
                      phone: newPhone.trim() || null,
                      language: newLang.trim() || null,
                      channel: newPhone.trim() ? 'whatsapp' : 'none',
                      thumbEnrolled: false,
                      aadhaarLast4: digits.slice(-4),
                      aadhaarVerified: true,
                      aadhaarVerifiedAt: new Date().toISOString(),
                    })
                    onSelectKarigar(created.id)
                    setNewName('')
                    setNewPhone('')
                    setNewLang('')
                    setNewAadhaar('')
                    setAadhaarError(null)
                    setAddingKarigar(false)
                  }}
                >
                  <AuthTextField
                    label="Karigar name"
                    placeholder="e.g. Mahesh Verma"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    autoFocus
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AuthTextField
                      label="Phone (optional)"
                      placeholder="10-digit mobile"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                    />
                    <AuthTextField
                      label="Language (optional)"
                      placeholder="e.g. Hindi, Telugu"
                      value={newLang}
                      onChange={(e) => setNewLang(e.target.value)}
                    />
                  </div>
                  <AuthTextField
                    label="Aadhaar number (12 digits)"
                    placeholder="XXXX XXXX XXXX"
                    inputMode="numeric"
                    value={newAadhaar}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D+/g, '').slice(0, 12)
                      setNewAadhaar(d.replace(/(\d{4})(?=\d)/g, '$1 '))
                      setAadhaarError(null)
                    }}
                    error={
                      newAadhaar.length > 0 && !/^[2-9]\d{11}$/.test(newAadhaar.replace(/\D+/g, ''))
                        ? 'Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1)'
                        : aadhaarError
                    }
                  />
                  <PrimaryButton
                    type="submit"
                    size="sm"
                    label="Add & Select Karigar"
                    disabled={newName.trim().length < 2 || !/^[2-9]\d{11}$/.test(newAadhaar.replace(/\D+/g, ''))}
                  />
                </form>
              ) : (
                <div className="grid max-h-[168px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {karigars.map((k) => {
                    const active = k.id === karigarId
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => onSelectKarigar(k.id)}
                        className={cn(
                          'flex items-center gap-2.5 rounded-[14px] border p-2.5 text-left transition-colors',
                          active ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:bg-canvas',
                        )}
                      >
                        <KarigarAvatar name={k.name} selected={active} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold text-ink">{k.name}</p>
                          <p className="truncate text-[12px] text-muted">{grams(balanceOf(ledger, k.id))} out</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {selectedKarigar && !addingKarigar && (
                <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-canvas p-3 text-[12px]">
                  <div>
                    <p className="text-muted">Balance</p>
                    <p className="font-semibold tabular-nums">{grams(balanceOf(ledger, selectedKarigar.id))}</p>
                  </div>
                  <div>
                    <p className="text-muted">Channel</p>
                    <p className="font-semibold">{channelLabels[selectedKarigar.channel]}</p>
                  </div>
                  <div>
                    <p className="text-muted">Open jobs</p>
                    <p className="font-semibold tabular-nums">
                      {orders.filter((o) => o.karigarId === selectedKarigar.id && o.status !== 'returned').length}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Metal selector: Gold, Silver, Diamond, Platinum */}
            <div className="flex flex-col gap-2.5 border-t border-line pt-4">
              <span className="text-[13px] font-bold tracking-[0.06em] text-muted uppercase">2. Metal type</span>
              <div role="radiogroup" aria-label="Metal type" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {METALS.map((m) => {
                  const active = metal === m
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSelectMetal(m)}
                      className={cn(
                        'rounded-button border py-3 text-[14px] font-bold transition-colors',
                        active ? 'border-primary bg-primary text-on-dark' : 'border-input-border bg-surface hover:bg-canvas',
                      )}
                    >
                      {m}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <Actions note={note}>
        <PrimaryButton size="lg" label="Next: order & terms" disabled={!ready} onClick={onNext} />
      </Actions>
    </div>
  )
}

function OrderTermsStep({
  karigar,
  metal,
  initial,
  onNext,
}: {
  karigar: Karigar
  metal: MetalType
  initial: Plan | null
  onNext: (p: Plan) => void
}) {
  const orders = useAppStore((s) => s.orders)
  const createOrder = useAppStore((s) => s.createOrder)
  const awaiting = useMemo(() => ordersAwaitingGold(orders, karigar.id), [orders, karigar.id])
  const [orderNo, setOrderNo] = useState<string | null>(initial?.orderNo ?? awaiting[0]?.no ?? null)
  const [terms, setTerms] = useState<Terms>(initial?.terms ?? termsFor(awaiting[0]))
  const [adding, setAdding] = useState(awaiting.length === 0)
  const [item, setItem] = useState('')
  const [wedding, setWedding] = useState('')
  const order = orders.find((o) => o.no === orderNo)

  const pick = (o: Order) => {
    setOrderNo(o.no)
    setTerms((prev) => ({
      ...termsFor(o),
      weightGrams: prev.weightGrams,
    }))
  }

  const wastage = Number(terms.wastage)
  const wastageError =
    !terms.wastage || Number.isNaN(wastage) || wastage < 0 || wastage > 10 ? 'Enter a wastage between 0 and 10 %' : null
  const parsedWeight = Number(terms.weightGrams)
  const weightError =
    !terms.weightGrams || Number.isNaN(parsedWeight) || parsedWeight <= 0 ? 'Enter the exact manual weight in grams' : null
  const due = terms.due ? fromIso(terms.due) : null
  const buffer = due && order?.wedding ? differenceInCalendarDays(order.wedding, due) : null
  const remindFrom = due ? addDays(due, -REMINDER_LEAD_DAYS) : null

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.25fr]">
      <Panel className="flex flex-col gap-4">
        <h2 className="font-heading text-[20px] font-bold">Order</h2>
        {awaiting.length === 0 && (
          <p className="text-[15px] text-muted">{endSentence(`No order is waiting for ${metal.toLowerCase()} for ${karigar.name}`)}</p>
        )}
        <div role="radiogroup" aria-label="Order" className="flex flex-col gap-3">
          {awaiting.map((o) => {
            const on = o.no === orderNo
            return (
              <button
                key={o.no}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(o)}
                className={cn(
                  'flex flex-col gap-1 rounded-[16px] border p-4 text-left transition-colors',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:bg-canvas',
                )}
              >
                <span className="font-semibold">
                  {o.no}
                  {o.item ? ` · ${o.item}` : ''}
                </span>
                <span className="text-[13px] text-muted">
                  {o.wedding ? `Customer wedding: ${shortDate(o.wedding)}` : `Due ${shortDate(o.due)}`}
                </span>
              </button>
            )
          })}
        </div>

        {adding ? (
          <form
            className="flex flex-col gap-4 rounded-[16px] border border-dashed border-input-border p-4"
            onSubmit={(e) => {
              e.preventDefault()
              const o = createOrder({
                karigarId: karigar.id,
                item,
                wedding: wedding ? fromIso(wedding) : null,
                due: addDays(today(), 14),
              })
              pick(o)
              setAdding(false)
              setItem('')
              setWedding('')
            }}
          >
            <p className="text-[15px] font-semibold">{endSentence(`New order for ${karigar.name}`)}</p>
            <AuthTextField label="Item" placeholder="e.g. Necklace" value={item} onChange={(e) => setItem(e.target.value)} autoFocus />
            <AuthTextField
              label="Customer wedding date (optional)"
              type="date"
              min={iso(today())}
              value={wedding}
              onChange={(e) => setWedding(e.target.value)}
            />
            <div className="flex gap-3">
              {awaiting.length > 0 && <SecondaryButton label="Cancel" onClick={() => setAdding(false)} />}
              <PrimaryButton type="submit" label="Create order" disabled={item.trim().length < 2} />
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center justify-center gap-2 rounded-[16px] border border-dashed border-input-border p-4 text-[15px] font-semibold text-primary hover:bg-primary-tint"
          >
            <Plus className="size-[18px]" aria-hidden="true" /> New order
          </button>
        )}
      </Panel>

      <Panel className={cn('flex flex-col gap-6', !order && 'pointer-events-none opacity-50')}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-[20px] font-bold">Terms{order ? ` · ${order.no}` : ''}</h2>
          <span className="rounded-full bg-primary-tint px-3 py-1 text-[12px] font-bold text-primary">{metal}</span>
        </div>

        <AuthTextField
          label={`Manual ${metal.toLowerCase()} weight (grams)`}
          placeholder="e.g. 24.500"
          inputMode="decimal"
          value={terms.weightGrams}
          onChange={(e) => setTerms({ ...terms, weightGrams: e.target.value.replace(/[^\d.]/g, '') })}
          error={weightError}
        />

        <FieldShell label="Purity">
          <div role="radiogroup" aria-label="Purity" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PURITIES.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={p === terms.purity}
                onClick={() => setTerms({ ...terms, purity: p })}
                className={cn(
                  'rounded-button border py-3.5 text-[16px] font-bold transition-colors',
                  p === terms.purity ? 'border-primary bg-primary text-on-dark' : 'border-input-border hover:bg-canvas',
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </FieldShell>

        <div className="grid gap-6 sm:grid-cols-2">
          <AuthTextField
            label="Agreed wastage (%)"
            inputMode="decimal"
            value={terms.wastage}
            onChange={(e) => setTerms({ ...terms, wastage: e.target.value.replace(/[^\d.]/g, '') })}
            error={wastageError}
          />
          <AuthTextField
            label="Due date"
            type="date"
            min={iso(today())}
            value={terms.due}
            onChange={(e) => setTerms({ ...terms, due: e.target.value })}
            error={terms.due ? null : 'Choose a due date'}
          />
        </div>

        <div
          className={cn(
            'flex flex-col gap-1.5 rounded-[16px] border p-4 text-[15px]',
            buffer !== null && buffer <= 0 ? 'border-danger-border bg-danger-tint' : 'border-primary-border bg-primary-tint',
          )}
        >
          {!wastageError && <p className="tabular-nums">Allowed loss: up to {percent(wastage)} of the {metal.toLowerCase()} given.</p>}
          {buffer !== null && order?.wedding && (
            <p className={cn(buffer <= 0 && 'font-semibold text-danger')}>
              {buffer > 0
                ? `Due ${buffer} ${buffer === 1 ? 'day' : 'days'} before the wedding (${shortDate(order.wedding)}).`
                : `No buffer: the wedding is on ${shortDate(order.wedding)}.`}
            </p>
          )}
          {due && remindFrom && (
            <p className="text-muted">
              Due {longDate(due)}. The agent will remind him from {shortDate(remindFrom)}.
            </p>
          )}
        </div>
      </Panel>

      <div className="lg:col-span-2">
        <Actions note={order ? `${karigar.name} · ${metal} · ${order.no}` : 'Pick or create an order'}>
          <PrimaryButton
            size="lg"
            label="Next: assign & confirm"
            disabled={!order || !terms.purity || !!wastageError || !!weightError || !terms.due}
            onClick={() => order && terms.purity && onNext({ orderNo: order.no, terms: { ...terms, purity: terms.purity } })}
          />
        </Actions>
      </div>
    </div>
  )
}

function WeighStep({
  karigar,
  metal,
  verifyMethod,
  orderLabel,
  purity,
  wastagePct,
  initialWeight,
  onDone,
}: {
  karigar: Karigar
  metal: MetalType
  verifyMethod: VerifyMethod
  orderLabel: string
  purity: Purity
  wastagePct: number
  initialWeight: string
  onDone: (r: IssueResult) => void
}) {
  const commitIssue = useAppStore((s) => s.commitIssue)
  const [before] = useState(() => balanceOf(useAppStore.getState().ledger, karigar.id))
  const [weightInput, setWeightInput] = useState(initialWeight)

  const parsedGrams = Number(weightInput)
  const validGrams = !Number.isNaN(parsedGrams) && parsedGrams > 0 ? parsedGrams : 0
  const first = firstName(karigar)

  const handleConfirm = () => {
    if (validGrams <= 0) return
    const res = commitIssue(validGrams, true)
    if (res) onDone(res)
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold">Assigned {metal.toLowerCase()} weight</h2>
          <span className="text-[14px] text-muted">{orderLabel}</span>
        </div>

        <AuthTextField
          label="Manual weight (grams)"
          placeholder="Enter weight in grams"
          inputMode="decimal"
          value={weightInput}
          onChange={(e) => setWeightInput(e.target.value.replace(/[^\d.]/g, ''))}
          error={validGrams <= 0 ? 'Enter a valid weight > 0 g' : null}
        />

        <div className="rounded-[18px] bg-device px-6 py-5 text-center text-on-dark">
          <p className="text-[12px] font-semibold tracking-[0.08em] text-on-dark-soft uppercase">Exact weight to issue</p>
          <p className="mt-1 font-heading text-[40px] leading-none font-bold tabular-nums">{grams(validGrams)}</p>
        </div>

        <div className="divide-y divide-line">
          <Row label="Metal" value={metal} />
          <Row label="Purity" value={purity} />
          <Row label={`Allowed wastage (${percent(wastagePct)})`} value={`up to ${grams((validGrams * wastagePct) / 100)}`} />
          <Row label={`${first}'s balance now`} value={grams(before)} />
          <Row label="New balance" value={grams(before + validGrams)} />
        </div>
      </Panel>

      <Panel className="flex flex-col justify-between gap-5">
        <div className="flex flex-col gap-4">
          <h2 className="font-heading text-[20px] font-bold">Confirm & sign</h2>
          <div className="flex items-center gap-4 rounded-[18px] border border-primary-border bg-primary-tint p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-on-dark">
              {verifyMethod === 'thumb' ? <Fingerprint className="size-6" aria-hidden="true" /> : <Camera className="size-6" aria-hidden="true" />}
            </span>
            <div>
              <p className="font-semibold text-ink">
                {verifyMethod === 'thumb' ? `${first}'s thumb verified` : `Camera snapshot verified for ${first}`}
              </p>
              <p className="text-[13px] text-muted">
                This will record {grams(validGrams)} of {metal} ({purity}) into the shared ledger.
              </p>
            </div>
          </div>
          <p className="text-[14px] leading-[1.55] text-muted">
            The exact manual weight entered ({grams(validGrams)}) will be recorded without any default override. Once confirmed, the entry cannot be edited.
          </p>
        </div>

        <PrimaryButton
          size="lg"
          label={validGrams > 0 ? `Confirm & issue ${grams(validGrams)}` : 'Enter weight to confirm'}
          disabled={validGrams <= 0}
          onClick={handleConfirm}
        />
      </Panel>
    </div>
  )
}

function SuccessStep({
  result,
  metal,
  verifyMethod,
  karigar,
  onMore,
  onHandover,
}: {
  result: IssueResult
  metal: MetalType
  verifyMethod: VerifyMethod
  karigar: Karigar | undefined
  onMore: () => void
  onHandover: () => void
}) {
  const navigate = useNavigate()
  return (
    <Panel className="mx-auto flex max-w-[640px] flex-col items-center gap-6 text-center">
      <SuccessBadge />
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-[clamp(30px,3vw,40px)] font-bold tracking-[-0.02em] tabular-nums">{grams(result.grams)} given</h2>
        <p className="text-[16px] text-muted">
          to {karigar?.name} · {metal} · {result.orderNo} · {result.purity}
        </p>
      </div>
      <div className="w-full divide-y divide-line rounded-[16px] border border-line px-5 text-left">
        <Row label="New balance" value={grams(result.balanceAfter)} />
        <Row label="Signed by" value={`${verifyMethod === 'thumb' ? 'Thumbprint' : 'Camera'} · ${time24(result.at)}`} />
        {karigar?.aadhaarVerified && karigar.aadhaarLast4 && (
          <Row label="Aadhaar KYC" value={`Verified · XXXX XXXX ${karigar.aadhaarLast4}`} tone="success" />
        )}
        <Row label="Slip" value="Printed" tone="success" />
        <Row label="Receipt" value={receiptLine(karigar)} tone="success" />
      </div>
      <p className="text-[13px] text-muted">Entry {entryNoLabel(result.entryNo)} added to the shared ledger · cannot be edited</p>
      <div className="grid w-full gap-3 sm:grid-cols-3">
        <PrimaryButton label="Give more" onClick={onMore} />
        <SecondaryButton label="Gold handover" onClick={onHandover} />
        <SecondaryButton label="Home" onClick={() => navigate(paths.home)} />
      </div>
    </Panel>
  )
}
