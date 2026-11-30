import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { AuthTextField, authInput, FieldShell, MobileField } from '../auth/fields'
import { indianStates } from '../auth/indianStates'
import { CheckGlyph } from '../components/icons'
import { LiveScalePanel } from '../components/LiveScalePanel'
import { Logo } from '../components/Logo'
import { PrimaryButton } from '../components/PrimaryButton'
import { channelLabels, karigarLanguages } from '../data/mock/demoData'
import type { Channel } from '../data/models'
import { plans, SETUP_FEE, type PlanId } from '../data/plans'
import { useSimulatedScale } from '../data/services/scale'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'

const steps = ['Plan', 'Shop details', 'Counter box', 'First karigar'] as const
/** Known weight placed on the scale to test the connection. */
const TEST_WEIGHT_G = 10

type Outcome = { box: boolean; karigar: string | null }

/** Shop setup after sign-up: plan → shop details → counter box → first karigar → ready. */
export function SetupWizard() {
  const setupDone = useAppStore((s) => s.shop.setupDone)
  const [step, setStep] = useState(0)
  const [outcome, setOutcome] = useState<Outcome>({ box: false, karigar: null })
  const [finished, setFinished] = useState(false)
  const next = () => setStep((s) => s + 1)

  if (setupDone && !finished) return <Navigate to={paths.home} replace />
  const done = step >= steps.length

  return (
    <div className="min-h-full bg-canvas font-body text-[16px] [line-height:normal] text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-[68px] w-full max-w-[880px] items-center gap-3 px-5 sm:px-8">
          <Logo size={36} />
          <p className="font-heading text-[18px] font-bold">Set up your shop</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[880px] flex-col gap-8 px-5 py-10 sm:px-8">
        <Progress current={step} />
        <div className="rounded-[24px] border border-line bg-surface p-6 sm:p-10">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.28, ease: timing.easeStandard }}
            >
              {step === 0 && <PlanStep onNext={next} />}
              {step === 1 && <ShopStep onNext={next} onBack={() => setStep(0)} />}
              {step === 2 && (
                <BoxStep
                  onNext={(box) => {
                    setOutcome((o) => ({ ...o, box }))
                    next()
                  }}
                  onBack={() => setStep(1)}
                />
              )}
              {step === 3 && (
                <KarigarStep
                  onNext={(karigar) => {
                    setOutcome((o) => ({ ...o, karigar }))
                    next()
                  }}
                  onBack={() => setStep(2)}
                />
              )}
              {done && <Ready outcome={outcome} onFinish={() => setFinished(true)} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  )
}

function Progress({ current }: { current: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2 sm:gap-3" aria-label="Setup progress">
      {steps.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li key={label} aria-current={state === 'current' ? 'step' : undefined} className="flex flex-col gap-2.5">
            <span className="h-1.5 overflow-hidden rounded-full bg-line">
              <motion.span
                className="block h-full rounded-full bg-primary"
                initial={false}
                animate={{ width: state === 'todo' ? '0%' : state === 'current' ? '50%' : '100%' }}
                transition={{ duration: 0.5, ease: timing.easeEmphasized }}
              />
            </span>
            <span className={cn('hidden items-center gap-1.5 text-[13px] font-semibold sm:flex', state === 'todo' ? 'text-muted' : 'text-ink')}>
              {state === 'done' && <CheckGlyph size={14} className="text-success" />}
              {i + 1}. {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function StepHead({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="mb-8 flex flex-col gap-2">
      <h1 className="font-heading text-[clamp(26px,2.8vw,34px)] leading-[1.1] font-bold tracking-[-0.02em]">{title}</h1>
      <p className="text-[16px] leading-[1.5] text-muted">{lead}</p>
    </div>
  )
}

function Footer({
  onBack,
  onSkip,
  children,
}: {
  onBack?: () => void
  onSkip?: () => void
  children: ReactNode
}) {
  return (
    <div className="mt-10 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-5">
        {onBack && (
          <button type="button" onClick={onBack} className="py-2 text-[15px] font-semibold text-muted hover:text-ink">
            Back
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={onSkip} className="py-2 text-[15px] font-semibold text-primary hover:text-primary-dark">
            Skip for now
          </button>
        )}
      </div>
      <div className="sm:w-[240px]">{children}</div>
    </div>
  )
}

function PlanStep({ onNext }: { onNext: () => void }) {
  const current = useAppStore((s) => s.shop.plan)
  const choosePlan = useAppStore((s) => s.choosePlan)
  const [plan, setPlan] = useState<PlanId>(current ?? 'growth')
  return (
    <>
      <StepHead title="Choose your plan" lead="Change it any time. Always free for your karigars." />
      <p className="mb-6 inline-flex rounded-full bg-gold-tint px-4 py-2 text-[14px] font-semibold text-gold-text">
        First month free · one-time setup {SETUP_FEE} (counter box + installation)
      </p>
      <div role="radiogroup" aria-label="Plan" className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const on = p.id === plan
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPlan(p.id)}
              className={cn(
                'relative flex flex-col gap-3 rounded-[18px] border p-5 text-left transition-all duration-200',
                on ? 'border-primary bg-primary-tint ring-1 ring-primary ring-inset' : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
              )}
            >
              {p.popular && (
                <span className="absolute -top-3 left-5 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold text-gold-bright">Most popular</span>
              )}
              <span className="flex items-center justify-between">
                <span className="font-heading text-[18px] font-bold">{p.name}</span>
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full border-2',
                    on ? 'border-primary bg-primary text-on-dark' : 'border-input-border',
                  )}
                >
                  {on && <CheckGlyph size={11} />}
                </span>
              </span>
              <span className="flex items-baseline gap-1">
                <span className="font-heading text-[32px] leading-none font-bold tabular-nums">{p.price}</span>
                <span className="text-[14px] text-muted">/month</span>
              </span>
              <span className="text-[14px] font-semibold text-primary">{p.karigars}</span>
              <span className="text-[13px] text-muted">
                {p.staff} · {p.support}
              </span>
            </button>
          )
        })}
      </div>
      <Footer>
        <PrimaryButton
          size="lg"
          label="Continue"
          onClick={() => {
            choosePlan(plan)
            onNext()
          }}
        />
      </Footer>
    </>
  )
}

function ShopStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const shop = useAppStore((s) => s.shop)
  const updateShop = useAppStore((s) => s.updateShop)
  const stateId = useId()
  const [name, setName] = useState(shop.name ?? '')
  const [city, setCity] = useState(shop.city ?? '')
  const [state, setState] = useState(shop.state ?? '')
  const [touched, setTouched] = useState(false)
  const errors = {
    name: name.trim().length < 2 ? 'Enter your shop name' : null,
    city: city.trim().length < 2 ? 'Enter your city' : null,
    state: state ? null : 'Choose your state',
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (errors.name || errors.city || errors.state) return
        updateShop({ name: name.trim(), city: city.trim(), state })
        onNext()
      }}
    >
      <StepHead title="Shop details" lead="Printed on every slip and shown in your karigars' receipts." />
      <div className="flex flex-col gap-6">
        <AuthTextField label="Shop name" value={name} onChange={(e) => setName(e.target.value)} error={touched ? errors.name : null} />
        <div className="grid gap-6 sm:grid-cols-2">
          <AuthTextField label="City" value={city} onChange={(e) => setCity(e.target.value)} error={touched ? errors.city : null} />
          <FieldShell label="State" htmlFor={stateId} error={touched ? errors.state : null}>
            <select
              id={stateId}
              value={state}
              onChange={(e) => setState(e.target.value)}
              className={cn(authInput, 'cursor-pointer appearance-none', touched && errors.state ? 'border-danger' : 'border-input-border')}
            >
              <option value="" disabled>
                Choose…
              </option>
              {indianStates.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </FieldShell>
        </div>
        {shop.owner?.mobile && (
          <p className="text-[14px] text-muted tabular-nums">
            Owner: {shop.owner.name || '—'} · +91 {shop.owner.mobile}
          </p>
        )}
      </div>
      <Footer onBack={onBack}>
        <PrimaryButton type="submit" size="lg" label="Continue" />
      </Footer>
    </form>
  )
}

function BoxStep({ onNext, onBack }: { onNext: (tested: boolean) => void; onBack: () => void }) {
  const box = useAppStore((s) => s.shop.box)
  const setBoxTested = useAppStore((s) => s.setBoxTested)
  const [found, setFound] = useState(false)
  const [testing, setTesting] = useState(false)
  const [passed, setPassed] = useState(false)
  const reading = useSimulatedScale(TEST_WEIGHT_G, testing)
  const onStable = useCallback(
    (stable: boolean) => {
      if (stable && testing && reading > 0) setPassed(true)
    },
    [testing, reading],
  )

  // Looking for the box on the shop's Wi-Fi.
  useEffect(() => {
    const t = window.setTimeout(() => setFound(true), 1400)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <>
      <StepHead title="Connect the counter box" lead="It reads your existing scale, takes the karigar's thumbprint and prints the slip." />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-[18px] border border-line p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">Counter box</p>
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-[12px] font-semibold',
                found ? 'bg-success-tint text-success' : 'bg-gold-tint text-gold-text',
              )}
            >
              {found ? 'Connected' : 'Searching…'}
            </span>
          </div>
          <p className="text-[14px] text-muted">
            {found ? `Found on ${box.foundOn} · ID ${box.id}` : 'Looking for the box on your shop Wi-Fi'}
          </p>
          <div className="mt-auto rounded-[12px] bg-canvas p-4 text-[13px] leading-[1.5] text-muted">
            Scale without a data port? Weights can be typed in, still confirmed by the karigar's thumb or an OTP.
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-[18px] border border-line p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">Scale test</p>
            {passed && <span className="rounded-full bg-success-tint px-2.5 py-1 text-[12px] font-semibold text-success">Reading works</span>}
          </div>
          <LiveScalePanel grams={testing ? reading : 0} label="LIVE FROM SCALE" onStableChange={onStable} />
          {passed ? (
            <p className="flex items-center gap-2 text-[14px] font-semibold text-success">
              <CheckGlyph size={16} /> {grams(reading)} read straight from the scale
            </p>
          ) : (
            <button
              type="button"
              disabled={!found || testing}
              onClick={() => setTesting(true)}
              className="rounded-button border-[1.5px] border-primary px-4 py-3 text-[15px] font-semibold text-primary transition-colors hover:bg-primary-tint disabled:border-line disabled:text-muted disabled:hover:bg-surface"
            >
              {testing ? 'Reading…' : `Place a ${TEST_WEIGHT_G} g test weight`}
            </button>
          )}
        </div>
      </div>
      <Footer onBack={onBack} onSkip={() => onNext(false)}>
        <PrimaryButton
          size="lg"
          label="Continue"
          disabled={!passed}
          onClick={() => {
            setBoxTested(true)
            onNext(true)
          }}
        />
      </Footer>
    </>
  )
}

