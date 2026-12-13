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
  whatsapp_api_version?: string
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

export interface AutopilotAnalysis {
  work_stage: string
  completion_pct: number | null
  on_track_for_deadline: boolean
  expected_ready_date: string
  date_confirmed_in_call?: boolean
  wedding_date_risk: boolean
  extracted_work_facts?: string
  customer_safe_work_summary?: string
  missing_details?: string[]
  owner_private_summary: string
  customer_whatsapp_message: string
}

export interface AutopilotState {
  order_id: string
  stage_status: 'idle' | 'pre_deadline_sent' | 'followup_call_in_progress' | 'final_customer_update_sent' | string
  latest_stage: 'pre_deadline' | 'on_deadline' | null
  latest_analysis: AutopilotAnalysis | null
  owner_private_summary: string | null
  customer_whatsapp_message: string | null
  delivery: OpsSmsDelivery | null
  last_dispatch_error?: string | null
  call_id: string | null
  transcript_source: string | null
  auto_dispatched?: boolean
  sent_at?: string | null
  updated_at: string | null
}

export interface LatestCallResponse {
  found: boolean
  call_id: string | null
  timestamp: string | null
  karigar_name: string | null
  karigar_phone: string | null
  status: string | null
  duration_sec: number | null
  transcript: string | null
  summary: string | null
  confirmed_deadline?: string
}

export async function fetchLatestKarigarCall(params: {
  karigar_phone?: string | null
  karigar_name?: string | null
  order_id?: string | null
}): Promise<LatestCallResponse> {
  const qs = new URLSearchParams()
  if (params.karigar_phone) qs.set('karigar_phone', params.karigar_phone)
  if (params.karigar_name) qs.set('karigar_name', params.karigar_name)
  if (params.order_id) qs.set('order_id', params.order_id)
  const res = await fetch(`/api/ops-agent/autopilot/latest-call?${qs.toString()}`)
  if (!res.ok) throw new Error(`Failed to fetch latest call (${res.status})`)
  return (await res.json()) as LatestCallResponse
}

export async function fetchAutopilotState(orderId: string): Promise<AutopilotState> {
  const res = await fetch(`/api/ops-agent/autopilot/state/${encodeURIComponent(orderId)}`)
  if (!res.ok) throw new Error(`Failed to fetch autopilot state (${res.status})`)
  return (await res.json()) as AutopilotState
}

export async function analyzeAndNotifyAutopilot(payload: {
  order_id: string
  item: string
  weight_grams: number
  due_date: string
  wedding_date?: string | null
  karigar_name: string
  karigar_phone?: string | null
  karigar_language?: string
  customer_name: string
  customer_phone?: string | null
  shop_name?: string
  stage: 'pre_deadline' | 'on_deadline'
  channel: OpsChannel
  auto_send: boolean
  call_transcript?: string
}): Promise<{
  order_id: string
  stage: string
  no_call_found?: boolean
  stage_status: string
  analysis: AutopilotAnalysis
  delivery: OpsSmsDelivery
  state: AutopilotState
}> {
  const res = await fetch('/api/ops-agent/autopilot/analyze-and-notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Auto-Pilot failed (${res.status})`)
  return data
}

export async function triggerDeadlineFollowup(payload: {
  order_id: string
  item: string
  weight_grams: number
  due_date: string
  wedding_date?: string | null
  karigar_name: string
  karigar_phone?: string | null
  karigar_language?: string
  customer_name: string
  customer_phone?: string | null
  shop_name?: string
  channel: OpsChannel
  auto_send: boolean
  extension?: string
}): Promise<{
  order_id: string
  stage_status: string
  call_initiated: boolean
  call_error?: string | null
  state: AutopilotState
}> {
  const res = await fetch('/api/ops-agent/autopilot/deadline-followup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Follow-up call trigger failed (${res.status})`)
  return data
}

export async function saveWatchConfig(payload: {
  order_id: string
  item: string
  weight_grams: number
  due_date: string
  wedding_date?: string | null
  karigar_name: string
  karigar_phone?: string | null
  customer_name: string
  customer_phone?: string | null
  channel: OpsChannel
  auto_send: boolean
  stage: 'pre_deadline' | 'on_deadline'
}): Promise<{ watch_config: Record<string, unknown> }> {
  const res = await fetch('/api/ops-agent/autopilot/watch-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Failed to save watch config (${res.status})`)
  return data
}

export type AiOrderProgressItem = {
  order_id: string
  karigar_name: string
  work_stage?: string | null
  completion_pct?: number | null
  promised_deadline?: string | null
  delay_count: number
  last_call_timestamp?: string | null
  ai_verified: boolean
}

export async function fetchAiOrderProgress(): Promise<{ orders: Record<string, AiOrderProgressItem> }> {
  const res = await fetch('/api/ops-agent/order-progress')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Failed to fetch AI order progress (${res.status})`)
  return data
}

export async function sendOwnerMorningBriefing(payload: {
  owner_phone?: string | null
  orders?: Array<Record<string, unknown>>
  dry_run?: boolean
}): Promise<{
  ok: boolean
  dry_run: boolean
  sent: boolean
  message: string
  error?: string | null
  due_count: number
  wedding_risk_count: number
  rag_delay_alerts: Array<Record<string, unknown>>
}> {
  const res = await fetch('/api/ops-agent/morning-briefing/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Morning briefing failed (${res.status})`)
  return data
}

export async function generateAndSendSettlementStatement(payload: {
  karigar_name: string
  karigar_phone?: string | null
  order_id?: string
  pieces_returned: number
  gold_issued_g: number
  gold_returned_g: number
  wastage_pct: number
  pure_gold_balance_g: number
  labour_inr: number
  otp_verified_at?: string | null
  otp_id?: string | null
  send_whatsapp?: boolean
}): Promise<{
  ok: boolean
  filename: string
  pdf_url: string
  bytes: number
  delivery_mode?: 'pdf_document' | 'text_fallback' | 'pdf_only'
  media_id?: string | null
  whatsapp_sent: boolean
  whatsapp_message_id?: string | null
  whatsapp_error?: string | null
}> {
  const res = await fetch('/api/ops-agent/settlement/statement', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Settlement PDF generation failed (${res.status})`)
  return data
}

export async function fetchSignedMediaUrl(
  resourceType: 'recording' | 'statement',
  filename: string,
): Promise<{ url: string; expires_in: number }> {
  const qs = new URLSearchParams({ resource_type: resourceType, filename })
  const res = await fetch(`/api/security/signed-url?${qs.toString()}`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Signed URL request failed (${res.status})`)
  return data
}

export async function exportVaultBackupBundle(): Promise<{
  ok: boolean
  filename: string
  mime_type: string
  scope: string
  bytes: number
  encrypted_bundle: string
}> {
  const res = await fetch('/api/vault/backup-bundle', { method: 'POST' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Backup export failed (${res.status})`)
  return data
}
