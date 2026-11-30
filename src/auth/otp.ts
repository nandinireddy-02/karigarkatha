import { useCallback, useEffect, useRef, useState } from 'react'

/** Simulated OTP: no SMS is sent; this code always works. */
export const OTP_CODE = '123456'
const RESEND_AFTER_S = 30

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

/** Send → enter code → verify, with loading states, a resend timer and a wrong-code error. */
export function useOtp() {
  const [stage, setStage] = useState<OtpStage>('enter')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  /** True once a code has gone out (stays true while resending). */
  const [sentOnce, setSentOnce] = useState(false)
  const timers = useRef<number[]>([])
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  useEffect(() => {
    if (resendIn <= 0) return
    const t = window.setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [resendIn])

  const send = useCallback(() => {
    setStage('sending')
    setError(null)
    later(() => {
      setStage('sent')
      setSentOnce(true)
      setCode('')
      setResendIn(RESEND_AFTER_S)
    }, 900)
  }, [])

  const verify = useCallback(
    (value: string, onOk: () => void) => {
      if (value.length < 6) {
        setError('Enter the 6-digit code')
        return
      }
      setStage('verifying')
      setError(null)
      later(() => {
        if (value === OTP_CODE) onOk()
        else {
          setStage('sent')
          setCode('')
          setError('That code is not right. Check it and try again.')
        }
      }, 800)
    },
    [],
  )

  const changeNumber = useCallback(() => {
    setStage('enter')
    setSentOnce(false)
    setCode('')
    setError(null)
    setResendIn(0)
  }, [])

  return { stage, sentOnce, code, setCode, error, setError, resendIn, send, verify, changeNumber }
}
