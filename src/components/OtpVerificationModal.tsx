import { CheckCircle2, Loader2, LockKeyhole, RefreshCw, ShieldCheck, Smartphone, X } from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'

import {
  sendSmsOtp,
  verifySmsOtp,
  type OtpPurpose,
  type OtpSendResponse,
  type OtpVerifyResponse,
} from '../services/otpApi'

export interface OtpVerificationModalProps {
  open: boolean
  onClose: () => void
  purpose: OtpPurpose
  karigarName?: string
  goldGrams?: number
  language?: string
  initialPhone?: string | null
  referenceId?: string
  onVerified: (result: OtpVerifyResponse & { phone: string }) => void
}

const PURPOSE_LABELS: Record<OtpPurpose, string> = {
  gold_handover: 'Gold Handover Verification',
  settlement: 'Month-End Settlement Approval',
  login: 'Owner Login Verification',
  test: 'Live SMS Gateway Test',
  work_record_consent: 'Work Record Sharing Consent',
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, seconds)
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0')
  const ss = String(clamped % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function OtpVerificationModal({
  open,
  onClose,
  purpose,
  karigarName,
  goldGrams,
  language = 'English',
  initialPhone,
  referenceId,
  onVerified,
}: OtpVerificationModalProps) {
  const [phone, setPhone] = useState(initialPhone || '')
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', ''])
  const [sentInfo, setSentInfo] = useState<OtpSendResponse | null>(null)
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [expirySec, setExpirySec] = useState(0)
  const [cooldownSec, setCooldownSec] = useState(0)

  const inputRefs = useRef<Array<HTMLInputElement | null>>([])

  useEffect(() => {
    if (!open) return
    setPhone(initialPhone || '')
    setDigits(['', '', '', '', '', ''])
    setSentInfo(null)
    setError(null)
    setSuccessMsg(null)
    setExpirySec(0)
    setCooldownSec(0)
  }, [open, initialPhone])

  useEffect(() => {
    if (!open || (expirySec <= 0 && cooldownSec <= 0)) return
    const timer = window.setInterval(() => {
      setExpirySec((s) => (s > 0 ? s - 1 : 0))
      setCooldownSec((s) => (s > 0 ? s - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [open, expirySec, cooldownSec])

  if (!open) return null

  const handleSend = async () => {
    if (sending || cooldownSec > 0) return
    setError(null)
    setSuccessMsg(null)
    setSending(true)
    try {
      const res = await sendSmsOtp({
        phone,
        purpose,
        karigar_name: karigarName,
        gold_grams: goldGrams,
        language,
        reference_id: referenceId,
      })
      setSentInfo(res)
      setDigits(['', '', '', '', '', ''])
      setExpirySec(res.expires_in_seconds || 300)
      setCooldownSec(res.cooldown_seconds || 30)
      window.setTimeout(() => inputRefs.current[0]?.focus(), 50)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP')
    } finally {
      setSending(false)
    }
  }

  const handleVerify = async () => {
    if (!sentInfo || verifying) return
    const code = digits.join('')
    if (code.length !== 6) {
      setError('Enter all 6 digits of the OTP.')
      return
    }
    setError(null)
    setVerifying(true)
    try {
      const res = await verifySmsOtp({
        otp_id: sentInfo.otp_id,
        phone,
        code,
      })
      setSuccessMsg(`Verified ${res.masked_phone} successfully.`)
      onVerified({ ...res, phone })
      window.setTimeout(() => onClose(), 700)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed')
    } finally {
      setVerifying(false)
    }
  }

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '')
    if (!clean) {
      setDigits((prev) => prev.map((d, i) => (i === idx ? '' : d)))
      return
    }
    if (clean.length > 1) {
      const next = [...digits]
      clean
        .slice(0, 6 - idx)
        .split('')
        .forEach((ch, offset) => {
          next[idx + offset] = ch
        })
      setDigits(next)
      const focusIdx = Math.min(5, idx + clean.length)
      inputRefs.current[focusIdx]?.focus()
      return
    }
    setDigits((prev) => prev.map((d, i) => (i === idx ? clean : d)))
    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus()
    }
  }

  const handleKeyDown = (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus()
    } else if (e.key === 'Enter' && digits.join('').length === 6) {
      void handleVerify()
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    e.preventDefault()
    const next = ['', '', '', '', '', '']
    pasted.split('').forEach((ch, i) => {
      next[i] = ch
    })
    setDigits(next)
    inputRefs.current[Math.min(5, pasted.length)]?.focus()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={PURPOSE_LABELS[purpose]}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6DFD1] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E6DFD1] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-[#E5B84B]">
              <ShieldCheck className="size-5" />
            </span>
            <div>
              <h3 className="font-heading text-[17px] font-bold text-[#18181B]">
                {PURPOSE_LABELS[purpose]}
              </h3>
              <p className="text-[12px] text-[#71717A]">
                Real SMS OTP via Android SMS Gateway
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close OTP dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#FAF7F2] hover:text-[#18181B]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Context Summary */}
        <div className="mt-4 rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] p-3.5 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#18181B]">
              {karigarName ? `Karigar: ${karigarName}` : 'KarigarKhata Security Check'}
            </span>
            <span className="rounded-full border border-[#E6DFD1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1B4332]">
              {language}
            </span>
          </div>
          {goldGrams !== undefined && goldGrams > 0 && (
            <p className="mt-1 text-[12px] text-[#71717A] tabular-nums">
              Gold quantity: <b className="text-[#18181B]">{goldGrams.toFixed(3)} g</b>
            </p>
          )}
        </div>

        {/* Delivery mode status pill */}
        {sentInfo && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                sentInfo.delivery_mode === 'android_sms_gateway'
                  ? 'bg-success-tint text-success'
                  : 'bg-[#FEF7E6] text-[#7A4A06]'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  sentInfo.delivery_mode === 'android_sms_gateway' ? 'bg-success' : 'bg-[#B45309]'
                }`}
              />
              {sentInfo.delivery_mode === 'android_sms_gateway'
                ? 'Live SMS · Android Gateway'
                : 'Console Fallback · Set .env Credentials'}
            </span>
            <span className="text-[12px] font-semibold text-[#71717A] tabular-nums">
              Expires in {formatTimer(expirySec)}
            </span>
          </div>
        )}

        {/* Phone Number Input + Send OTP */}
        <div className="mt-4">
          <label className="mb-1.5 block text-[12px] font-semibold text-[#18181B]">
            Mobile Number (+91)
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Smartphone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#71717A]" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                disabled={sending}
                className="w-full rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] py-2.5 pr-3 pl-9 text-[14px] font-medium text-[#18181B] tabular-nums focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={sending || cooldownSec > 0 || !phone.trim()}
              onClick={() => void handleSend()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-[13px] font-semibold !text-white transition hover:bg-[#143326] disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin text-white" />
              ) : sentInfo ? (
                <RefreshCw className="size-3.5 text-white" />
              ) : (
                <LockKeyhole className="size-3.5 text-white" />
              )}
              <span>
                {sending
                  ? 'Sending...'
                  : cooldownSec > 0
                    ? `Resend (${cooldownSec}s)`
                    : sentInfo
                      ? 'Resend OTP'
                      : 'Send OTP'}
              </span>
            </button>
          </div>
          {sentInfo && (
            <p className="mt-1.5 text-[12px] text-[#71717A]">
              6-digit OTP sent to <b className="text-[#18181B]">{sentInfo.masked_phone}</b>
            </p>
          )}
        </div>

        {/* 6 Individual Numeric OTP Input Boxes */}
        {sentInfo && (
          <div className="mt-4">
            <label className="mb-2 block text-[12px] font-semibold text-[#18181B]">
              Enter 6-Digit OTP
            </label>
            <div className="grid grid-cols-6 gap-2">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  aria-label={`OTP digit ${idx + 1}`}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  onPaste={handlePaste}
                  className="h-12 w-full rounded-xl border border-[#E6DFD1] bg-[#FAF7F2] text-center font-heading text-[20px] font-bold text-[#18181B] tabular-nums focus:border-[#1B4332] focus:bg-white focus:outline-none"
                />
              ))}
            </div>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-xl bg-danger-tint px-3.5 py-2 text-[13px] font-medium text-danger">
            {error}
          </p>
        )}

        {successMsg && (
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-success-tint px-3.5 py-2 text-[13px] font-semibold text-success">
            <CheckCircle2 className="size-4 shrink-0" />
            {successMsg}
          </p>
        )}

        {sentInfo && (
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E4E4E7] bg-white px-4 py-2 text-[13px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={verifying || digits.join('').length !== 6 || expirySec === 0}
              onClick={() => void handleVerify()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-[13px] font-semibold !text-white transition hover:bg-primary-dark disabled:opacity-50"
            >
              {verifying && <Loader2 className="size-4 animate-spin text-white" />}
              <span>{verifying ? 'Verifying...' : 'Verify OTP'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
