import { AnimatePresence, motion } from 'framer-motion'
import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { PrimaryButton } from '../components/PrimaryButton'
import { appLanguages } from '../data/mock/demoData'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'
import { AuthLayout, OtpBlock, StepTag } from './AuthLayout'
import { AuthTextField, authInput, FieldShell, MobileField } from './fields'
import { indianStates } from './indianStates'
import { mobileError, useOtp } from './otp'

/** Sign up — step 1: owner name + mobile, verified by OTP; step 2: shop profile → counter box setup. */
export function SignUpPage() {
  const [step, setStep] = useState<1 | 2>(1)
  return (
    <AuthLayout switchTo="signIn">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.3, ease: timing.easeStandard }}
        >
          {step === 1 ? <OwnerStep onDone={() => setStep(2)} /> : <ShopStep />}
        </motion.div>
      </AnimatePresence>
    </AuthLayout>
  )
}

function OwnerStep({ onDone }: { onDone: () => void }) {
  const registerOwner = useAppStore((s) => s.registerOwner)
  const otp = useOtp()
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [touched, setTouched] = useState(false)

  const nameError = name.trim().length < 2 ? 'Enter your full name' : null
  const mError = mobileError(mobile)
  const showOtp = otp.sentOnce && otp.stage !== 'enter'
  const verified = () => {
    registerOwner({ name: name.trim(), mobile })
    onDone()
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (!showOtp) {
          setTouched(true)
          if (!nameError && !mError) otp.send()
        } else otp.verify(otp.code, verified)
      }}
    >
      <StepTag step={1} total={2} label="Your details" />
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-[clamp(30px,3vw,40px)] leading-[1.1] font-bold tracking-[-0.02em]">Create your account</h1>
        <p className="text-[16px] text-muted">For the shop owner. Your karigars never need an account.</p>
      </div>

      <AuthTextField
        label="Full name"
        autoComplete="name"
        placeholder="Your name"
        autoFocus
        value={name}
        disabled={showOtp}
        onChange={(e) => setName(e.target.value)}
        error={touched ? nameError : null}
      />
      <MobileField value={mobile} onChange={setMobile} disabled={showOtp} error={touched ? mError : null} />

      {showOtp && <OtpBlock otp={otp} mobile={mobile} onVerified={verified} />}

      <PrimaryButton
        type="submit"
        size="lg"
        label={showOtp ? 'Verify & continue' : 'Send OTP'}
        loading={otp.stage === 'sending' || otp.stage === 'verifying'}
        loadingLabel={otp.stage === 'sending' ? 'Sending code…' : 'Verifying…'}
      />
      <p className="text-[13px] leading-[1.5] text-muted">
        We'll send a one-time code to this number. It is also how you sign in.
      </p>
    </form>
  )
}

function ShopStep() {
  const navigate = useNavigate()
  const owner = useAppStore((s) => s.shop.owner)
  const currentLanguage = useAppStore((s) => s.shop.appLanguage)
  const saveShopProfile = useAppStore((s) => s.saveShopProfile)
  const stateId = useId()
  const [shopName, setShopName] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [language, setLanguage] = useState(currentLanguage)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)

  const errors = {
    shopName: shopName.trim().length < 2 ? 'Enter your shop name' : null,
    city: city.trim().length < 2 ? 'Enter your city' : null,
    state: state ? null : 'Choose your state',
  }
  const valid = !errors.shopName && !errors.city && !errors.state

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (!valid || saving) return
        setSaving(true)
        window.setTimeout(() => {
          saveShopProfile({ name: shopName.trim(), city: city.trim(), state, appLanguage: language })
          navigate(paths.setup, { replace: true })
        }, 900)
      }}
    >
      <StepTag step={2} total={2} label="Your shop" />
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-[clamp(30px,3vw,40px)] leading-[1.1] font-bold tracking-[-0.02em]">
          {owner?.name ? `Welcome, ${owner.name.split(' ')[0]}` : 'Tell us about your shop'}
        </h1>
        <p className="text-[16px] text-muted">This appears on every slip and receipt your karigars get.</p>
      </div>

      <AuthTextField
        label="Shop name"
        autoComplete="organization"
        placeholder="e.g. your shop's signboard name"
        autoFocus
        value={shopName}
        onChange={(e) => setShopName(e.target.value)}
        error={touched ? errors.shopName : null}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <AuthTextField
          label="City"
          autoComplete="address-level2"
          placeholder="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          error={touched ? errors.city : null}
        />
        <FieldShell label="State" htmlFor={stateId} error={touched ? errors.state : null}>
          <select
            id={stateId}
            value={state}
            onChange={(e) => setState(e.target.value)}
            aria-invalid={(touched && !!errors.state) || undefined}
            className={cn(
              authInput,
              'cursor-pointer appearance-none',
              touched && errors.state ? 'border-danger' : 'border-input-border',
              !state && 'text-muted/70',
            )}
          >
            <option value="" disabled>
              Choose…
            </option>
            {indianStates.map((s) => (
              <option key={s} value={s} className="text-ink">
                {s}
              </option>
            ))}
          </select>
        </FieldShell>
      </div>

      <FieldShell label="App language" hint="Each karigar gets messages in his own language, set when you add him.">
        <div role="radiogroup" aria-label="App language" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {appLanguages.map((l) => {
            const on = l.code === language
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setLanguage(l.code)}
                className={cn(
                  'flex flex-col items-start rounded-button border px-3.5 py-2.5 text-left transition-colors',
                  on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-input-border hover:bg-canvas',
                )}
              >
                <span className="text-[15px] font-semibold">{l.native}</span>
                {l.native !== l.english && <span className="text-[12px] text-muted">{l.english}</span>}
              </button>
            )
          })}
        </div>
      </FieldShell>

      <PrimaryButton type="submit" size="lg" label="Create my shop" loading={saving} loadingLabel="Creating your shop…" />
    </form>
  )
}
