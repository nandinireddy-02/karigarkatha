import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { CheckGlyph, LogoGlyph } from '../components/icons'
import { Logo } from '../components/Logo'
import { duration as fmtDuration } from '../lib/format'
import { timing } from '../theme/tokens'
import { formatMobile, type useOtp } from './otp'
import { OtpInput } from './fields'

const points = [
  'Weights come straight from your scale',
  'Every handover confirmed by thumbprint',
  'Your karigars see the same record',
]

/** Split screen: green brand panel (desktop) | form. */
export function AuthLayout({ children, switchTo }: { children: ReactNode; switchTo: 'signIn' | 'signUp' }) {
  return (
    <div className="grid min-h-dvh bg-surface font-body text-[16px] [line-height:normal] text-ink lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-on-dark lg:flex xl:p-16">
        <Link to={paths.landing} className="flex items-center gap-3 text-on-dark no-underline hover:text-on-dark">
          <span className="flex size-10 items-center justify-center rounded-[12px] bg-primary-dark text-gold-bright">
            <LogoGlyph size={22} />
          </span>
          <span className="font-heading text-[20px] font-bold">KarigarKhata</span>
        </Link>

        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-5">
            <p className="text-[13px] font-bold tracking-[0.14em] text-gold-bright uppercase">Fair gold tracking</p>
            <h2 className="max-w-[460px] font-heading text-[clamp(36px,3.4vw,52px)] leading-[1.04] font-bold tracking-[-0.02em]">
              Every gram, on one shared record.
            </h2>
          </div>
          <ul className="flex flex-col gap-3.5 text-[17px] text-on-primary-soft">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-3">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary-dark text-gold-bright">
                  <CheckGlyph size={15} />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <LedgerPreview />
        </div>

        <p className="text-[14px] text-on-primary-soft">Free for karigars · no app for him to install</p>
      </aside>

      <main className="flex flex-col px-6 py-6 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between gap-4">
          <Link to={paths.landing} className="flex items-center gap-2.5 text-ink no-underline lg:invisible" aria-label="KarigarKhata, home">
            <Logo size={36} />
            <span className="font-heading text-[18px] font-bold">KarigarKhata</span>
          </Link>
          <p className="text-[14px] text-muted">
            {switchTo === 'signIn' ? 'Already have an account? ' : 'New to KarigarKhata? '}
            <Link to={switchTo === 'signIn' ? paths.signIn : paths.signUp} className="font-semibold text-primary">
              {switchTo === 'signIn' ? 'Sign in' : 'Sign up'}
            </Link>
          </p>
        </div>
        <motion.div
          className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-12"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: timing.easeEmphasized }}
        >
          {children}
        </motion.div>
      </main>
    </div>
  )
}

/** A small slice of a karigar's gold account (numbers from LANDING.md's example). */
function LedgerPreview() {
  const rows: Array<[string, string, boolean]> = [
    ['Gold out · 22K', '+50.000', false],
    ['Necklace returned', '−48.200', true],
    ['Scrap returned', '−0.900', true],
  ]
  return (
    <div className="max-w-[420px] rounded-[20px] bg-surface p-5 text-ink shadow-mock" aria-hidden="true">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-semibold text-muted">Karigar's gold account</p>
        <span className="rounded-full bg-primary-tint px-2.5 py-1 text-[11px] font-semibold text-primary">Shared · both see it</span>
      </div>
      {rows.map(([label, value, back], i) => (
        <motion.div
          key={label}
          className="flex justify-between border-t border-line py-2.5 text-[14px]"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.4 + i * 0.15, duration: 0.4 }}
        >
          <span>{label}</span>
          <b className={back ? 'text-success tabular-nums' : 'tabular-nums'}>{value}</b>
        </motion.div>
      ))}
      <div className="flex justify-between border-t border-line pt-2.5 text-[14px]">
        <span className="text-muted">Loss 0.900 g · allowed 1.000 g</span>
        <b className="text-success">Closed cleanly</b>
      </div>
    </div>
  )
}

/** Step header: "Step 1 of 2" with a two-part bar. */
export function StepTag({ step, total, label }: { step: number; total: number; label: string }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <motion.span
              className="block h-full bg-primary"
              initial={false}
              animate={{ width: i < step ? '100%' : '0%' }}
              transition={{ duration: 0.5, ease: timing.easeEmphasized }}
            />
          </span>
        ))}
      </div>
      <p className="text-[13px] font-semibold text-muted">
        Step {step} of {total} · {label}
      </p>
    </div>
  )
}

/** Code entry once the OTP is sent: who it went to, the six boxes, the hint and the resend timer. */
export function OtpBlock({
  otp,
  mobile,
  onVerified,
}: {
  otp: ReturnType<typeof useOtp>
  mobile: string
  onVerified: () => void
}) {
  const busy = otp.stage === 'verifying'
  return (
    <motion.div
      className="flex flex-col gap-3"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      transition={{ duration: 0.35, ease: timing.easeEmphasized }}
    >
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <p className="font-semibold">Enter the 6-digit code</p>
        <button type="button" onClick={otp.changeNumber} className="font-semibold text-primary hover:text-primary-dark">
          Change number
        </button>
      </div>
      <p className="-mt-1 text-[13px] text-muted tabular-nums">
        Sent by SMS to {otp.maskedPhone || `+91 ${formatMobile(mobile)}`}
      </p>
      <OtpInput
        value={otp.code}
        onChange={(v) => {
          otp.setCode(v)
          if (otp.error) otp.setError(null)
        }}
        onComplete={(v) => void otp.verify(v, mobile, onVerified)}
        error={!!otp.error}
        disabled={busy}
      />
      {otp.error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {otp.error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <p
          className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
            otp.deliveryMode === 'android_sms_gateway'
              ? 'bg-success-tint text-success'
              : 'bg-gold-tint text-gold-text'
          }`}
        >
          {otp.deliveryMode === 'android_sms_gateway'
            ? 'Live SMS · Android Gateway'
            : 'Console Fallback · Set .env'}
        </p>
        {otp.resendIn > 0 ? (
          <p className="text-muted tabular-nums">Resend code in {fmtDuration(otp.resendIn)}</p>
        ) : (
          <button
            type="button"
            onClick={() => void otp.send(mobile)}
            className="font-semibold text-primary hover:text-primary-dark"
          >
            Resend code
          </button>
        )}
      </div>
    </motion.div>
  )
}