const channels: Channel[] = ['whatsapp', 'sms', 'voice', 'none']

function KarigarStep({ onNext, onBack }: { onNext: (name: string | null) => void; onBack: () => void }) {
  const addKarigar = useAppStore((s) => s.addKarigar)
  const langId = useId()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [language, setLanguage] = useState<string>(karigarLanguages[0])
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [touched, setTouched] = useState(false)
  const nameError = name.trim().length < 2 ? "Enter the karigar's name" : null
  const phoneError = channel !== 'none' && !/^[6-9]\d{9}$/.test(phone) ? 'Enter a 10-digit number (his own, or family / helper)' : null

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (nameError || phoneError) return
        addKarigar({ name: name.trim(), phone: channel === 'none' ? null : phone, language, channel, thumbEnrolled: false })
        onNext(name.trim())
      }}
    >
      <StepHead title="Add your first karigar" lead="His gold account opens at 0.000 g. He enrols his thumb at the counter box on his first visit." />
      <div className="flex flex-col gap-6">
        <AuthTextField label="Karigar's name" value={name} onChange={(e) => setName(e.target.value)} error={touched ? nameError : null} />
        <div className="grid gap-6 sm:grid-cols-2">
          <FieldShell label="His language" htmlFor={langId}>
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
          {channel !== 'none' ? (
            <MobileField value={phone} onChange={setPhone} error={touched ? phoneError : null} />
          ) : (
            <div />
          )}
        </div>
        <FieldShell label="Reach him by">
          <div role="radiogroup" aria-label="Reach him by" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
      </div>
      <Footer onBack={onBack} onSkip={() => onNext(null)}>
        <PrimaryButton type="submit" size="lg" label="Add karigar" />
      </Footer>
    </form>
  )
}

function Ready({ outcome, onFinish }: { outcome: Outcome; onFinish: () => void }) {
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const finishSetup = useAppStore((s) => s.finishSetup)
  const plan = plans.find((p) => p.id === shop.plan)
  const items: Array<{ ok: boolean; text: string; later?: string }> = [
    { ok: true, text: `${plan?.name ?? 'Plan'} plan · first month free` },
    { ok: true, text: [shop.name, shop.city].filter(Boolean).join(', ') || 'Shop details saved' },
    { ok: outcome.box, text: outcome.box ? 'Counter box connected and scale tested' : 'Counter box', later: 'Connect it from Settings later' },
    { ok: !!outcome.karigar, text: outcome.karigar ? `${outcome.karigar} added` : 'First karigar', later: 'Add karigars from the Karigars section' },
  ]
  return (
    <div className="flex flex-col items-center gap-8 py-4 text-center">
      <motion.span
        className="flex size-20 items-center justify-center rounded-full bg-success-tint text-success"
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      >
        <CheckGlyph size={40} />
      </motion.span>
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-[clamp(28px,3vw,40px)] font-bold tracking-[-0.02em]">Your shop is ready</h1>
        <p className="text-[16px] text-muted">Every gram you hand out from now on is on one shared record.</p>
      </div>
      <ul className="flex w-full max-w-[460px] flex-col gap-3 text-left">
        {items.map((it) => (
          <li key={it.text} className="flex items-start gap-3 rounded-[14px] border border-line px-4 py-3">
            <span
              className={cn(
                'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full',
                it.ok ? 'bg-success-tint text-success' : 'border-2 border-line',
              )}
            >
              {it.ok && <CheckGlyph size={13} />}
            </span>
            <span>
              <span className="block text-[15px] font-semibold">{it.text}</span>
              {!it.ok && it.later && <span className="block text-[13px] text-muted">Skipped · {it.later}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="w-full max-w-[300px]">
        <PrimaryButton
          size="lg"
          label="Go to my shop"
          onClick={() => {
            onFinish()
            finishSetup()
            navigate(paths.home, { replace: true })
          }}
        />
      </div>
    </div>
  )
}
