import { ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { SelectField, TextField } from '../../components/Field'
import { OtpVerificationModal } from '../../components/OtpVerificationModal'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { ThumbPanel, type ThumbState } from '../../components/ThumbPanel'
import { channelLabels, karigarLanguages } from '../../data/mock/demoData'
import type { Channel } from '../../data/models'
import { useAppStore } from '../../data/store'

const PRESSES = 3

/** Add karigar — opens his gold account at 0.000 g; thumbprint enrolled on the box. */
export function Screen14AddKarigar() {
  const navigate = useNavigate()
  const addKarigar = useAppStore((s) => s.addKarigar)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [language, setLanguage] = useState(karigarLanguages[0])
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [otpOpen, setOtpOpen] = useState(false)
  const [phoneVerified, setPhoneVerified] = useState(false)

  // Thumb enrolment on the counter box (simulated: tap the panel for each press).
  const [presses, setPresses] = useState(0)
  const [scanning, setScanning] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const enrolled = presses >= PRESSES
  const thumbState: ThumbState = enrolled ? 'matched' : scanning ? 'scanning' : 'waiting'

  function press() {
    if (enrolled || scanning) return
    setScanning(true)
    timer.current = window.setTimeout(() => {
      setScanning(false)
      setPresses((p) => p + 1)
    }, 700)
  }

  function save() {
    const k = addKarigar({
      name: name.trim(),
      phone: phone.trim() || null,
      language,
      channel,
      thumbEnrolled: enrolled,
    })
    navigate(paths.karigars, { state: { added: k.name } })
  }

  return (
    <Screen>
      <ScreenBar onBack={() => navigate(-1)}>Add karigar</ScreenBar>
      <ScreenBody className="gap-2.5">
        <TextField label="Name" placeholder="Suresh Das" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <TextField
          label="Phone (or family / helper number)"
          type="tel"
          inputMode="tel"
          placeholder="+91 97XXX XXXXX"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value)
            setPhoneVerified(false)
          }}
        />
        {phone.replace(/\D/g, '').length >= 10 && (
          <div>
            {phoneVerified ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-tint px-3 py-1 text-[12px] font-semibold text-success">
                <ShieldCheck className="size-3.5" />
                Mobile Verified via SMS OTP
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setOtpOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
              >
                <ShieldCheck className="size-3.5 text-[#1B4332]" />
                Verify Mobile via SMS OTP
              </button>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <SelectField
            label="Preferred Call Language"
            wrapperClassName="min-w-0 flex-1"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            options={karigarLanguages.map((l) => ({ value: l, label: l }))}
          />
          <SelectField
            label="Reach him by"
            wrapperClassName="min-w-0 flex-1"
            value={channel}
            onChange={(e) => setChannel(e.target.value as Channel)}
            options={(Object.keys(channelLabels) as Channel[]).map((c) => ({
              value: c,
              label: c === 'none' ? 'No phone' : channelLabels[c],
            }))}
          />
        </div>
        <p className="text-[12px] font-medium text-muted">Options: WhatsApp · SMS · Voice call · No phone (slip only)</p>

        <ThumbPanel
          compact
          state={thumbState}
          onPress={enrolled ? undefined : press}
          titles={{
            waiting: presses === 0 ? 'Enrol thumbprint' : `Enrol thumbprint · ${presses} of ${PRESSES}`,
            scanning: 'Reading thumbprint…',
            matched: 'Thumbprint saved',
          }}
          messages={{
            waiting:
              presses === 0
                ? 'Ask him to place his thumb on the counter box 3 times. The print stays on the box.'
                : 'Ask him to lift his thumb and place it again.',
            scanning: 'Keep the thumb still on the box',
            matched: 'The print stays on the box.',
          }}
        />

        <Spacer />
        <PrimaryButton label="Save karigar" disabled={!name.trim()} onClick={save} />
      </ScreenBody>
      <OtpVerificationModal
        open={otpOpen}
        onClose={() => setOtpOpen(false)}
        purpose="gold_handover"
        karigarName={name.trim() || 'New Karigar'}
        language={language}
        initialPhone={phone}
        onVerified={() => setPhoneVerified(true)}
      />
    </Screen>
  )
}
