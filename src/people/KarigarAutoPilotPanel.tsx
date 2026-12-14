import {
  AlertTriangle,
  Bot,
  Check,
  Edit3,
  Loader2,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import type { Karigar, Order } from '../data/models'
import { firstName } from '../data/selectors'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import {
  analyzeAndNotifyAutopilot,
  fetchAutopilotState,
  fetchLatestKarigarCall,
  runOpsTask,
  saveWatchConfig,
  triggerDeadlineFollowup,
  type AutopilotAnalysis,
  type AutopilotState,
  type LatestCallResponse,
  type OpsChannel,
} from '../services/opsAgentApi'

interface Props {
  karigar: Karigar
  balance: number
}

type DeliveryLike = {
  sent?: boolean
  status?: string
  error?: string | null
  masked_phone?: string
  message_id?: string | null
  needs_24h_unlock?: boolean
  whatsapp_result?: Record<string, unknown> | null
  sms_result?: Record<string, unknown> | null
}

/** Exact, user-readable reason a delivery failed (never a generic "failed"). */
function deliveryErrorText(d: DeliveryLike | null | undefined): string {
  if (!d) return 'No delivery result returned by the server — the backend may be offline.'
  const wa = d.whatsapp_result as { error?: string; error_code?: number | string } | null | undefined
  const base = d.error || wa?.error || 'Message delivery failed'
  const code = wa?.error_code ? ` [Meta code ${wa.error_code}]` : ''
  const unlock = d.needs_24h_unlock ? ' Ask the customer to message your WhatsApp number once, then retry.' : ''
  return `${base}${code}${unlock}`
}

function formatCallTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

function formatStageLabel(stage: string | undefined): string {
  if (!stage || stage === 'not_specified') return 'Not Specified'
  return stage
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/** Per-Karigar Auto-Pilot panel: reads this karigar's latest call, analyzes progress, and dispatches customer updates. */
export function KarigarAutoPilotPanel({ karigar, balance }: Props) {
  const shop = useAppStore((s) => s.shop)
  const orders = useAppStore((s) => s.orders)
  const savedContacts = useAppStore((s) => s.savedContacts)
  const addSavedContact = useAppStore((s) => s.addSavedContact)
  const updateOrderCustomer = useAppStore((s) => s.updateOrderCustomer)

  const karigarOrders = useMemo(
    () => orders.filter((o) => o.karigarId === karigar.id),
    [orders, karigar.id],
  )

  const [selectedOrderNo, setSelectedOrderNo] = useState<string>(
    () => karigarOrders.find((o) => o.status !== 'returned')?.no || karigarOrders[0]?.no || '',
  )

  useEffect(() => {
    if (!karigarOrders.some((o) => o.no === selectedOrderNo)) {
      setSelectedOrderNo(karigarOrders.find((o) => o.status !== 'returned')?.no || karigarOrders[0]?.no || '')
    }
  }, [karigarOrders, selectedOrderNo])

  const selectedOrder: Order | undefined = useMemo(
    () => karigarOrders.find((o) => o.no === selectedOrderNo) || karigarOrders[0],
    [karigarOrders, selectedOrderNo],
  )

  const orderNo = selectedOrder?.no || `KK-${karigar.id.toUpperCase()}`
  const orderItem = selectedOrder?.item || 'Custom Jewellery Work'
  const orderWeight = Number(balance.toFixed(2)) || 10
  const orderDue = selectedOrder?.due
    ? selectedOrder.due.toISOString().slice(0, 10)
    : new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10)
  const orderWedding = selectedOrder?.wedding ? selectedOrder.wedding.toISOString().slice(0, 10) : null
  const shopName = shop.name || 'KarigarKhata'

  const recipientOptions = useMemo(() => {
    const map = new Map<string, { label: string; phone: string }>()
    for (const c of savedContacts) {
      if (c.role === 'customer' || c.id === 'meta-arun') {
        const digits = c.phone.replace(/\D/g, '').slice(-10)
        if (digits.length >= 10) map.set(digits, { label: c.label, phone: c.phone })
      }
    }
    if (selectedOrder?.customerPhone) {
      const digits = selectedOrder.customerPhone.replace(/\D/g, '').slice(-10)
      if (digits.length >= 10 && !map.has(digits)) {
        map.set(digits, {
          label: selectedOrder.customerName || 'Customer',
          phone: selectedOrder.customerPhone,
        })
      }
    }
    return Array.from(map.values())
  }, [savedContacts, selectedOrder])

  const [recipientPhone, setRecipientPhone] = useState<string>(
    () => selectedOrder?.customerPhone || recipientOptions[0]?.phone || '+91 7893088895',
  )
  const activeRecipient = useMemo(() => {
    const digits = recipientPhone.replace(/\D/g, '').slice(-10)
    return (
      recipientOptions.find((r) => r.phone.replace(/\D/g, '').slice(-10) === digits) || {
        label: selectedOrder?.customerName || 'Customer',
        phone: recipientPhone,
      }
    )
  }, [recipientOptions, recipientPhone, selectedOrder])

  // The dropdown must always contain the active recipient, otherwise it shows the first option
  // while the header / backend use a different number.
  const selectOptions = useMemo(() => {
    const digits = activeRecipient.phone.replace(/\D/g, '').slice(-10)
    const has = recipientOptions.some((r) => r.phone.replace(/\D/g, '').slice(-10) === digits)
    return has ? recipientOptions : [activeRecipient, ...recipientOptions]
  }, [recipientOptions, activeRecipient])

  // Re-sync the recipient whenever the selected order (and its saved customer) changes.
  useEffect(() => {
    const next = selectedOrder?.customerPhone || recipientOptions[0]?.phone
    if (next) setRecipientPhone(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrder?.no, selectedOrder?.customerPhone])

  const [addingNumber, setAddingNumber] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newPhone, setNewPhone] = useState('')

  const [stage, setStage] = useState<'pre_deadline' | 'on_deadline'>('pre_deadline')
  const [channel, setChannel] = useState<OpsChannel>('whatsapp')
  const [autoSend, setAutoSend] = useState(true)

  const [latestCall, setLatestCall] = useState<LatestCallResponse | null>(null)
  const [loadingCall, setLoadingCall] = useState(false)
  const [showFullTranscript, setShowFullTranscript] = useState(false)

  const [analysis, setAnalysis] = useState<AutopilotAnalysis | null>(null)
  const [autopilotState, setAutopilotState] = useState<AutopilotState | null>(null)
  const [analyzing, setAnalyzing] = useState(false)

  const [messageDraft, setMessageDraft] = useState('')
  const [editingMsg, setEditingMsg] = useState(false)
  const [sending, setSending] = useState(false)
  const [callingFollowup, setCallingFollowup] = useState(false)
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null)

  const runPreviewAnalysis = async (transcriptText?: string) => {
    setAnalyzing(true)
    try {
      const res = await analyzeAndNotifyAutopilot({
        order_id: orderNo,
        item: orderItem,
        weight_grams: orderWeight,
        due_date: orderDue,
        wedding_date: orderWedding,
        karigar_name: karigar.name,
        karigar_phone: karigar.phone || null,
        karigar_language: karigar.language || 'English',
        customer_name: activeRecipient.label,
        customer_phone: activeRecipient.phone,
        shop_name: shopName,
        stage,
        channel,
        auto_send: false,
        call_transcript: transcriptText,
      })
      setAnalysis(res.analysis)
      setAutopilotState(res.state)
      if (!editingMsg) {
        setMessageDraft(res.analysis?.customer_whatsapp_message || '')
      }
    } catch (err) {
      setStatusBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to analyze call',
      })
    } finally {
      setAnalyzing(false)
    }
  }

  const refreshLatestCallAndAnalyze = async () => {
    setLoadingCall(true)
    setStatusBanner(null)
    try {
      const [callRes, stateRes] = await Promise.all([
        fetchLatestKarigarCall({
          karigar_phone: karigar.phone || null,
          karigar_name: karigar.name,
          order_id: orderNo,
        }),
        fetchAutopilotState(orderNo).catch(() => null),
      ])
      setLatestCall(callRes)
      if (stateRes) setAutopilotState(stateRes)
      if (callRes.found && callRes.transcript) {
        await runPreviewAnalysis(callRes.transcript)
      } else {
        setAnalysis(null)
        setMessageDraft('')
      }
    } catch {
      // ignore transient fetch issues
    } finally {
      setLoadingCall(false)
    }
  }

  useEffect(() => {
    void refreshLatestCallAndAnalyze()
  }, [karigar.id, orderNo, stage])

  // Sync watch-config so Auto-Send works automatically when a call completes
  useEffect(() => {
    if (!activeRecipient.phone) return
    void saveWatchConfig({
      order_id: orderNo,
      item: orderItem,
      weight_grams: orderWeight,
      due_date: orderDue,
      wedding_date: orderWedding,
      karigar_name: karigar.name,
      karigar_phone: karigar.phone || null,
      customer_name: activeRecipient.label,
      customer_phone: activeRecipient.phone,
      channel,
      auto_send: autoSend,
      stage,
    }).catch(() => undefined)
  }, [orderNo, orderItem, orderWeight, orderDue, orderWedding, karigar.name, karigar.phone, activeRecipient.label, activeRecipient.phone, channel, autoSend, stage])

  // Poll Auto-Pilot state so background Auto-Send results (success OR failure) are visible in real time.
  useEffect(() => {
    let alive = true
    const tick = () => {
      fetchAutopilotState(orderNo)
        .then((st) => {
          if (alive && st) setAutopilotState(st)
        })
        .catch(() => undefined)
    }
    const id = window.setInterval(tick, 5000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [orderNo])

  const handleSaveNewNumber = () => {
    const cleanPhone = newPhone.trim()
    if (cleanPhone.replace(/\D/g, '').length < 10) return
    const label = newLabel.trim() || 'Customer'
    const saved = addSavedContact({ label, phone: cleanPhone, role: 'customer' })
    setRecipientPhone(saved.phone)
    if (selectedOrder) {
      updateOrderCustomer(selectedOrder.no, { customerName: label, customerPhone: saved.phone })
    }
    setNewLabel('')
    setNewPhone('')
    setAddingNumber(false)
  }

  const handlePlaceFollowupCall = async () => {
    setCallingFollowup(true)
    setStatusBanner(null)
    try {
      const res = await triggerDeadlineFollowup({
        order_id: orderNo,
        item: orderItem,
        weight_grams: orderWeight,
        due_date: orderDue,
        wedding_date: orderWedding,
        karigar_name: karigar.name,
        karigar_phone: karigar.phone || null,
        karigar_language: karigar.language || 'English',
        customer_name: activeRecipient.label,
        customer_phone: activeRecipient.phone,
        shop_name: shopName,
        channel,
        auto_send: autoSend,
      })
      if (res.call_initiated) {
        setStatusBanner({
          ok: true,
          text: `Follow-up AI call started for ${firstName(karigar)}. Customer update will auto-send when Auto-Send is ON.`,
        })
      } else {
        setStatusBanner({ ok: false, text: res.call_error || 'Could not start follow-up call' })
      }
    } catch (err) {
      setStatusBanner({ ok: false, text: err instanceof Error ? err.message : 'Follow-up call failed' })
    } finally {
      setCallingFollowup(false)
    }
  }

  const handleSendCustomerUpdate = async () => {
    if (!activeRecipient.phone) {
      setStatusBanner({ ok: false, text: 'Select or add a customer phone number first.' })
      return
    }
    setSending(true)
    setStatusBanner(null)
    try {
      if (activeRecipient.phone.replace(/\D/g, '').length < 10) {
        setStatusBanner({ ok: false, text: `Invalid customer phone "${activeRecipient.phone}" — enter a valid 10-digit mobile number.` })
        return
      }
      if (messageDraft.trim()) {
        const res = await runOpsTask<{ delivery?: DeliveryLike }>(
          'customer_work_update',
          {
            order_no: orderNo,
            item_name: orderItem,
            gold_grams: orderWeight,
            due_date: orderDue,
            wedding_date: orderWedding,
            customer_name: activeRecipient.label,
            customer_phone: activeRecipient.phone,
            channel,
            send_real_sms: true,
            custom_message: messageDraft.trim(),
          },
        )
        if (res.delivery?.sent) {
          setStatusBanner({ ok: true, text: `Customer update sent to ${res.delivery.masked_phone || activeRecipient.phone}` })
        } else {
          setStatusBanner({ ok: false, text: deliveryErrorText(res.delivery) })
        }
      } else {
        const res = await analyzeAndNotifyAutopilot({
          order_id: orderNo,
          item: orderItem,
          weight_grams: orderWeight,
          due_date: orderDue,
          wedding_date: orderWedding,
          karigar_name: karigar.name,
          karigar_phone: karigar.phone || null,
          karigar_language: karigar.language || 'English',
          customer_name: activeRecipient.label,
          customer_phone: activeRecipient.phone,
          shop_name: shopName,
          stage,
          channel,
          auto_send: true,
          call_transcript: latestCall?.transcript || undefined,
        })
        setAnalysis(res.analysis)
        setAutopilotState(res.state)
        setMessageDraft(res.analysis?.customer_whatsapp_message || '')
        if (res.delivery?.sent) {
          setStatusBanner({
            ok: true,
            text: `Customer update sent via ${channel.toUpperCase()} to ${res.delivery.masked_phone || activeRecipient.phone}`,
          })
        } else {
          setStatusBanner({ ok: false, text: deliveryErrorText(res.delivery) })
        }
      }
    } catch (err) {
      setStatusBanner({ ok: false, text: err instanceof Error ? err.message : 'Failed to send customer update' })
    } finally {
      setSending(false)
    }
  }

  return (
    <section
      id="karigar-autopilot"
      className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-tint text-primary">
            <Bot className="size-4.5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Auto-Pilot · {karigar.name}
            </p>
            <h3 className="font-heading text-[16px] font-bold text-ink">
              Call-to-Customer Auto Update for {firstName(karigar)}
            </h3>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
          {(['pre_deadline', 'on_deadline'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStage(s)}
              className={cn(
                'rounded-md px-3 py-1 text-[11px] font-semibold transition-colors',
                stage === s ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
              )}
            >
              {s === 'pre_deadline' ? 'Pre-Deadline' : 'Deadline Follow-Up'}
            </button>
          ))}
        </div>
      </div>

      {/* Step 1: Order & Customer Recipient for this Karigar */}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {firstName(karigar)}&apos;s Order
          </label>
          {karigarOrders.length > 0 ? (
            <select
              value={selectedOrder?.no || ''}
              onChange={(e) => setSelectedOrderNo(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-canvas px-3 text-[13px] font-medium text-ink"
            >
              {karigarOrders.map((o) => (
                <option key={o.no} value={o.no}>
                  {o.no} · {o.item || 'Jewellery Order'} ({o.status === 'returned' ? 'Returned' : `Due ${o.due.toISOString().slice(0, 10)}`})
                </option>
              ))}
            </select>
          ) : (
            <div className="flex h-10 items-center rounded-xl border border-line bg-canvas px-3 text-[13px] text-muted">
              General Work · {grams(balance)}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            Customer Recipient
          </label>
          <div className="flex items-center gap-2">
            <select
              value={activeRecipient.phone}
              onChange={(e) => {
                setRecipientPhone(e.target.value)
                const match = selectOptions.find((r) => r.phone === e.target.value)
                if (match && selectedOrder) {
                  updateOrderCustomer(selectedOrder.no, { customerName: match.label, customerPhone: match.phone })
                }
              }}
              className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 text-[13px] font-medium text-ink"
            >
              {selectOptions.map((r) => (
                <option key={r.phone} value={r.phone}>
                  {r.label} · {r.phone}
                </option>
              ))}
            </select>
            <button
              type="button"
              title="Add customer number"
              onClick={() => setAddingNumber((v) => !v)}
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-ink hover:bg-primary/5"
            >
              {addingNumber ? <X className="size-4" /> : <Plus className="size-4" />}
            </button>
          </div>
          {addingNumber && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas p-2.5">
              <input
                type="text"
                placeholder="Customer name"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="h-8 min-w-[120px] flex-1 rounded-lg border border-line bg-surface px-2.5 text-[12px] text-ink"
              />
              <input
                type="tel"
                placeholder="+91 9876543210"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="h-8 min-w-[140px] flex-1 rounded-lg border border-line bg-surface px-2.5 text-[12px] text-ink tabular-nums"
              />
              <button
                type="button"
                onClick={handleSaveNewNumber}
                className="h-8 rounded-lg bg-primary px-3 text-[12px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                Save
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Latest Call & Owner Insight */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-line bg-canvas p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                Latest Call with {firstName(karigar)}
              </span>
              {latestCall?.found && (
                <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
                  {formatCallTime(latestCall.timestamp)} · {latestCall.duration_sec ?? 0}s
                </span>
              )}
            </div>

            {loadingCall ? (
              <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-muted">
                <Loader2 className="size-3.5 animate-spin" /> Loading latest call...
              </p>
            ) : latestCall?.found && latestCall.transcript ? (
              <div className="mt-2.5">
                <p className={cn('text-[12.5px] leading-relaxed text-ink', !showFullTranscript && 'line-clamp-3')}>
                  &ldquo;{latestCall.transcript}&rdquo;
                </p>
                {latestCall.transcript.length > 160 && (
                  <button
                    type="button"
                    onClick={() => setShowFullTranscript((v) => !v)}
                    className="mt-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    {showFullTranscript ? 'Show less' : 'View full'}
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-2.5 text-[12.5px] text-muted">
                No recorded call for {firstName(karigar)} yet. Place a call to auto-analyze and update the customer.
              </p>
            )}
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              disabled={callingFollowup}
              onClick={() => void handlePlaceFollowupCall()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-primary/5 disabled:opacity-60"
            >
              {callingFollowup ? <Loader2 className="size-3.5 animate-spin" /> : <PhoneCall className="size-3.5" />}
              Place Follow-Up Call
            </button>
            <button
              type="button"
              onClick={() => void refreshLatestCallAndAnalyze()}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[12px] font-medium text-muted hover:text-ink"
            >
              <RefreshCw className="size-3" /> Refresh
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-canvas p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Owner Insight · Private
            </span>
            <button
              type="button"
              disabled={analyzing || !latestCall?.transcript}
              onClick={() => void runPreviewAnalysis(latestCall?.transcript || undefined)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
              Re-analyze
            </button>
          </div>

          {analysis ? (
            <div className="mt-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                  {formatStageLabel(analysis.work_stage)} ·{' '}
                  {analysis.completion_pct !== null && analysis.completion_pct !== undefined
                    ? `${analysis.completion_pct}%`
                    : '% Not Stated'}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 text-[11px] font-semibold',
                    analysis.wedding_date_risk ? 'text-danger' : 'text-primary',
                  )}
                >
                  {analysis.wedding_date_risk && <AlertTriangle className="size-3" />}
                  {analysis.wedding_date_risk ? 'Wedding Risk' : 'On Track'} · {analysis.expected_ready_date}
                </span>
              </div>
              {analysis.extracted_work_facts && (
                <p className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink">
                  {analysis.extracted_work_facts}
                </p>
              )}
              <p className="text-[12px] leading-relaxed text-muted">{analysis.owner_private_summary}</p>
            </div>
          ) : (
            <p className="mt-3 text-[12px] text-muted">
              Waiting for a call transcript from {firstName(karigar)} to generate private workshop insight.
            </p>
          )}
        </div>
      </div>

      {/* Step 3: Customer Message & Auto-Send */}
      <div className="rounded-xl border border-line bg-canvas p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Customer Update · {activeRecipient.label} ({activeRecipient.phone})
            </span>
            {autopilotState?.auto_dispatched && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Auto-Dispatched
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
              {(['whatsapp', 'sms', 'both'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    channel === ch ? 'bg-primary text-on-dark' : 'text-muted hover:text-ink',
                  )}
                >
                  {ch === 'whatsapp' ? 'WhatsApp' : ch === 'sms' ? 'SMS' : 'Both'}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={autoSend}
                onChange={(e) => setAutoSend(e.target.checked)}
                className="size-3.5 accent-primary"
              />
              Auto-Send
            </label>

            <button
              type="button"
              onClick={() => setEditingMsg((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
            >
              <Edit3 className="size-3" /> {editingMsg ? 'Done' : 'Edit'}
            </button>
          </div>
        </div>

        {editingMsg ? (
          <textarea
            rows={4}
            value={messageDraft}
            onChange={(e) => setMessageDraft(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface p-3 text-[12.5px] leading-relaxed text-ink"
          />
        ) : (
          <div className="whitespace-pre-wrap rounded-xl border border-line bg-surface p-3 text-[12.5px] leading-relaxed text-ink">
            {messageDraft ||
              `No call update generated yet for ${firstName(karigar)}. Place a call or click Re-analyze once a call is recorded.`}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {autopilotState?.delivery && (
              <p
                className={cn(
                  'mb-1.5 text-[11.5px] font-medium',
                  autopilotState.delivery.sent ? 'text-emerald-700' : 'text-danger',
                )}
              >
                Last delivery ({autopilotState.auto_dispatched ? 'auto' : 'manual'}):{' '}
                {autopilotState.delivery.sent
                  ? `sent to ${autopilotState.delivery.masked_phone}${autopilotState.delivery.message_id ? ` · id ${String(autopilotState.delivery.message_id).slice(-10)}` : ''}`
                  : deliveryErrorText(autopilotState.delivery)}
              </p>
            )}
            {statusBanner && (
              <p
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold',
                  statusBanner.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-danger-tint text-danger',
                )}
              >
                {statusBanner.ok && <Check className="size-3.5" />}
                {statusBanner.text}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={sending || !latestCall?.found}
            onClick={() => void handleSendCustomerUpdate()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-50"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Send via {channel === 'both' ? 'WhatsApp & SMS' : channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}
          </button>
        </div>
      </div>
    </section>
  )
}
