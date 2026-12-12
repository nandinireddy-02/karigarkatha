import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Pencil,
  PhoneCall,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { OtpVerificationModal } from '../../components/OtpVerificationModal'
import { karigarLanguages, LABOUR_PER_GRAM } from '../../data/mock/demoData'
import {
  checkReturn,
  givenFor,
  isAtRisk,
  isOpen,
  monthBill,
  monthStatement,
  wastageHistory,
} from '../../data/selectors'
import { today } from '../../data/services/clock'
import { useAppStore } from '../../data/store'
import { cn } from '../../lib/cn'
import { dateTime24, grams, inr, shortDate } from '../../lib/format'
import {
  analyzeAndNotifyAutopilot,
  fetchAutopilotState,
  fetchLatestKarigarCall,
  fetchOpsAgentStatus,
  fetchOpsAudit,
  runOpsTask,
  saveWatchConfig,
  sendWhatsAppTestTemplate,
  triggerDeadlineFollowup,
  type AutopilotState,
  type LatestCallResponse,
  type OpsAgentStatus,
  type OpsAuditEntry,
  type OpsChannel,
  type OpsSmsDelivery,
} from '../../services/opsAgentApi'

type OpsTab = 'autopilot' | 'wastage' | 'settlements' | 'activity'
type CustomerUpdateType = 'progress' | 'deadline_update' | 'ready_for_pickup'

type CardDeliveryState = {
  label: string
  ok: boolean
  needs24hUnlock?: boolean
}

function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function isValidIndianPhone(raw: string): boolean {
  const digits = raw.replace(/\D+/g, '')
  if (digits.length === 10) return true
  if (digits.length === 12 && digits.startsWith('91')) return true
  if (digits.length === 11 && digits.startsWith('0')) return true
  return false
}

function formatTimeShort(d = new Date()): string {
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
}

function channelDisplay(ch: OpsChannel): string {
  if (ch === 'whatsapp') return 'WhatsApp'
  if (ch === 'both') return 'WhatsApp & SMS'
  return 'SMS'
}

/** Render WhatsApp *bold* and _italic_ inline markers cleanly inside the preview bubble. */
function renderWhatsAppFormatted(text: string) {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*[^*]+\*|_[^_]+_)/g)
    return (
      <Fragment key={lineIdx}>
        {parts.map((part, i) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={i} className="font-semibold text-ink">
                {part.slice(1, -1)}
              </strong>
            )
          }
          if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
            return (
              <em key={i} className="italic text-muted">
                {part.slice(1, -1)}
              </em>
            )
          }
          return <Fragment key={i}>{part}</Fragment>
        })}
        {lineIdx < text.split('\n').length - 1 && <br />}
      </Fragment>
    )
  })
}

function buildCustomerPreview(params: {
  customerName: string
  orderNo: string
  itemName: string
  updateType: CustomerUpdateType
  dueDate: Date
  weddingDate: Date | null
}): string {
  const cust = (params.customerName || '').trim()
  const greeting =
    !cust || ['bridal customer', 'valued customer', 'customer'].includes(cust.toLowerCase())
      ? 'Namaste 🙏,'
      : `Namaste ${cust} garu 🙏,`
  const due = shortDate(params.dueDate)
  const weddingNote = params.weddingDate ? ` (for wedding on ${shortDate(params.weddingDate)})` : ''
  if (params.updateType === 'ready_for_pickup') {
    return `✨ *KarigarKhata — Order Ready for Pickup*\n\n${greeting}\nGreat news! Our artisan has completed your *${params.itemName}* · Order *${params.orderNo}*${weddingNote}.\n\n🔨 *Current Stage:* Ready for Showroom Pickup (100% complete)\n📅 *Expected Ready:* *${due}*\n\nPlease visit our showroom at your convenience.\n\n_— Team KarigarKhata_`
  }
  if (params.updateType === 'deadline_update') {
    return `✨ *KarigarKhata — Delivery Schedule Update*\n\n${greeting}\nWe just checked in with our artisan on your *${params.itemName}* · Order *${params.orderNo}*${weddingNote}.\n\n🔨 *Current Stage:* Careful Handcrafting in Progress\n📅 *Expected Ready:* *${due}*\n\nThank you for your patience — we'll notify you as soon as it is ready.\n\n_— Team KarigarKhata_`
  }
  return `✨ *KarigarKhata — Live Craftsmanship Update*\n\n${greeting}\nWe just checked in with our artisan on your *${params.itemName}* · Order *${params.orderNo}*${weddingNote}.\n\n🔨 *Current Stage:* Crafting in Progress\n📅 *Expected Ready:* *${due}*\n\nWe'll send your next update once final finishing is complete.\n\n_— Team KarigarKhata_`
}

