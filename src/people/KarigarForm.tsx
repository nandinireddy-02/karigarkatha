import { ShieldCheck } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { AuthTextField, authInput, FieldShell, MobileField } from '../auth/fields'
import { OtpVerificationModal } from '../components/OtpVerificationModal'
import { channelLabels, karigarLanguages } from '../data/mock/demoData'
import type { Channel, Karigar } from '../data/models'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'

const channels: Channel[] = ['whatsapp', 'sms', 'voice', 'none']

/**
 * Opens a karigar's gold account at 0.000 g: name, his language, phone and how to reach him.
 * The action buttons are passed as children (one of them must be type="submit").
 */
export function KarigarForm({
  onSaved,
  children,
  autoFocus = false,
  compact = false,
}: {
  onSaved: (k: Karigar) => void
  children: ReactNode
  autoFocus?: boolean
  /** Single column (side panel). */
  compact?: boolean
}) {
  const addKarigar = useAppStore((s) => s.addKarigar)
  const langId = useId()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [language, setLanguage] = useState<string>(karigarLanguages[0])
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [aadhaar, setAadhaar] = useState('')
  const [touched, setTouched] = useState(false)
  const [otpOpen, setOtpOpen] = useState(false)
  const [phoneVerified, setPhoneVerified] = useState(false)
  const nameError = name.trim().length < 2 ? "Enter the karigar's name" : null
  const phoneError =
    channel !== 'none' && !/^[6-9]\d{9}$/.test(phone) ? 'Enter a 10-digit number (his own, or family / helper)' : null
  const aadhaarDigits = aadhaar.replace(/\D+/g, '')
  const aadhaarError = !/^[2-9]\d{11}$/.test(aadhaarDigits)
    ? 'Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1)'
    : null

  return (
    <form
      noValidate
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (nameError || phoneError || aadhaarError) return
        onSaved(
          addKarigar({
            name: name.trim(),
            phone: channel === 'none' ? null : phone,
            language,
            channel,
            thumbEnrolled: false,
            ...(aadhaarDigits.length === 12
              ? {
                  aadhaarLast4: aadhaarDigits.slice(-4),
                  aadhaarVerified: true,
                  aadhaarVerifiedAt: new Date().toISOString(),
                }
              : {}),
          }),
        )
      }}
    >
      <div className="flex flex-col gap-6">
        <AuthTextField
          label="Karigar's name"
          autoFocus={autoFocus}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={touched ? nameError : null}
        />
        <FieldShell label="Reach him by">
          <div role="radiogroup" aria-label="Reach him by" className={cn('grid grid-cols-2 gap-2', !compact && 'sm:grid-cols-4')}>
            {channels.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === channel}
                onClick={() => setChannel(c)}
                className={cn(
                  'rounded-button border px-3 py-3 text-[14px] font-semibold transition-colors',
                  c === channel ? 'border-primary bg-primary-tint text-primary ring-1 ring-primary ring-inset' : 'border-input-border hover:bg-canvas',
                )}
              >
                {channelLabels[c]}
              </button>
            ))}
          </div>
        </FieldShell>
        <div className={cn('grid gap-6', !compact && 'sm:grid-cols-2')}>
          <FieldShell label="Preferred Call Language" htmlFor={langId}>
            <select
              id={langId}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className={cn(authInput, 'cursor-pointer appearance-none border-input-border')}
            >
              {karigarLanguages.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </FieldShell>
          {channel !== 'none' && (
            <div className="flex flex-col gap-2">
              <MobileField
                value={phone}
                onChange={(v) => {
                  setPhone(v)
                  setPhoneVerified(false)
                }}
                error={touched ? phoneError : null}
              />
              {!/^[6-9]\d{9}$/.test(phone) ? null : phoneVerified ? (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success-tint px-3 py-1 text-[12px] font-semibold text-success">
                  <ShieldCheck className="size-3.5" />
                  Mobile Verified via SMS OTP
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOtpOpen(true)}
                  className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <ShieldCheck className="size-3.5 text-[#1B4332]" />
                  Verify Mobile via SMS OTP
                </button>
              )}
            </div>
          )}
        </div>
        <AuthTextField
          label="Aadhaar number (12 digits)"
          placeholder="XXXX XXXX XXXX"
          inputMode="numeric"
          value={aadhaar}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D+/g, '').slice(0, 12)
            const formatted = digits.replace(/(\d{4})(?=\d)/g, '$1 ')
            setAadhaar(formatted)
          }}
          error={touched ? aadhaarError : null}
        />
        <p className="text-[14px] text-muted">
          His gold account opens at 0.000 g. He enrols his thumb at the counter box on his first visit.
        </p>
      </div>
      {children}
      <OtpVerificationModal
        open={otpOpen}
        onClose={() => setOtpOpen(false)}
        purpose="gold_handover"
        karigarName={name.trim() || 'New Karigar'}
        language={language}
        initialPhone={phone}
        onVerified={() => setPhoneVerified(true)}
      />
    </form>
  )
}
