export type OtpPurpose = 'gold_handover' | 'settlement' | 'login' | 'test' | 'work_record_consent'

export interface OtpStatusResponse {
  provider: string
  gateway_configured: boolean
  gateway_url_host: string
  sim_number: string
  total_verified: number
}

export interface OtpSendRequest {
  phone: string
  purpose: OtpPurpose
  karigar_name?: string
  gold_grams?: number
  language?: string
  reference_id?: string
}

export interface OtpSendResponse {
  otp_id: string
  masked_phone: string
  expires_in_seconds: number
  cooldown_seconds: number
  delivery_mode: 'android_sms_gateway' | 'console_fallback'
  gateway_message_id?: string | null
  status: string
}

export interface OtpVerifyResponse {
  verified: boolean
  verified_at: string
  verification_token: string
  purpose: string
  masked_phone: string
}

export interface OtpAuditRecord {
  otp_id: string
  masked_phone: string
  purpose: OtpPurpose | string
  karigar_name: string
  gold_grams?: number | null
  language: string
  delivery_mode: string
  gateway_message_id?: string | null
  status: 'sent' | 'verified' | 'failed' | 'expired' | string
  created_at: string
  verified_at?: string | null
  verification_token?: string | null
}

export async function fetchOtpStatus(): Promise<OtpStatusResponse> {
  const res = await fetch('/api/otp/status')
  if (!res.ok) {
    throw new Error(`Failed to fetch OTP status (${res.status})`)
  }
  return (await res.json()) as OtpStatusResponse
}

export async function sendSmsOtp(payload: OtpSendRequest): Promise<OtpSendResponse> {
  const res = await fetch('/api/otp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.detail || `Failed to send OTP (${res.status})`)
  }
  return data as OtpSendResponse
}

export async function verifySmsOtp(payload: {
  otp_id: string
  phone: string
  code: string
}): Promise<OtpVerifyResponse> {
  const res = await fetch('/api/otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.detail || `OTP verification failed (${res.status})`)
  }
  return data as OtpVerifyResponse
}

export async function fetchOtpAudit(): Promise<OtpAuditRecord[]> {
  const res = await fetch('/api/otp/audit')
  if (!res.ok) return []
  const data = (await res.json()) as { records?: OtpAuditRecord[] }
  return data.records ?? []
}