export function OpsAgentPage() {
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const settlements = useAppStore((s) => s.settlements)
  const savedContacts = useAppStore((s) => s.savedContacts)
  const shop = useAppStore((s) => s.shop)
  const addKarigar = useAppStore((s) => s.addKarigar)
  const createOrder = useAppStore((s) => s.createOrder)
  const addSavedContact = useAppStore((s) => s.addSavedContact)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const updateOrderCustomer = useAppStore((s) => s.updateOrderCustomer)
  const markSettlementOtpVerified = useAppStore((s) => s.markSettlementOtpVerified)

  const [status, setStatus] = useState<OpsAgentStatus | null>(null)
  const [audit, setAudit] = useState<OpsAuditEntry[]>([])
  const [activeTab, setActiveTab] = useState<OpsTab>('autopilot')
  const [busy, setBusy] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Active Order, Karigar & Channel
  const openOrders = useMemo(() => orders.filter(isOpen), [orders])
  const [selectedOrderNo, setSelectedOrderNo] = useState<string>(() => openOrders[0]?.no ?? orders[0]?.no ?? '')
  const [selectedKarigarId, setSelectedKarigarId] = useState<string>(() => karigars[0]?.id ?? '')
  const activeOrder = useMemo(
    () => orders.find((o) => o.no === selectedOrderNo) ?? openOrders[0] ?? orders[0],
    [orders, openOrders, selectedOrderNo],
  )
  const activeKarigar = useMemo(
    () => karigars.find((k) => k.id === selectedKarigarId) ?? karigars.find((k) => k.id === activeOrder?.karigarId) ?? karigars[0],
    [karigars, selectedKarigarId, activeOrder],
  )

  const [karigarPhone, setKarigarPhone] = useState<string>(activeKarigar?.phone ?? '')
  const [karigarLanguage, setKarigarLanguage] = useState<string>(activeKarigar?.language ?? 'English')
  const [customerName, setCustomerName] = useState<string>(activeOrder?.customerName ?? 'Customer')
  const [customerPhone, setCustomerPhone] = useState<string>(activeOrder?.customerPhone ?? '')
  const [customerStatus] = useState<CustomerUpdateType>('deadline_update')
  const [channel, setChannel] = useState<OpsChannel>('whatsapp')
  const [channelInitialized, setChannelInitialized] = useState<boolean>(false)
  const [liveDelivery, setLiveDelivery] = useState<boolean>(true)

  // Auto-Pilot Stepper State
  const [apStage, setApStage] = useState<'pre_deadline' | 'on_deadline'>('pre_deadline')
  const [autopilotState, setAutopilotState] = useState<AutopilotState | null>(null)
  const [latestCall, setLatestCall] = useState<LatestCallResponse | null>(null)
  const [loadingLatestCall, setLoadingLatestCall] = useState<boolean>(false)
  const [expandTranscript, setExpandTranscript] = useState<boolean>(false)
  const [addNumOpen, setAddNumOpen] = useState<boolean>(false)
  const [newNumLabel, setNewNumLabel] = useState<string>('')
  const [newNumPhone, setNewNumPhone] = useState<string>('')
  const [apEditMode, setApEditMode] = useState<boolean>(false)
  const [apEditedMsg, setApEditedMsg] = useState<string>('')
  const [autopilotNotice, setAutopilotNotice] = useState<string | null>(null)
  const [autopilotDelivery, setAutopilotDelivery] = useState<CardDeliveryState | null>(null)
  const [receiptOpen, setReceiptOpen] = useState<boolean>(false)
  const [receiptCopied, setReceiptCopied] = useState<boolean>(false)
  const apCustomerSelectRef = useRef<HTMLSelectElement>(null)

  const [karigarSaved, setKarigarSaved] = useState<boolean>(false)
  const [customerSaved, setCustomerSaved] = useState<boolean>(false)
  const [customerPhoneErr, setCustomerPhoneErr] = useState<string | null>(null)

  // Modals: + Karigar, + Order
  const [addKarigarOpen, setAddKarigarOpen] = useState<boolean>(false)
  const [newKName, setNewKName] = useState('')
  const [newKPhone, setNewKPhone] = useState('')
  const [newKLang, setNewKLang] = useState('Telugu')
  const [newKLabour, setNewKLabour] = useState(String(LABOUR_PER_GRAM))
  const [newKWastage, setNewKWastage] = useState('2.0')

  const [newOrderOpen, setNewOrderOpen] = useState<boolean>(false)
  const [newOItem, setNewOItem] = useState('')
  const [newOKarigarId, setNewOKarigarId] = useState(() => karigars[0]?.id ?? '')
  const [newOGrams, setNewOGrams] = useState('15.00')
  const [newODue, setNewODue] = useState(() => isoDate(new Date(Date.now() + 3 * 86400000)))
  const [newOWedding, setNewOWedding] = useState('')
  const [newOCustName, setNewOCustName] = useState('')
  const [newOCustPhone, setNewOCustPhone] = useState('')

  // Wastage Tab
  const [wastageOrderNo, setWastageOrderNo] = useState<string>(() => orders[0]?.no ?? '')
  const wastageOrder = useMemo(() => orders.find((o) => o.no === wastageOrderNo) ?? orders[0], [orders, wastageOrderNo])
  const wastageKarigar = useMemo(
    () => karigars.find((k) => k.id === wastageOrder?.karigarId) ?? karigars[0],
    [karigars, wastageOrder],
  )
  const [issuedGrams, setIssuedGrams] = useState<string>('24.50')
  const [pieceGrams, setPieceGrams] = useState<string>('23.60')
  const [scrapGrams, setScrapGrams] = useState<string>('0.30')
  const [agreedPct, setAgreedPct] = useState<string>('2.0')
  const [wastageDelivery, setWastageDelivery] = useState<string | null>(null)

  // Settlements Tab
  const [settleKarigarId, setSettleKarigarId] = useState<string>(() => karigars[0]?.id ?? '')
  const settleKarigar = useMemo(
    () => karigars.find((k) => k.id === settleKarigarId) ?? karigars[0],
    [karigars, settleKarigarId],
  )
  const settleStatement = useMemo(
    () => (settleKarigar ? monthStatement(ledger, orders, settleKarigar.id, today()) : null),
    [ledger, orders, settleKarigar],
  )
  const settleBill = useMemo(
    () => (settleStatement ? monthBill(settleStatement, settleKarigar) : null),
    [settleStatement, settleKarigar],
  )
  const settleRecord = useMemo(
    () =>
      settleKarigar && settleStatement
        ? settlements.find((x) => x.karigarId === settleKarigar.id && x.period === settleStatement.period)
        : undefined,
    [settlements, settleKarigar, settleStatement],
  )
  const [settleDelivery, setSettleDelivery] = useState<string | null>(null)
  const [otpModalOpen, setOtpModalOpen] = useState<boolean>(false)

  const activeOrderGrams = useMemo(
    () => (activeOrder ? givenFor(ledger, activeOrder.no) || 12.5 : 12.5),
    [ledger, activeOrder],
  )

  const autoCustomerPreview = useMemo(() => {
    if (!activeOrder) return ''
    return buildCustomerPreview({
      customerName,
      orderNo: activeOrder.no,
      itemName: activeOrder.item ?? 'Jewellery piece',
      updateType: customerStatus,
      dueDate: activeOrder.due,
      weddingDate: activeOrder.wedding,
    })
  }, [activeOrder, customerName, customerStatus])

  const runPreviewAnalysis = useCallback(
    async (
      k: typeof activeKarigar,
      ord: typeof activeOrder,
      stageOverride?: 'pre_deadline' | 'on_deadline',
      transcriptOverride?: string,
    ) => {
      if (!k || !ord) return
      const preview = await analyzeAndNotifyAutopilot({
        order_id: ord.no,
        item: ord.item ?? 'Jewellery piece',
        weight_grams: givenFor(ledger, ord.no) || 12.5,
        due_date: isoDate(ord.due),
        wedding_date: ord.wedding ? isoDate(ord.wedding) : null,
        karigar_name: k.name,
        karigar_phone: k.phone,
        karigar_language: k.language ?? 'English',
        customer_name: ord.customerName || customerName || 'Customer',
        customer_phone: ord.customerPhone || customerPhone || null,
        stage: stageOverride ?? apStage,
        channel,
        auto_send: false,
        call_transcript: transcriptOverride,
      })
      setAutopilotState(preview.state)
      setApEditedMsg(preview.analysis.customer_whatsapp_message)
      setApEditMode(false)
    },
    [ledger, customerName, customerPhone, apStage, channel],
  )

  const loadLatestCallAndPreview = useCallback(
    async (k: typeof activeKarigar, ord: typeof activeOrder) => {
      if (!k || !ord) return
      setLoadingLatestCall(true)
      setExpandTranscript(false)
      try {
        const callRes = await fetchLatestKarigarCall({
          karigar_phone: k.phone,
          karigar_name: k.name,
          order_id: ord.no,
        })
        setLatestCall(callRes)
        if (callRes.found && callRes.transcript) {
          await runPreviewAnalysis(k, ord, apStage, callRes.transcript)
        } else {
          setAutopilotState(null)
          setApEditedMsg('')
        }
        setAutopilotDelivery(null)
      } catch {
        // Non-blocking preview fetch
      } finally {
        setLoadingLatestCall(false)
      }
    },
    [runPreviewAnalysis, apStage],
  )

  useEffect(() => {
    setKarigarPhone(activeKarigar?.phone ?? '')
    setKarigarLanguage(activeKarigar?.language ?? 'English')
    if (activeKarigar && activeOrder) {
      void loadLatestCallAndPreview(activeKarigar, activeOrder)
    }
  }, [activeKarigar?.id, activeOrder?.no])

  useEffect(() => {
    if (activeOrder?.karigarId) {
      setSelectedKarigarId(activeOrder.karigarId)
    }
    setCustomerName(activeOrder?.customerName ?? savedContacts[0]?.label ?? 'Customer')
    setCustomerPhone(activeOrder?.customerPhone ?? savedContacts[0]?.phone ?? '')
    setCustomerPhoneErr(null)
    setAutopilotDelivery(null)
    setAutopilotNotice(null)
    if (activeOrder?.no) {
      void fetchAutopilotState(activeOrder.no).then((st) => {
        if (st?.latest_analysis) {
          setAutopilotState(st)
          setApEditedMsg(st.customer_whatsapp_message ?? '')
        }
      }).catch(() => {})
    }
  }, [activeOrder?.no])

  // Sync Auto-Send watch-config to backend whenever active order, recipient, channel, or auto-send changes
  useEffect(() => {
    if (!activeOrder || !activeKarigar) return
    void saveWatchConfig({
      order_id: activeOrder.no,
      item: activeOrder.item ?? 'Jewellery piece',
      weight_grams: givenFor(ledger, activeOrder.no) || 12.5,
      due_date: isoDate(activeOrder.due),
      wedding_date: activeOrder.wedding ? isoDate(activeOrder.wedding) : null,
      karigar_name: activeKarigar.name,
      karigar_phone: activeKarigar.phone ?? null,
      customer_name: customerName || activeOrder.customerName || 'Customer',
      customer_phone: customerPhone || activeOrder.customerPhone || null,
      channel,
      auto_send: liveDelivery,
      stage: apStage,
    }).catch(() => {})
  }, [
    activeOrder?.no,
    activeOrder?.item,
    activeOrder?.due,
    activeOrder?.wedding,
    activeKarigar?.id,
    activeKarigar?.name,
    activeKarigar?.phone,
    customerName,
    customerPhone,
    channel,
    liveDelivery,
    apStage,
    ledger,
  ])

  // Poll BOTH autopilot state and latest call every 3s when Auto-Send is ON
  useEffect(() => {
    if (!liveDelivery || !activeOrder?.no || activeTab !== 'autopilot') return
    const timer = window.setInterval(() => {
      void Promise.all([
        fetchAutopilotState(activeOrder.no),
        activeKarigar
          ? fetchLatestKarigarCall({
              karigar_phone: activeKarigar.phone,
              karigar_name: activeKarigar.name,
              order_id: activeOrder.no,
            })
          : Promise.resolve(null),
      ])
        .then(([st, callRes]) => {
          if (callRes && callRes.found && callRes.call_id !== latestCall?.call_id) {
            setLatestCall(callRes)
            if (!st?.latest_analysis && activeKarigar && callRes.transcript) {
              void runPreviewAnalysis(activeKarigar, activeOrder, apStage, callRes.transcript)
            }
          }
          if (!st || !st.latest_analysis) return
          const isNewDispatch =
            Boolean(st.sent_at) &&
            st.sent_at !== autopilotState?.sent_at &&
            Boolean(st.delivery?.sent)
          setAutopilotState((prev) => {
            if (prev?.updated_at === st.updated_at && prev?.sent_at === st.sent_at && prev?.last_dispatch_error === st.last_dispatch_error) {
              return prev
            }
            return st
          })
          if (isNewDispatch) {
            setApEditedMsg(st.customer_whatsapp_message ?? '')
            const sentTime = st.sent_at
              ? new Date(st.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            setAutopilotDelivery({
              ok: true,
              label: `Auto-Sent via ${channelDisplay(channel)} · ${sentTime}`,
            })
            void fetchOpsAudit().then(setAudit).catch(() => {})
          } else if (st.last_dispatch_error && !st.delivery?.sent) {
            setAutopilotDelivery({
              ok: false,
              label: st.last_dispatch_error,
              needs24hUnlock: Boolean(st.delivery?.needs_24h_unlock),
            })
          }
        })
        .catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [liveDelivery, activeOrder?.no, activeTab, autopilotState?.sent_at, channel, activeKarigar, latestCall?.call_id, apStage, runPreviewAnalysis])

  useEffect(() => {
    if (wastageOrder) {
      const g = givenFor(ledger, wastageOrder.no) || 24.5
      setIssuedGrams(g.toFixed(2))
      setPieceGrams((g * 0.965).toFixed(2))
      setScrapGrams((g * 0.015).toFixed(2))
      setAgreedPct(String(wastageOrder.wastagePct ?? 2.0))
      setWastageDelivery(null)
    }
  }, [wastageOrder?.no, ledger])

  const refreshAll = useCallback(async () => {
    try {
      const [st, au] = await Promise.all([
        fetchOpsAgentStatus(),
        fetchOpsAudit(),
      ])
      setStatus(st)
      setAudit(au)
      if (!channelInitialized) {
        const defaultCh: OpsChannel = st.whatsapp_configured ? 'whatsapp' : 'sms'
        setChannel(defaultCh)
        setLiveDelivery(st.whatsapp_configured || st.sms_gateway_configured)
        setChannelInitialized(true)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach operations service')
    }
  }, [channelInitialized])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll])

  const wastagePreviewCheck = useMemo(
    () =>
      checkReturn(
        Number(issuedGrams) || 0,
        Number(pieceGrams) || 0,
        Number(scrapGrams) || 0,
        Number(agreedPct) || 0,
      ),
    [issuedGrams, pieceGrams, scrapGrams, agreedPct],
  )

  function handleKarigarPhoneChange(val: string) {
    setKarigarPhone(val)
    if (!activeKarigar) return
    updateKarigarPhone(activeKarigar.id, val, karigarLanguage)
    setKarigarSaved(true)
    window.setTimeout(() => setKarigarSaved(false), 1600)
  }

  function handleCustomerFieldSave(nextName: string, nextPhone: string) {
    setCustomerName(nextName)
    setCustomerPhone(nextPhone)
    setCustomerPhoneErr(null)
    if (!activeOrder) return
    updateOrderCustomer(activeOrder.no, { customerName: nextName, customerPhone: nextPhone })
    setCustomerSaved(true)
    window.setTimeout(() => setCustomerSaved(false), 1600)
  }

  function toDeliveryState(del?: OpsSmsDelivery | null): CardDeliveryState {
    const timeLabel = formatTimeShort()
    if (!del) return { label: `Preview ready · ${timeLabel}`, ok: true }
    if (del.sent) {
      return {
        label: `Delivered via ${channelDisplay(channel)} · ${timeLabel}`,
        ok: true,
      }
    }
    if (del.status === 'preview') {
      return { label: `Preview ready · ${timeLabel}`, ok: true }
    }
    return {
      label: del.error || `Delivery failed · ${timeLabel}`,
      ok: false,
      needs24hUnlock: Boolean(del.needs_24h_unlock),
    }
  }

  async function handleStep3Send() {
    if (!activeOrder || !activeKarigar) return
    setErrorMsg(null)
    setCustomerPhoneErr(null)

    if (liveDelivery && !isValidIndianPhone(customerPhone)) {
      setCustomerPhoneErr('Select or add a valid 10-digit mobile number')
      apCustomerSelectRef.current?.focus()
      return
    }

    setBusy('ap-send')
    setAutopilotNotice(null)
    try {
      if (apEditMode && apEditedMsg.trim()) {
        const res = await runOpsTask('customer_work_update', {
          order_no: activeOrder.no,
          item_name: activeOrder.item ?? 'Jewellery piece',
          customer_name: customerName.trim() || 'Customer',
          customer_phone: customerPhone.trim() || null,
          channel,
          send_live: liveDelivery,
          custom_message: apEditedMsg.trim(),
        })
        setAutopilotDelivery(toDeliveryState(res.delivery as OpsSmsDelivery | undefined))
      } else {
        const res = await analyzeAndNotifyAutopilot({
          order_id: activeOrder.no,
          item: activeOrder.item ?? 'Jewellery piece',
          weight_grams: activeOrderGrams,
          due_date: isoDate(activeOrder.due),
          wedding_date: activeOrder.wedding ? isoDate(activeOrder.wedding) : null,
          karigar_name: activeKarigar.name,
          karigar_phone: karigarPhone.trim() || null,
          karigar_language: karigarLanguage,
          customer_name: customerName.trim() || 'Customer',
          customer_phone: customerPhone.trim() || null,
          shop_name: shop.name || 'KarigarKhata',
          stage: apStage,
          channel,
          auto_send: liveDelivery,
          call_transcript: latestCall?.found && latestCall.transcript ? latestCall.transcript : undefined,
        })
        setAutopilotState(res.state)
        setAutopilotDelivery(toDeliveryState(res.delivery))
      }
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send customer update')
    } finally {
      setBusy(null)
    }
  }

  async function handleAutopilotFollowupCall() {
    if (!activeOrder || !activeKarigar) return
    setErrorMsg(null)
    setBusy('ap-followup')
    setAutopilotNotice(null)
    try {
      const res = await triggerDeadlineFollowup({
        order_id: activeOrder.no,
        item: activeOrder.item ?? 'Jewellery piece',
        weight_grams: activeOrderGrams,
        due_date: isoDate(activeOrder.due),
        wedding_date: activeOrder.wedding ? isoDate(activeOrder.wedding) : null,
        karigar_name: activeKarigar.name,
        karigar_phone: karigarPhone.trim() || null,
        karigar_language: karigarLanguage,
        customer_name: customerName.trim() || 'Customer',
        customer_phone: customerPhone.trim() || null,
        shop_name: shop.name || 'KarigarKhata',
        channel,
        auto_send: liveDelivery,
        extension: '1002',
      })
      setAutopilotState(res.state)
      setApStage('on_deadline')
      setAutopilotNotice(
        res.call_initiated
          ? 'Follow-up call triggered on SIP 1002. Customer update will auto-send once the call finishes.'
          : res.call_error || 'Follow-up call could not be placed (ensure Asterisk/Telephone is connected).',
      )
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Follow-up call failed')
    } finally {
      setBusy(null)
    }
  }

  async function handleUnlockTemplate(target: 'karigar' | 'customer' | 'autopilot') {
    const phone = target === 'karigar' ? karigarPhone : customerPhone
    if (!isValidIndianPhone(phone)) return
    setBusy(`unlock-${target}`)
    try {
      const res = await sendWhatsAppTestTemplate({ phone, template_name: 'hello_world' })
      const state: CardDeliveryState = res.ok
        ? { label: `Unlock template sent · ${formatTimeShort()}`, ok: true }
        : { label: res.error || 'Template send failed', ok: false, needs24hUnlock: true }

      setAutopilotDelivery(state)
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Template send failed')
    } finally {
      setBusy(null)
    }
  }

  function handleCreateKarigar(e: React.FormEvent) {
    e.preventDefault()
    if (!newKName.trim() || !isValidIndianPhone(newKPhone)) return
    const created = addKarigar({
      name: newKName.trim(),
      phone: newKPhone.trim(),
      language: newKLang,
      channel: 'whatsapp',
      thumbEnrolled: false,
      labourPerGram: Number(newKLabour) || LABOUR_PER_GRAM,
    })
    setSelectedKarigarId(created.id)
    setNewOKarigarId(created.id)
    setNewKName('')
    setNewKPhone('')
    setAddKarigarOpen(false)
  }

  function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    if (!newOItem.trim() || !newOKarigarId) return
    const created = createOrder({
      karigarId: newOKarigarId,
      item: newOItem.trim(),
      due: new Date(`${newODue}T12:00:00`),
      wedding: newOWedding ? new Date(`${newOWedding}T12:00:00`) : null,
      weightGrams: Number(newOGrams) || 0,
      wastagePct: Number(newKWastage) || 2.0,
      customerName: newOCustName.trim() || undefined,
      customerPhone: newOCustPhone.trim() || undefined,
    })
    setSelectedOrderNo(created.no)
    setNewOItem('')
    setNewOWedding('')
    setNewOCustName('')
    setNewOCustPhone('')
    setNewOrderOpen(false)
  }

  async function handleSendWastageReceipt() {
    if (!wastageOrder || !wastageKarigar) return
    setBusy('wastage')
    setWastageDelivery(null)
    try {
      const hist = wastageHistory(ledger, orders, wastageKarigar.id, wastageOrder)
      const res = await runOpsTask('wastage_check_notify', {
        order_no: wastageOrder.no,
        karigar_name: wastageKarigar.name,
        karigar_language: wastageKarigar.language ?? 'English',
        karigar_phone: wastageKarigar.phone ?? null,
        issued_grams: Number(issuedGrams) || 0,
        piece_grams: Number(pieceGrams) || 0,
        scrap_grams: Number(scrapGrams) || 0,
        agreed_wastage_pct: Number(agreedPct) || 0,
        historical_avg_pct: hist ? Number(hist.averagePct.toFixed(2)) : null,
        channel,
        send_live: liveDelivery && Boolean(wastageKarigar.phone),
      })
      const del = res.delivery as OpsSmsDelivery | undefined
      setWastageDelivery(
        del?.sent
          ? `Delivered via ${channelDisplay(channel)} · ${formatTimeShort()}`
          : del?.error || 'Preview logged to activity',
      )
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wastage receipt failed')
    } finally {
      setBusy(null)
    }
  }

  async function handleSendSettlementSummary() {
    if (!settleKarigar || !settleStatement || !settleBill) return
    setBusy('settlement')
    setSettleDelivery(null)
    try {
      const res = await runOpsTask('settlement_draft_notify', {
        karigar_name: settleKarigar.name,
        karigar_language: settleKarigar.language ?? 'English',
        karigar_phone: settleKarigar.phone ?? null,
        period: settleStatement.period,
        opening_gold: settleStatement.opening,
        given_gold: settleStatement.given,
        returned_gold: settleStatement.returned,
        closing_gold: settleStatement.closing,
        piece_grams: settleStatement.pieceGrams,
        labour_per_gram: settleBill.rate ?? 0,
        labour_due: settleBill.labour ?? 0,
        adjustments: 0,
        net_money_due: settleBill.toPay ?? 0,
        flagged_excluded_grams: settleStatement.flaggedGrams,
        channel,
        send_live: liveDelivery && Boolean(settleKarigar.phone),
      })
      const del = res.delivery as OpsSmsDelivery | undefined
      setSettleDelivery(
        del?.sent
          ? `Delivered via ${channelDisplay(channel)} · ${formatTimeShort()}`
          : del?.error || 'Summary drafted',
      )
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Settlement summary failed')
    } finally {
      setBusy(null)
    }
  }

  const waReady = Boolean(status?.whatsapp_configured)
  const smsReady = Boolean(status?.sms_gateway_configured)
  const callInProgress = autopilotState?.stage_status === 'followup_call_in_progress'
  const analysis = autopilotState?.latest_analysis
  const hasRealCall = Boolean(latestCall?.found)
  const displayedCustomerMessage = hasRealCall
    ? (apEditMode ? apEditedMsg : autopilotState?.customer_whatsapp_message) || ''
    : ''

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6">
      {/* Single Sleek Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-0.5">
        <div className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              { id: 'autopilot', label: 'Auto-Pilot' },
              { id: 'wastage', label: 'Wastage' },
              { id: 'settlements', label: 'Settlements' },
              { id: 'activity', label: 'Activity' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative whitespace-nowrap pb-3 text-[14px] font-semibold transition-colors',
                  active ? 'text-primary' : 'text-muted hover:text-ink',
                )}
              >
                {tab.label}
                {active && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-primary" />}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-2.5">
          <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-medium text-muted">
            <span className={cn('size-2 rounded-full', waReady ? 'bg-emerald-500' : 'bg-amber-500')} />
            WhatsApp
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-medium text-muted">
            <span className={cn('size-2 rounded-full', smsReady ? 'bg-emerald-500' : 'bg-amber-500')} />
            SMS
          </span>

          <button
            type="button"
            onClick={() => setAddKarigarOpen(true)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[12px] font-semibold text-ink hover:bg-canvas"
          >
            <Plus className="size-3.5" />
            Karigar
          </button>
          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[12px] font-semibold text-on-dark hover:bg-primary-dark"
          >
            <Plus className="size-3.5" />
            Order
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-danger-border bg-danger-tint px-4 py-3 text-[13px] font-medium text-danger">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: AUTO-PILOT — Vertical One-by-One 3-Step Pipeline */}
      {activeTab === 'autopilot' && (
        <div className="relative flex flex-col gap-6 pl-0 sm:pl-5">
          {/* Subtle vertical connector line */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-6 bottom-6 left-[18px] hidden w-px bg-line sm:block"
          />

          {/* STEP 1 — Select Karigar, Order & Recipient */}
          <section className="relative rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-dark">
                1
              </span>
              <h3 className="font-heading text-[15px] font-bold text-ink">
                Select Karigar, Order &amp; Recipient
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Col 1 — Karigar */}
              <div className="flex flex-col gap-1.5">
                <div className="flex min-h-[20px] items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
                  <span>Karigar</span>
                  {karigarSaved && <span className="normal-case tracking-normal text-success">Saved</span>}
                </div>
                <select
                  aria-label="Select Karigar"
                  value={activeKarigar?.id ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value
                    setSelectedKarigarId(nextId)
                    const matchingOrder =
                      orders.find((o) => o.karigarId === nextId && isOpen(o)) ??
                      orders.find((o) => o.karigarId === nextId)
                    if (matchingOrder && matchingOrder.no !== activeOrder?.no) {
                      setSelectedOrderNo(matchingOrder.no)
                    }
                  }}
                  className="h-10 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink"
                >
                  {karigars.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} · {k.language ?? 'English'}
                    </option>
                  ))}
                </select>
                {!activeKarigar?.phone && (
                  <input
                    type="tel"
                    value={karigarPhone}
                    onChange={(e) => handleKarigarPhoneChange(e.target.value)}
                    placeholder="Add +91 mobile..."
                    className="rounded-lg border border-dashed border-line bg-canvas px-2.5 py-1 text-[12px] text-ink"
                  />
                )}
              </div>

              {/* Col 2 — Active Order */}
              <div className="flex flex-col gap-1.5">
                <div className="flex min-h-[20px] items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
                  <span>Active Order</span>
                  {activeOrder && isAtRisk(activeOrder) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-danger-tint px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-danger">
                      <AlertTriangle className="size-2.5" />
                      Wedding Risk
                    </span>
                  )}
                </div>
                <select
                  aria-label="Active Order"
                  value={activeOrder?.no ?? ''}
                  onChange={(e) => setSelectedOrderNo(e.target.value)}
                  className="h-10 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink"
                >
                  {orders.map((o) => {
                    const g = givenFor(ledger, o.no)
                    return (
                      <option key={o.no} value={o.no}>
                        {o.no} · {o.item ?? 'Order'} · {g > 0 ? `${g.toFixed(1)}g` : 'Pending'}
                      </option>
                    )
                  })}
                </select>
              </div>

              {/* Col 3 — Customer Recipient */}
              <div className="flex flex-col gap-1.5">
                <div className="flex min-h-[20px] items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
                  <span>Customer Recipient</span>
                  {customerSaved && <span className="normal-case tracking-normal text-success">Saved</span>}
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    ref={apCustomerSelectRef}
                    aria-label="Recipient Number"
                    value={customerPhone}
                    onChange={(e) => {
                      const phoneVal = e.target.value
                      const found = savedContacts.find((c) => c.phone === phoneVal)
                      handleCustomerFieldSave(found?.label ?? customerName, phoneVal)
                    }}
                    className={cn(
                      'h-10 min-w-0 flex-1 rounded-xl border bg-canvas px-3 text-[13px] font-semibold text-ink',
                      customerPhoneErr ? 'border-danger' : 'border-line',
                    )}
                  >
                    <option value="">Select recipient...</option>
                    {savedContacts.map((c) => (
                      <option key={c.id} value={c.phone}>
                        {c.label} · {c.phone}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    title="Add new recipient number"
                    onClick={() => setAddNumOpen((v) => !v)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-ink hover:bg-line"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
                {customerPhoneErr && <p className="text-[11px] font-medium text-danger">{customerPhoneErr}</p>}
              </div>
            </div>

            {addNumOpen && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas p-2.5">
                <input
                  type="text"
                  value={newNumLabel}
                  onChange={(e) => setNewNumLabel(e.target.value)}
                  placeholder="Recipient name (e.g. Nandini)"
                  className="min-w-[140px] flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] text-ink"
                />
                <input
                  type="tel"
                  value={newNumPhone}
                  onChange={(e) => setNewNumPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="min-w-[140px] flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] text-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!isValidIndianPhone(newNumPhone)) return
                    const saved = addSavedContact({
                      label: newNumLabel.trim() || 'Customer',
                      phone: newNumPhone.trim(),
                      role: 'customer',
                    })
                    handleCustomerFieldSave(saved.label, saved.phone)
                    setNewNumLabel('')
                    setNewNumPhone('')
                    setAddNumOpen(false)
                  }}
                  className="rounded-lg bg-primary px-3.5 py-1.5 text-[12px] font-semibold text-on-dark hover:bg-primary-dark"
                >
                  Save Number
                </button>
              </div>
            )}
          </section>

          {/* STEP 2 — Karigar Call & AI Analysis (Private / Internal) */}
          <section className="relative rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-dark">
                  2
                </span>
                <h3 className="font-heading text-[15px] font-bold text-ink">
                  Karigar Call &amp; AI Analysis
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div role="group" aria-label="Follow-up Stage" className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
                  {(
                    [
                      { id: 'pre_deadline', label: 'Pre-Deadline' },
                      { id: 'on_deadline', label: 'Deadline Follow-Up' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setApStage(st.id)
                        if (activeKarigar && activeOrder) {
                          void runPreviewAnalysis(
                            activeKarigar,
                            activeOrder,
                            st.id,
                            latestCall?.found && latestCall.transcript ? latestCall.transcript : undefined,
                          )
                        }
                      }}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                        apStage === st.id ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink',
                      )}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Left Sub-Panel: Latest Voice Call */}
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-canvas p-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Latest Voice Call
                    </span>
                    {loadingLatestCall ? (
                      <Loader2 className="size-3.5 animate-spin text-muted" />
                    ) : latestCall?.found ? (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                        {latestCall.timestamp ? formatTimeShort(new Date(latestCall.timestamp)) : latestCall.status}
                        {latestCall.duration_sec != null ? ` · ${latestCall.duration_sec}s` : ''}
                      </span>
                    ) : null}
                  </div>

                  {latestCall?.found ? (
                    <div>
                      <p className={cn('text-[12px] leading-relaxed text-ink', !expandTranscript && 'line-clamp-3')}>
                        &ldquo;{latestCall.transcript || latestCall.summary}&rdquo;
                      </p>
                      {(latestCall.transcript?.length ?? 0) > 130 && (
                        <button
                          type="button"
                          onClick={() => setExpandTranscript((v) => !v)}
                          className="mt-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          {expandTranscript ? 'Show less' : 'View full'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-[12px] text-muted">
                      No real call recorded yet for this Karigar. Place a call to capture an update.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleAutopilotFollowupCall()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-line/50 disabled:opacity-60"
                  >
                    {busy === 'ap-followup' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <PhoneCall className="size-3.5" />
                    )}
                    Place Follow-Up Call
                  </button>

                  {callInProgress && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <span className="size-2 animate-pulse rounded-full bg-amber-500" />
                      Call in progress...
                    </span>
                  )}
                </div>
                {autopilotNotice && <p className="text-[11px] font-medium text-muted">{autopilotNotice}</p>}
              </div>

              {/* Right Sub-Panel: Owner Insight · Private */}
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-canvas p-4">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Owner Insight · Private
                    </span>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => {
                        if (activeKarigar && activeOrder) {
                          void runPreviewAnalysis(
                            activeKarigar,
                            activeOrder,
                            apStage,
                            latestCall?.found && latestCall.transcript ? latestCall.transcript : undefined,
                          )
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                    >
                      <RefreshCw className="size-3" />
                      Re-analyze
                    </button>
                  </div>

                  {analysis ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold">
                        {analysis.completion_pct !== null && analysis.completion_pct !== undefined ? (
                          <span className="capitalize text-ink">
                            {analysis.completion_pct}% · {analysis.work_stage.replace(/_/g, ' ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold capitalize text-ink">
                            {analysis.work_stage.replace(/_/g, ' ')} · % not stated in call
                          </span>
                        )}
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px]',
                            analysis.on_track_for_deadline
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800',
                          )}
                        >
                          {analysis.on_track_for_deadline ? 'On Track' : 'Delayed'} · {analysis.expected_ready_date}
                        </span>
                      </div>
                      {analysis.completion_pct !== null && analysis.completion_pct !== undefined ? (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${Math.min(100, Math.max(5, analysis.completion_pct))}%` }}
                          />
                        </div>
                      ) : null}
                      {analysis.extracted_work_facts ? (
                        <p className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink">
                          <span className="font-semibold text-muted">Spoken in call:</span> “{analysis.extracted_work_facts}”
                        </p>
                      ) : null}
                      <p className="text-[12px] leading-relaxed text-muted">
                        {autopilotState?.owner_private_summary}
                      </p>
                      {analysis.missing_details && analysis.missing_details.length > 0 ? (
                        <p className="text-[11px] text-amber-700">
                          Not mentioned in call: {analysis.missing_details.join(', ')} — use Place Follow-Up Call to confirm.
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-[12px] text-muted">
                      Select a Karigar or click Re-analyze to inspect internal workshop status.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* STEP 3 — Customer Update & Dispatch */}
          <section className="relative rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_4px_12px_rgba(0,0,0,0.02)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-dark">
                  3
                </span>
                <h3 className="font-heading text-[15px] font-bold text-ink">Customer Message</h3>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div role="group" aria-label="Delivery Channel" className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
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

                <button
                  type="button"
                  role="switch"
                  aria-checked={liveDelivery}
                  onClick={() => setLiveDelivery((v) => !v)}
                  className="inline-flex items-center gap-2 text-[12px] font-semibold text-ink"
                >
                  <span>Auto-Send</span>
                  <span
                    className={cn(
                      'relative inline-flex h-5 w-9 items-center rounded-full transition-colors',
                      liveDelivery ? 'bg-primary' : 'bg-line-strong',
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block size-3.5 transform rounded-full bg-white transition-transform',
                        liveDelivery ? 'translate-x-4.5' : 'translate-x-1',
                      )}
                    />
                  </span>
                </button>
              </div>
            </div>

            {/* Authentic WhatsApp-Style Preview Card */}
            <div className="relative rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-emerald-800">
                  WhatsApp Preview · {customerPhone || 'No recipient selected'}
                </span>
                <div className="flex items-center gap-3">
                  {apEditMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setApEditMode(false)
                        setApEditedMsg(autopilotState?.customer_whatsapp_message || autoCustomerPreview)
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-ink"
                    >
                      <RotateCcw className="size-3" /> Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!apEditMode) {
                        setApEditedMsg(displayedCustomerMessage)
                      }
                      setApEditMode((v) => !v)
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Pencil className="size-3" />
                    {apEditMode ? 'Preview' : 'Edit'}
                  </button>
                </div>
              </div>

              {!hasRealCall ? (
                <p className="py-4 text-center text-[13px] text-muted">
                  Waiting for a real call to generate customer message...
                </p>
              ) : apEditMode ? (
                <textarea
                  rows={6}
                  value={apEditedMsg}
                  onChange={(e) => setApEditedMsg(e.target.value)}
                  className="w-full rounded-lg border border-emerald-200 bg-surface p-3 text-[13px] leading-relaxed text-ink"
                />
              ) : (
                <div className="text-[13px] leading-relaxed text-ink">
                  {renderWhatsAppFormatted(displayedCustomerMessage)}
                </div>
              )}
            </div>

            {/* Clean Footer Action Row inside Step 3 */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                {autopilotDelivery ? (
                  <div className="flex flex-col gap-2">
                    <p
                      className={cn(
                        'inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold',
                        autopilotDelivery.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-danger-tint text-danger',
                      )}
                    >
                      <Check className="size-3.5" />
                      {autopilotDelivery.label}
                    </p>
                    {autopilotDelivery.needs24hUnlock && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
                        <span>Ask recipient to reply &quot;Hi&quot; once to unlock custom messages.</span>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleUnlockTemplate('autopilot')}
                          className="rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                        >
                          Send Unlock Template
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
                    {liveDelivery ? (
                      <>
                        <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                        Auto-Send Active · Will dispatch automatically when call ends
                      </>
                    ) : (
                      <>Ready to send to {customerName || 'Customer'} via {channelDisplay(channel)}</>
                    )}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setReceiptCopied(false)
                    setReceiptOpen(true)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-4 py-2.5 text-[13px] font-semibold text-ink hover:border-primary/40 hover:bg-primary/5"
                >
                  <FileText className="size-4 text-primary" />
                  Generate Receipt
                </button>

                {!liveDelivery && (
                  <button
                    type="button"
                    disabled={busy !== null || !hasRealCall}
                    onClick={() => void handleStep3Send()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
                  >
                    {busy === 'ap-send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    Send via {channelDisplay(channel)}
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: WASTAGE */}
      {activeTab === 'wastage' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
            <h3 className="font-heading text-[16px] font-bold text-ink">Piece &amp; Scrap Return Check</h3>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
              Order
              <select
                value={wastageOrder?.no ?? ''}
                onChange={(e) => setWastageOrderNo(e.target.value)}
                className="rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
              >
                {orders.map((o) => (
                  <option key={o.no} value={o.no}>
                    {o.no} · {o.item ?? 'Job'}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Issued (g)
                <input
                  type="number"
                  step="0.01"
                  value={issuedGrams}
                  onChange={(e) => setIssuedGrams(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Piece Returned (g)
                <input
                  type="number"
                  step="0.01"
                  value={pieceGrams}
                  onChange={(e) => setPieceGrams(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Scrap Returned (g)
                <input
                  type="number"
                  step="0.01"
                  value={scrapGrams}
                  onChange={(e) => setScrapGrams(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Agreed Limit (%)
                <input
                  type="number"
                  step="0.1"
                  value={agreedPct}
                  onChange={(e) => setAgreedPct(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
                />
              </label>
            </div>
          </section>

          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-[16px] font-bold text-ink">Wastage Summary</h3>
                <span
                  className={cn(
                    'rounded-full px-3 py-1 text-[12px] font-semibold',
                    wastagePreviewCheck.clean ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
                  )}
                >
                  {wastagePreviewCheck.clean ? 'Clean' : 'Flagged'}
                </span>
              </div>
              <dl className="mt-4 flex flex-col gap-2.5 text-[14px]">
                <div className="flex justify-between">
                  <dt className="text-muted">Real Loss</dt>
                  <dd className="font-semibold tabular-nums text-ink">{wastagePreviewCheck.loss.toFixed(2)} g</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Allowed Limit</dt>
                  <dd className="font-semibold tabular-nums text-ink">{wastagePreviewCheck.allowed.toFixed(2)} g</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2.5">
                  <dt className="font-semibold text-ink">Extra Loss</dt>
                  <dd className={cn('font-bold tabular-nums', wastagePreviewCheck.extra > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                    {wastagePreviewCheck.extra.toFixed(2)} g
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSendWastageReceipt()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                <Send className="size-4" />
                Send Receipt via {channelDisplay(channel)}
              </button>
              {wastageDelivery && <p className="text-center text-[12px] font-semibold text-emerald-700">{wastageDelivery}</p>}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: SETTLEMENTS */}
      {activeTab === 'settlements' && (
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-[17px] font-bold text-ink">Month-End Settlement</h3>
              <p className="text-[13px] text-muted">{settleStatement?.period ?? 'Current Month'} statement summary</p>
            </div>
            <select
              value={settleKarigar?.id ?? ''}
              onChange={(e) => setSettleKarigarId(e.target.value)}
              className="rounded-xl border border-line bg-canvas px-3.5 py-2 text-[13px] font-semibold text-ink"
            >
              {karigars.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} ({k.language ?? 'English'})
                </option>
              ))}
            </select>
          </div>

          {settleStatement && settleBill && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-canvas text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Opening</th>
                    <th className="px-4 py-2.5">Issued</th>
                    <th className="px-4 py-2.5">Returned</th>
                    <th className="px-4 py-2.5">Closing Balance</th>
                    <th className="px-4 py-2.5">Labour Due</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-4 py-3 font-semibold tabular-nums">{grams(settleStatement.opening)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{grams(settleStatement.given)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{grams(settleStatement.returned)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{grams(settleStatement.closing)}</td>
                    <td className="px-4 py-3 font-heading text-[16px] font-bold text-primary tabular-nums">
                      {inr(settleBill.toPay)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSendSettlementSummary()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
            >
              <Send className="size-4" />
              Send Summary via {channelDisplay(channel)}
            </button>
            <button
              type="button"
              onClick={() => setOtpModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px] font-semibold text-ink hover:bg-canvas"
            >
              <ShieldCheck className="size-4 text-primary" />
              {settleRecord?.otpVerified ? 'SMS OTP Verified' : 'Verify via SMS OTP'}
            </button>
            {settleDelivery && <span className="text-[12px] font-semibold text-emerald-700">{settleDelivery}</span>}
          </div>
        </section>
      )}

      {/* TAB 5: ACTIVITY */}
      {activeTab === 'activity' && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-heading text-[16px] font-bold text-ink">Activity Log</h3>
            <button
              type="button"
              onClick={() => void refreshAll()}
              aria-label="Refresh activity"
              className="rounded-xl border border-line bg-canvas p-2 text-ink hover:bg-line"
            >
              <RefreshCw className="size-4" />
            </button>
          </div>
          {audit.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-muted">No messages sent yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {audit.slice(0, 25).map((entry) => {
                const isWa = entry.channel.includes('whatsapp')
                const isSms = entry.channel.includes('sms')
                const isAp = entry.task_type.startsWith('autopilot')
                return (
                  <li key={entry.task_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13px]">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-semibold text-muted tabular-nums">
                          {dateTime24(new Date(entry.timestamp))}
                        </span>
                        <span className="font-semibold text-ink">{entry.recipient_masked}</span>
                        <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">
                          {entry.target_role}
                        </span>
                        {isAp && (
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                            Auto-Pilot
                          </span>
                        )}
                        {isWa && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            WhatsApp
                          </span>
                        )}
                        {isSms && (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                            SMS
                          </span>
                        )}
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                            entry.status.includes('sent') || entry.status.includes('initiated')
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-canvas text-muted',
                          )}
                        >
                          {entry.status}
                        </span>
                      </div>
                      <p className="truncate text-[12px] text-muted">{entry.output_preview || entry.summary}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {/* Modal: + Add Karigar */}
      {addKarigarOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateKarigar}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-heading text-[18px] font-bold text-ink">Add Karigar</h3>
              <button type="button" onClick={() => setAddKarigarOpen(false)} className="text-muted hover:text-ink">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Full Name
                <input
                  required
                  type="text"
                  value={newKName}
                  onChange={(e) => setNewKName(e.target.value)}
                  placeholder="e.g. Suresh Das"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Mobile Number (+91)
                <input
                  required
                  type="tel"
                  value={newKPhone}
                  onChange={(e) => setNewKPhone(e.target.value)}
                  placeholder="9876543210"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                />
              </label>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Language
                  <select
                    value={newKLang}
                    onChange={(e) => setNewKLang(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-2.5 py-2 text-[13px] text-ink"
                  >
                    {karigarLanguages.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Labour (₹/g)
                  <input
                    type="number"
                    value={newKLabour}
                    onChange={(e) => setNewKLabour(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-2.5 py-2 text-[13px] text-ink"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Wastage %
                  <input
                    type="number"
                    step="0.1"
                    value={newKWastage}
                    onChange={(e) => setNewKWastage(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-2.5 py-2 text-[13px] text-ink"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddKarigarOpen(false)}
                className="rounded-xl border border-line px-4 py-2 text-[13px] font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                Save Karigar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: + New Order */}
      {newOrderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateOrder}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-heading text-[18px] font-bold text-ink">New Order</h3>
              <button type="button" onClick={() => setNewOrderOpen(false)} className="text-muted hover:text-ink">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                Karigar
                <select
                  value={newOKarigarId}
                  onChange={(e) => setNewOKarigarId(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                >
                  {karigars.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.language ?? 'English'})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Item Name
                  <input
                    required
                    type="text"
                    value={newOItem}
                    onChange={(e) => setNewOItem(e.target.value)}
                    placeholder="e.g. Bridal Necklace"
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Gold Weight (g)
                  <input
                    type="number"
                    step="0.01"
                    value={newOGrams}
                    onChange={(e) => setNewOGrams(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Due Date
                  <input
                    required
                    type="date"
                    value={newODue}
                    onChange={(e) => setNewODue(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Wedding Date (optional)
                  <input
                    type="date"
                    value={newOWedding}
                    onChange={(e) => setNewOWedding(e.target.value)}
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Customer Name
                  <input
                    type="text"
                    value={newOCustName}
                    onChange={(e) => setNewOCustName(e.target.value)}
                    placeholder="e.g. Priya"
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
                  Customer Mobile (+91)
                  <input
                    type="tel"
                    value={newOCustPhone}
                    onChange={(e) => setNewOCustPhone(e.target.value)}
                    placeholder="9876543210"
                    className="rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewOrderOpen(false)}
                className="rounded-xl border border-line px-4 py-2 text-[13px] font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                Create Order
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptOpen && activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  KarigarKhata · Verified Gold &amp; Craftsmanship Receipt
                </p>
                <h3 className="mt-1 font-heading text-[18px] font-bold text-ink">
                  Order {activeOrder.no} · {activeOrder.item ?? 'Jewellery Piece'}
                </h3>
                <p className="mt-0.5 text-[12px] text-muted">
                  Receipt #{`KK-${activeOrder.no.replace(/[^A-Za-z0-9]/g, '')}-${isoDate(today()).slice(0, 10).replace(/-/g, '')}`} · Issued {new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-canvas hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-line bg-canvas p-4 text-[13px]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Customer</p>
                <p className="mt-0.5 font-semibold text-ink">{customerName || activeOrder.customerName || 'Valued Customer'}</p>
                <p className="text-[12px] text-muted">{customerPhone || activeOrder.customerPhone || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Artisan (Karigar)</p>
                <p className="mt-0.5 font-semibold text-ink">{activeKarigar?.name ?? '—'}</p>
                <p className="text-[12px] text-muted">{activeKarigar?.language ?? 'English'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Gold Weight</p>
                <p className="mt-0.5 font-semibold text-ink">{(givenFor(ledger, activeOrder.no) || 12.5).toFixed(2)} g</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {analysis?.date_confirmed_in_call ? 'Confirmed Ready Date' : 'Scheduled Due Date'}
                </p>
                <p className="mt-0.5 font-semibold text-ink">
                  {analysis?.expected_ready_date || shortDate(activeOrder.due)}
                </p>
              </div>
              <div className="col-span-2 border-t border-line pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Work Status</p>
                <p className="mt-0.5 font-semibold capitalize text-ink">
                  {analysis
                    ? `${analysis.work_stage.replace(/_/g, ' ')}${analysis.completion_pct !== null && analysis.completion_pct !== undefined ? ` (${analysis.completion_pct}% complete)` : ''}`
                    : 'In Progress'}
                </p>
                {analysis?.customer_safe_work_summary && (
                  <p className="mt-1 text-[12px] text-muted">
                    {analysis.customer_safe_work_summary}
                  </p>
                )}
              </div>
              <div className="col-span-2 border-t border-line pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Dispatch &amp; Notification</p>
                <p className="mt-0.5 text-[12px] font-semibold text-emerald-700">
                  {autopilotDelivery?.label || (liveDelivery ? `Auto-Send Active (${channelDisplay(channel)})` : 'Manual Preview')}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const receiptNo = `KK-${activeOrder.no.replace(/[^A-Za-z0-9]/g, '')}-${isoDate(today()).slice(0, 10).replace(/-/g, '')}`
                  const goldWt = (givenFor(ledger, activeOrder.no) || 12.5).toFixed(2)
                  const stageText = analysis
                    ? `${analysis.work_stage.replace(/_/g, ' ')}${analysis.completion_pct !== null && analysis.completion_pct !== undefined ? ` (${analysis.completion_pct}% complete)` : ''}`
                    : 'In Progress'
                  const textReceipt = [
                    'KARIGARKHATA — VERIFIED GOLD & CRAFTSMANSHIP RECEIPT',
                    `Receipt No: ${receiptNo}`,
                    `Issued: ${new Date().toLocaleString()}`,
                    '----------------------------------------',
                    `Order ID: ${activeOrder.no}`,
                    `Item: ${activeOrder.item ?? 'Jewellery Piece'}`,
                    `Gold Weight: ${goldWt} g`,
                    `Customer: ${customerName || activeOrder.customerName || 'Valued Customer'} (${customerPhone || activeOrder.customerPhone || '—'})`,
                    `Karigar: ${activeKarigar?.name ?? '—'} (${activeKarigar?.language ?? 'English'})`,
                    `Work Status: ${stageText}`,
                    `${analysis?.date_confirmed_in_call ? 'Confirmed Ready' : 'Scheduled Due'}: ${analysis?.expected_ready_date || shortDate(activeOrder.due)}`,
                    `Notification: ${autopilotDelivery?.label || (liveDelivery ? 'Auto-Send Active' : 'Manual')}`,
                    '----------------------------------------',
                    'Team KarigarKhata',
                  ].join('\n')
                  void navigator.clipboard.writeText(textReceipt)
                  setReceiptCopied(true)
                  window.setTimeout(() => setReceiptCopied(false), 2000)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-[12px] font-semibold text-ink hover:bg-canvas"
              >
                {receiptCopied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {receiptCopied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const receiptNo = `KK-${activeOrder.no.replace(/[^A-Za-z0-9]/g, '')}-${isoDate(today()).slice(0, 10).replace(/-/g, '')}`
                  const goldWt = (givenFor(ledger, activeOrder.no) || 12.5).toFixed(2)
                  const stageText = analysis
                    ? `${analysis.work_stage.replace(/_/g, ' ')}${analysis.completion_pct !== null && analysis.completion_pct !== undefined ? ` (${analysis.completion_pct}% complete)` : ''}`
                    : 'In Progress'
                  const textReceipt = [
                    'KARIGARKHATA — VERIFIED GOLD & CRAFTSMANSHIP RECEIPT',
                    `Receipt No: ${receiptNo}`,
                    `Issued: ${new Date().toLocaleString()}`,
                    '----------------------------------------',
                    `Order ID: ${activeOrder.no}`,
                    `Item: ${activeOrder.item ?? 'Jewellery Piece'}`,
                    `Gold Weight: ${goldWt} g`,
                    `Customer: ${customerName || activeOrder.customerName || 'Valued Customer'} (${customerPhone || activeOrder.customerPhone || '—'})`,
                    `Karigar: ${activeKarigar?.name ?? '—'} (${activeKarigar?.language ?? 'English'})`,
                    `Work Status: ${stageText}`,
                    `${analysis?.date_confirmed_in_call ? 'Confirmed Ready' : 'Scheduled Due'}: ${analysis?.expected_ready_date || shortDate(activeOrder.due)}`,
                    `Notification: ${autopilotDelivery?.label || (liveDelivery ? 'Auto-Send Active' : 'Manual')}`,
                    '----------------------------------------',
                    'Team KarigarKhata',
                  ].join('\n')
                  const blob = new Blob([textReceipt], { type: 'text/plain;charset=utf-8' })
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `${receiptNo}.txt`
                  a.click()
                  URL.revokeObjectURL(url)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-[12px] font-semibold text-ink hover:bg-canvas"
              >
                <Download className="size-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => {
                  const receiptNo = `KK-${activeOrder.no.replace(/[^A-Za-z0-9]/g, '')}-${isoDate(today()).slice(0, 10).replace(/-/g, '')}`
                  const goldWt = (givenFor(ledger, activeOrder.no) || 12.5).toFixed(2)
                  const stageText = analysis
                    ? `${analysis.work_stage.replace(/_/g, ' ')}${analysis.completion_pct !== null && analysis.completion_pct !== undefined ? ` (${analysis.completion_pct}% complete)` : ''}`
                    : 'In Progress'
                  const win = window.open('', '_blank', 'width=640,height=720')
                  if (!win) return
                  win.document.write(`<!doctype html><html><head><title>${receiptNo}</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#1b241f;max-width:560px;margin:0 auto}h1{font-size:18px;margin:4px 0 0}p.sub{color:#5c6860;font-size:12px;margin:4px 0 20px}.tag{color:#1b5e3f;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}.box{border:1px solid #d9dfd9;border-radius:12px;padding:16px;background:#faf8f3}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #ebe8e0;font-size:13px}.row:last-child{border-bottom:none}.lbl{color:#5c6860}.val{font-weight:600;text-align:right}.ft{margin-top:20px;font-size:12px;color:#5c6860;text-align:center}</style></head><body><div class="tag">KarigarKhata · Gold &amp; Craftsmanship Receipt</div><h1>Order ${activeOrder.no} · ${activeOrder.item ?? 'Jewellery Piece'}</h1><p class="sub">Receipt #${receiptNo} · Issued ${new Date().toLocaleString()}</p><div class="box"><div class="row"><span class="lbl">Customer</span><span class="val">${customerName || activeOrder.customerName || 'Valued Customer'} (${customerPhone || activeOrder.customerPhone || '—'})</span></div><div class="row"><span class="lbl">Artisan (Karigar)</span><span class="val">${activeKarigar?.name ?? '—'}</span></div><div class="row"><span class="lbl">Gold Weight</span><span class="val">${goldWt} g</span></div><div class="row"><span class="lbl">Work Status</span><span class="val">${stageText}</span></div><div class="row"><span class="lbl">${analysis?.date_confirmed_in_call ? 'Confirmed Ready Date' : 'Scheduled Due Date'}</span><span class="val">${analysis?.expected_ready_date || shortDate(activeOrder.due)}</span></div><div class="row"><span class="lbl">Notification</span><span class="val">${autopilotDelivery?.label || (liveDelivery ? 'Auto-Send Active' : 'Manual')}</span></div></div><p class="ft">Verified by Team KarigarKhata</p></body></html>`)
                  win.document.close()
                  win.focus()
                  win.print()
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[12px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                <Printer className="size-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {settleKarigar && settleStatement && (
        <OtpVerificationModal
          open={otpModalOpen}
          onClose={() => setOtpModalOpen(false)}
          purpose="settlement"
          karigarName={settleKarigar.name}
          goldGrams={settleStatement.pieceGrams}
          language={settleKarigar.language || 'English'}
          initialPhone={settleKarigar.phone}
          referenceId={`settlement-${settleKarigar.id}-${settleStatement.period}`}
          onVerified={(res) => {
            if (!settleKarigar.phone && res.phone) {
              updateKarigarPhone(settleKarigar.id, res.phone)
            }
            markSettlementOtpVerified(settleKarigar.id, settleStatement.period, {
              otpVerifiedAt: res.verified_at,
              verificationToken: res.verification_token,
              otpMaskedPhone: res.masked_phone,
            })
          }}
        />
      )}
    </div>
  )
}
