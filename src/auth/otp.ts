import { useCallback, useEffect, useState } from 'react'

import { sendSmsOtp, verifySmsOtp } from '../services/otpApi'

const RESEND_AFTER_S = 30

/** Temporary toggle to bypass SMS OTP on sign-in / sign-up. Set to false to re-enable OTP. */
export const BYPASS_AUTH_OTP = true

/** Indian mobile: 10 digits starting 6–9. */
export function mobileError(digits: string): string | null {
  if (digits.length === 0) return 'Enter your mobile number'
  if (!/^[6-9]\d{9}$/.test(digits)) return 'Enter a valid 10-digit mobile number'
  return null
}

/** "9876543210" → "98765 43210". */
export function formatMobile(digits: string): string {
  return digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits
}

export type OtpStage = 'enter' | 'sending' | 'sent' | 'verifying'

/** Real SMS OTP flow backed by /api/otp/send and /api/otp/verify. */
export function useOtp() {
  const [stage, setStage] = useState<OtpStage>('enter')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const [expiresIn, setExpiresIn] = useState(0)
  const [sentOnce, setSentOnce] = useState(false)
  const [otpId, setOtpId] = useState<string | null>(null)
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null)
  const [deliveryMode, setDeliveryMode] = useState<'android_sms_gateway' | 'console_fallback' | null>(null)

  useEffect(() => {
    if (resendIn <= 0 && expiresIn <= 0) return
    const t = window.setTimeout(() => {
      if (resendIn > 0) setResendIn((s) => s - 1)
      if (expiresIn > 0) setExpiresIn((s) => s - 1)
    }, 1000)
    return () => window.clearTimeout(t)
  }, [resendIn, expiresIn])

  const send = useCallback(async (mobileDigits: string, ownerName?: string) => {
    setStage('sending')
    setError(null)
    try {
      const res = await sendSmsOtp({
        phone: mobileDigits,
        purpose: 'login',
        karigar_name: ownerName || 'Shop Owner',
        language: 'English',
      })
      setOtpId(res.otp_id)
      setMaskedPhone(res.masked_phone)
      setDeliveryMode(res.delivery_mode)
      setStage('sent')
      setSentOnce(true)
      setCode('')
      setResendIn(res.cooldown_seconds || RESEND_AFTER_S)
      setExpiresIn(res.expires_in_seconds || 300)
    } catch (err) {
      setStage(sentOnce ? 'sent' : 'enter')
      setError(err instanceof Error ? err.message : 'Failed to send SMS OTP')
    }
  }, [sentOnce])

  const verify = useCallback(
    async (value: string, mobileDigits: string, onOk: () => void) => {
      if (value.length < 6) {
        setError('Enter the 6-digit code')
        return
      }
      if (!otpId) {
        setError('Please request an OTP first')
        return
      }
      setStage('verifying')
      setError(null)
      try {
        await verifySmsOtp({
          otp_id: otpId,
          phone: mobileDigits,
          code: value,
        })
        onOk()
      } catch (err) {
        setStage('sent')
        setCode('')
        setError(err instanceof Error ? err.message : 'That code is not right. Check it and try again.')
      }
    },
    [otpId],
  )

  const changeNumber = useCallback(() => {
    setStage('enter')
    setSentOnce(false)
    setOtpId(null)
    setMaskedPhone(null)
    setDeliveryMode(null)
    setCode('')
    setError(null)
    setResendIn(0)
    setExpiresIn(0)
  }, [])

  return {
    stage,
    sentOnce,
    code,
    setCode,
    error,
    setError,
    resendIn,
    expiresIn,
    maskedPhone,
    deliveryMode,
    send,
    verify,
    changeNumber,
  }
}
