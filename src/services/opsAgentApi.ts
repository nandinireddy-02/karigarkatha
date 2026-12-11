export type OpsTaskType =
  | 'karigar_deadline_reminder'
  | 'customer_work_update'
  | 'sync_deadline_notify_both'
  | 'karigar_reply_parse'
  | 'wastage_check_notify'
  | 'settlement_draft_notify'
  | 'work_record_guard'
  | 'translate_digit_safe'

export type OpsEventType =
  | 'gold_issued'
  | 'piece_returned'
  | 'job_closed'
  | 'order_status_changed'
  | 'reply_received'
  | 'daily_check'
  | 'month_end'

export type OpsChannel = 'whatsapp' | 'sms' | 'both'

export interface OpsAgentStatus {
  agent: string
  voice_coupling: string
  supported_tasks: string[]
  supported_events: string[]
  whatsapp_configured: boolean
  sms_gateway_configured: boolean
  scheduler_running: boolean
  tracked_jobs_count: number
  last_scheduler_run_at: string | null
  total_audit_entries: number
}

export interface OpsAuditEntry {
  task_id: string
  task_type: string
  event_type: string | null
  target_role: string
  recipient_masked: string
  channel: string
  status: string
  summary: string
  wedding_risk: boolean
  output_preview: string
  message_id?: string | null
  timestamp: string
}

export interface OpsSmsDelivery {
  sent: boolean
  channel?: OpsChannel
  delivery_mode: string
  status: string
  masked_phone: string
  gateway_message_id?: string | null
  message_id?: string | null
  needs_24h_unlock?: boolean
  sms_result?: Record<string, unknown> | null
  whatsapp_result?: Record<string, unknown> | null
  error?: string | null
}

export interface OpsWorkRecord {
  karigar_id: string
  karigar_name: string
  jobs_done: number
  on_time_pct: number
  avg_wastage_pct: number
  flags: number
  notes: string
  consent_granted: boolean
  consent_verified_at: string | null
  consent_token: string | null
  consent_masked_phone: string | null
  updated_at: string
}

export interface SchedulerJobInput {
  order_no: string
  karigar_id: string
  karigar_name: string
  karigar_phone?: string | null
  karigar_language?: string
  customer_name?: string | null
  customer_phone?: string | null
  item_name: string
  gold_grams: number
  due_date: string
  wedding_date?: string | null
  status: string
}

export interface SchedulerStatusResponse {
  running: boolean
  lead_days: number
  tracked_jobs_count: number
  last_run_at: string | null
  last_run_summary: {
    reference_date: string
    lead_days: number
    send_real_sms: boolean
    jobs_checked: number
    due_soon_count: number
    wedding_risk_count: number
    due_soon_alerts: Array<{
      order_no: string
      karigar_name: string
      days_until_due: number
      wedding_risk: boolean
    }>
    wedding_risk_alerts: Array<{
      order_no: string
      karigar_name: string
      due_date: string
      wedding_date: string | null
    }>
    dispatched: Array<{
      order_no: string
      delivery_status: string
      sms_preview: string
    }>
  } | null
  jobs: SchedulerJobInput[]
}

export async function fetchOpsAgentStatus(): Promise<OpsAgentStatus> {
  const res = await fetch('/api/ops-agent/status')
  if (!res.ok) throw new Error(`Failed to fetch Ops Agent status (${res.status})`)
  return (await res.json()) as OpsAgentStatus
}

export async function runOpsTask<T = Record<string, unknown>>(
  task_type: OpsTaskType,
  payload: Record<string, unknown>,
): Promise<T> {
  const res = await fetch('/api/ops-agent/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task_type, payload }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Ops task failed (${res.status})`)
  return data as T
}

export async function dispatchOpsEvent<T = Record<string, unknown>>(
  event_type: OpsEventType,
  payload: Record<string, unknown>,
): Promise<T> {
  const res = await fetch('/api/ops-agent/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_type, payload }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Ops event failed (${res.status})`)
  return data as T
}

export async function fetchOpsAudit(): Promise<OpsAuditEntry[]> {
  const res = await fetch('/api/ops-agent/audit')
  if (!res.ok) return []
  const data = (await res.json()) as { entries?: OpsAuditEntry[] }
  return data.entries ?? []
}

export async function fetchWorkRecord(karigarId: string): Promise<OpsWorkRecord | null> {
  const res = await fetch(`/api/ops-agent/work-record/${encodeURIComponent(karigarId)}`)
  if (!res.ok) return null
  const data = (await res.json()) as { record?: OpsWorkRecord }
  return data.record ?? null
}

export async function upsertWorkRecord(
  karigarId: string,
  payload: {
    karigar_name: string
    jobs_done: number
    on_time_pct: number
    avg_wastage_pct: number
    flags: number
    notes?: string
  },
): Promise<OpsWorkRecord> {
  const res = await fetch(`/api/ops-agent/work-record/${encodeURIComponent(karigarId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Failed to save work record (${res.status})`)
  return data.record as OpsWorkRecord
}

export async function grantWorkRecordConsent(
  karigarId: string,
  payload: { consent_granted: boolean; verification_token?: string; masked_phone?: string },
): Promise<OpsWorkRecord> {
  const res = await fetch(`/api/ops-agent/work-record/${encodeURIComponent(karigarId)}/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Failed to update consent (${res.status})`)
  return data.record as OpsWorkRecord
}

export async function shareWorkRecord(karigarId: string): Promise<{ share_summary: string; record: OpsWorkRecord }> {
  const res = await fetch(`/api/ops-agent/work-record/${encodeURIComponent(karigarId)}/share`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Share blocked (${res.status})`)
  return data as { share_summary: string; record: OpsWorkRecord }
}

export async function fetchSchedulerStatus(): Promise<SchedulerStatusResponse> {
  const res = await fetch('/api/ops-agent/scheduler/status')
  if (!res.ok) throw new Error(`Failed to fetch scheduler status (${res.status})`)
  return (await res.json()) as SchedulerStatusResponse
}

export async function syncSchedulerJobs(jobs: SchedulerJobInput[]): Promise<SchedulerStatusResponse> {
  const res = await fetch('/api/ops-agent/scheduler/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobs }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Failed to sync scheduler jobs (${res.status})`)
  return data as SchedulerStatusResponse
}

export async function runSchedulerNow(options?: {
  send_real_sms?: boolean
  lead_days?: number
}): Promise<NonNullable<SchedulerStatusResponse['last_run_summary']>> {
  const res = await fetch('/api/ops-agent/scheduler/run-now', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ send_real_sms: Boolean(options?.send_real_sms), lead_days: options?.lead_days }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Scheduler run failed (${res.status})`)
  return data as NonNullable<SchedulerStatusResponse['last_run_summary']>
}

export async function sendWhatsAppTestTemplate(payload: {
  phone: string
  template_name?: string
  language_code?: string
}): Promise<{
  ok: boolean
  message_id?: string | null
  error?: string | null
  needs_24h_unlock?: boolean
}> {
  const res = await fetch('/api/ops-agent/whatsapp/test-template', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: payload.phone,
      template_name: payload.template_name || 'hello_world',
      language_code: payload.language_code || 'en_US',
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `WhatsApp template failed (${res.status})`)
  return data as {
    ok: boolean
    message_id?: string | null
    error?: string | null
    needs_24h_unlock?: boolean
  }
}
