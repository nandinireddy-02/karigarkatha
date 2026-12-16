import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { PrimaryButton } from '../components/PrimaryButton'
import { useAppStore } from '../data/store'
import { AuthLayout, OtpBlock } from './AuthLayout'
import { MobileField } from './fields'
import { BYPASS_AUTH_OTP, mobileError, useOtp } from './otp'

/** Sign in — mobile number + OTP → the app. */
export function SignInPage() {
  const navigate = useNavigate()
  const signIn = useAppStore((s) => s.signIn)
  const knownMobile = useAppStore((s) => s.shop.owner?.mobile ?? '')
  const otp = useOtp()
  const [mobile, setMobile] = useState(knownMobile)
  const [touched, setTouched] = useState(false)
  const error = mobileError(mobile)
  const showOtp = otp.sentOnce && otp.stage !== 'enter'
  const verified = () => {
    signIn(mobile)
    navigate('/app', { replace: true })
  }

  return (
    <AuthLayout switchTo="signUp">
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (BYPASS_AUTH_OTP) {
            setTouched(true)
            if (!error) verified()
            return
          }
          if (!showOtp) {
            setTouched(true)
            if (!error) void otp.send(mobile)
          } else void otp.verify(otp.code, mobile, verified)
        }}
      >
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-[clamp(30px,3vw,40px)] leading-[1.1] font-bold tracking-[-0.02em]">Welcome back</h1>
          <p className="text-[16px] text-muted">Sign in with the mobile number you registered your shop with.</p>
        </div>
        <MobileField value={mobile} onChange={setMobile} disabled={showOtp} autoFocus error={touched ? error : null} />
        {otp.error && !showOtp && (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {otp.error}
          </p>
        )}
        {showOtp && <OtpBlock otp={otp} mobile={mobile} onVerified={verified} />}
        <PrimaryButton
          type="submit"
          size="lg"
          label={BYPASS_AUTH_OTP || showOtp ? 'Sign in' : 'Send OTP'}
          loading={otp.stage === 'sending' || otp.stage === 'verifying'}
          loadingLabel={otp.stage === 'sending' ? 'Sending code…' : 'Signing in…'}
        />
      </form>
    </AuthLayout>
  )
}
