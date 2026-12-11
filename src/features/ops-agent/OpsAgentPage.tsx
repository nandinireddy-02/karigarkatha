import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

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
  fetchSchedulerStatus,
  runOpsTask,
  runSchedulerNow,
  saveWatchConfig,
  sendWhatsAppTestTemplate,
  syncSchedulerJobs,
  triggerDeadlineFollowup,
  type AutopilotState,
  type LatestCallResponse,
  type OpsAgentStatus,
  type OpsAuditEntry,
  type OpsChannel,
  type OpsSmsDelivery,
  type SchedulerStatusResponse,
} from '../../services/opsAgentApi'

type OpsTab = 'autopilot' | 'dispatch' | 'wastage' | 'settlements' | 'activity'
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

function buildKarigarPreview(params: {
  lang: string
  karigarName: string
  orderNo: string
  itemName: string
  goldGrams: number
  dueDate: Date
}): string {
  const first = (params.karigarName || 'Karigar').trim().split(/\s+/)[0]
  const g = `${params.goldGrams.toFixed(2)}g`
  const due = shortDate(params.dueDate)
  const map: Record<string, string> = {
    English: `✨ *KarigarKhata — Karigar Work Update*\n\nNamaste ${first}, order *${params.orderNo}* (${params.itemName}, ${g}) is due on *${due}*. Reply 1 if on time, or 2 with extra days needed.\n\n_— KarigarKhata Desk_`,
    Telugu: `✨ *KarigarKhata — Karigar Work Update*\n\nనమస్తే ${first} గారు, ఆర్డర్ *${params.orderNo}* (${params.itemName}, ${g}) గడువు *${due}*. సమయానికి సిద్ధమైతే 1, మరికొన్ని రోజులు కావాలంటే 2 అని రిప్లై ఇవ్వండి.\n\n_— KarigarKhata Desk_`,
    Hindi: `✨ *KarigarKhata — Karigar Work Update*\n\nनमस्ते ${first} जी, ऑर्डर *${params.orderNo}* (${params.itemName}, ${g}) की तारीख *${due}* है। समय पर हो तो 1 भेजें, या और दिन चाहिए तो 2 लिखकर भेजें।\n\n_— KarigarKhata Desk_`,
    Bengali: `✨ *KarigarKhata — Karigar Work Update*\n\nনমস্কার ${first}, অর্ডার *${params.orderNo}* (${params.itemName}, ${g}) জমার তারিখ *${due}*। ঠিক সময়ে হলে 1 লিখুন, আরও দিন লাগলে 2 লিখে জানান।\n\n_— KarigarKhata Desk_`,
    Tamil: `✨ *KarigarKhata — Karigar Work Update*\n\nவணக்கம் ${first}, ஆர்டர் *${params.orderNo}* (${params.itemName}, ${g}) கடைசி தேதி *${due}*. சரியான நேரத்தில் முடிந்தால் 1, கூடுதல் நாட்கள் தேவைப்பட்டால் 2 என பதிலளிக்கவும்.\n\n_— KarigarKhata Desk_`,
    Marathi: `✨ *KarigarKhata — Karigar Work Update*\n\nनमस्कार ${first}, ऑर्डर *${params.orderNo}* (${params.itemName}, ${g}) देण्याची तारीख *${due}* आहे. वेळेवर होणार असल्यास 1 पाठवा, किंवा जादा दिवस हवे असल्यास 2 कळवा.\n\n_— KarigarKhata Desk_`,
    Gujarati: `✨ *KarigarKhata — Karigar Work Update*\n\nનમસ્તે ${first}, ઓર્ડર *${params.orderNo}* (${params.itemName}, ${g}) ની તારીખ *${due}* છે. સમયસર હોય તો 1 મોકલો, વધુ દિવસ જોઈએ તો 2 લખીને જણાવો.\n\n_— KarigarKhata Desk_`,
    Kannada: `✨ *KarigarKhata — Karigar Work Update*\n\nನಮಸ್ಕಾರ ${first}, ಆರ್ಡರ್ *${params.orderNo}* (${params.itemName}, ${g}) ಕೊನೆಯ ದಿನಾಂಕ *${due}*. ಸಮಯಕ್ಕೆ ಸಿದ್ಧವಾದರೆ 1, ಹೆಚ್ಚುವರಿ ದಿನ ಬೇಕಾದರೆ 2 ಎಂದು ಕಳುಹಿಸಿ.\n\n_— KarigarKhata Desk_`,
  }
  return map[params.lang] ?? map.English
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
  const navigate = useNavigate()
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
  const [scheduler, setScheduler] = useState<SchedulerStatusResponse | null>(null)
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
  const [customerStatus, setCustomerStatus] = useState<CustomerUpdateType>('deadline_update')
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
  const [sampleModalOpen, setSampleModalOpen] = useState<boolean>(false)
  const [sampleTranscript, setSampleTranscript] = useState<string>(
    'Polishing is 80% done, the 42g bridal necklace will be ready tomorrow evening.',
  )
  const [apEditMode, setApEditMode] = useState<boolean>(false)
  const [apEditedMsg, setApEditedMsg] = useState<string>('')
  const [autopilotNotice, setAutopilotNotice] = useState<string | null>(null)
  const [autopilotDelivery, setAutopilotDelivery] = useState<CardDeliveryState | null>(null)
  const apCustomerSelectRef = useRef<HTMLSelectElement>(null)

  // Manual Dispatch Editable Messages
  const [karigarCustomMsg, setKarigarCustomMsg] = useState<string>('')
  const [karigarMsgEdited, setKarigarMsgEdited] = useState<boolean>(false)
  const [customerCustomMsg, setCustomerCustomMsg] = useState<string>('')
  const [customerMsgEdited, setCustomerMsgEdited] = useState<boolean>(false)

  const [karigarSaved, setKarigarSaved] = useState<boolean>(false)
  const [customerSaved, setCustomerSaved] = useState<boolean>(false)
  const [karigarPhoneErr, setKarigarPhoneErr] = useState<string | null>(null)
  const [customerPhoneErr, setCustomerPhoneErr] = useState<string | null>(null)
  const [karigarDelivery, setKarigarDelivery] = useState<CardDeliveryState | null>(null)
  const [customerDelivery, setCustomerDelivery] = useState<CardDeliveryState | null>(null)
  const [copiedWa, setCopiedWa] = useState<boolean>(false)

  const karigarPhoneRef = useRef<HTMLInputElement>(null)
  const customerPhoneRef = useRef<HTMLInputElement>(null)

  // Collapsible Due-Date Check & Reply Tester
  const [toolsOpen, setToolsOpen] = useState<boolean>(false)
  const [replyInput, setReplyInput] = useState<string>('2 days more')
  const [replyResult, setReplyResult] = useState<Record<string, unknown> | null>(null)
  const [schedulerRunResult, setSchedulerRunResult] = useState<SchedulerStatusResponse['last_run_summary']>(null)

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

  const autoKarigarPreview = useMemo(() => {
    if (!activeOrder || !activeKarigar) return ''
    return buildKarigarPreview({
      lang: karigarLanguage,
      karigarName: activeKarigar.name,
      orderNo: activeOrder.no,
      itemName: activeOrder.item ?? 'Jewellery piece',
      goldGrams: activeOrderGrams,
      dueDate: activeOrder.due,
    })
  }, [activeOrder, activeKarigar, karigarLanguage, activeOrderGrams])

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
        await runPreviewAnalysis(
          k,
          ord,
          apStage,
          callRes.found && callRes.transcript ? callRes.transcript : undefined,
        )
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
    setKarigarPhoneErr(null)
    setKarigarDelivery(null)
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
    setCustomerDelivery(null)
    setAutopilotDelivery(null)
    setAutopilotNotice(null)
    setKarigarMsgEdited(false)
    setCustomerMsgEdited(false)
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

  // Poll autopilot state every 4s when Auto-Send is ON so completed calls auto-refresh Step 2 & Step 3
  useEffect(() => {
    if (!liveDelivery || !activeOrder?.no || activeTab !== 'autopilot') return
    const timer = window.setInterval(() => {
      void fetchAutopilotState(activeOrder.no)
        .then((st) => {
          if (!st || !st.latest_analysis) return
          const isNewDispatch =
            Boolean(st.sent_at) &&
            st.sent_at !== autopilotState?.sent_at &&
            Boolean(st.delivery?.sent)
          setAutopilotState((prev) => {
            if (prev?.updated_at === st.updated_at && prev?.sent_at === st.sent_at) return prev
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
            if (activeKarigar) {
              void fetchLatestKarigarCall({
                karigar_phone: activeKarigar.phone,
                karigar_name: activeKarigar.name,
                order_id: activeOrder.no,
              })
                .then(setLatestCall)
                .catch(() => {})
            }
            void fetchOpsAudit().then(setAudit).catch(() => {})
          }
        })
        .catch(() => {})
    }, 4000)
    return () => window.clearInterval(timer)
  }, [liveDelivery, activeOrder?.no, activeTab, autopilotState?.sent_at, channel, activeKarigar])

  useEffect(() => {
    if (!karigarMsgEdited) setKarigarCustomMsg(autoKarigarPreview)
  }, [autoKarigarPreview, karigarMsgEdited])

  useEffect(() => {
    if (!customerMsgEdited) setCustomerCustomMsg(autoCustomerPreview)
  }, [autoCustomerPreview, customerMsgEdited])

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
      const [st, au, sc] = await Promise.all([
        fetchOpsAgentStatus(),
        fetchOpsAudit(),
        fetchSchedulerStatus(),
      ])
      setStatus(st)
      setAudit(au)
      setScheduler(sc)
      if (!channelInitialized) {
        const defaultCh: OpsChannel = st.whatsapp_configured ? 'whatsapp' : 'sms'
        setChannel(defaultCh)
        setLiveDelivery(st.whatsapp_configured || st.sms_gateway_configured)
        setChannelInitialized(true)
      }
      if (sc.last_run_summary) setSchedulerRunResult(sc.last_run_summary)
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
    setKarigarPhoneErr(null)
    if (!activeKarigar) return
    updateKarigarPhone(activeKarigar.id, val, karigarLanguage)
    setKarigarSaved(true)
    window.setTimeout(() => setKarigarSaved(false), 1600)
  }

  function handleKarigarLanguageChange(nextLang: string) {
    setKarigarLanguage(nextLang)
    if (!activeKarigar) return
    updateKarigarPhone(activeKarigar.id, karigarPhone, nextLang)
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

  async function handleSend(mode: 'karigar' | 'customer' | 'both') {
    if (!activeOrder || !activeKarigar) return
    setErrorMsg(null)
    setKarigarPhoneErr(null)
    setCustomerPhoneErr(null)

    const needKarigar = mode === 'karigar' || mode === 'both'
    const needCustomer = mode === 'customer' || mode === 'both'

    if (liveDelivery) {
      if (needKarigar && !isValidIndianPhone(karigarPhone)) {
        setKarigarPhoneErr('Enter a valid 10-digit mobile number')
        karigarPhoneRef.current?.focus()
        return
      }
      if (needCustomer && !isValidIndianPhone(customerPhone)) {
        setCustomerPhoneErr('Enter a valid 10-digit mobile number')
        customerPhoneRef.current?.focus()
        return
      }
    }

    setBusy(mode)
    try {
      const taskMap = {
        both: 'sync_deadline_notify_both',
        karigar: 'karigar_deadline_reminder',
        customer: 'customer_work_update',
      } as const

      const res = await runOpsTask(taskMap[mode], {
        order_no: activeOrder.no,
        item_name: activeOrder.item ?? 'Jewellery piece',
        gold_grams: activeOrderGrams,
        due_date: isoDate(activeOrder.due),
        wedding_date: activeOrder.wedding ? isoDate(activeOrder.wedding) : null,
        karigar_name: activeKarigar.name,
        karigar_phone: karigarPhone.trim() || null,
        karigar_language: karigarLanguage,
        customer_name: customerName.trim() || 'Customer',
        customer_phone: customerPhone.trim() || null,
        shop_name: shop.name || 'KarigarKhata',
        update_type: customerStatus,
        channel,
        send_live: liveDelivery,
        ...(mode === 'karigar' && karigarMsgEdited ? { custom_message: karigarCustomMsg } : {}),
        ...(mode === 'customer' && customerMsgEdited ? { custom_message: customerCustomMsg } : {}),
        ...(mode === 'both' && karigarMsgEdited ? { karigar_custom_message: karigarCustomMsg } : {}),
        ...(mode === 'both' && customerMsgEdited ? { customer_custom_message: customerCustomMsg } : {}),
      })

      if (mode === 'both') {
        const kDel = (res.karigar_notification as { delivery?: OpsSmsDelivery })?.delivery
        const cDel = (res.customer_notification as { delivery?: OpsSmsDelivery })?.delivery
        setKarigarDelivery(toDeliveryState(kDel))
        setCustomerDelivery(toDeliveryState(cDel))
      } else if (mode === 'karigar') {
        setKarigarDelivery(toDeliveryState(res.delivery as OpsSmsDelivery | undefined))
      } else {
        setCustomerDelivery(toDeliveryState(res.delivery as OpsSmsDelivery | undefined))
      }

      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send notification')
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

      if (target === 'karigar') setKarigarDelivery(state)
      else if (target === 'customer') setCustomerDelivery(state)
      else setAutopilotDelivery(state)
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

  async function handleRunDueCheck() {
    setBusy('scheduler')
    setErrorMsg(null)
    try {
      const jobs = orders.map((o) => {
        const k = karigars.find((x) => x.id === o.karigarId)
        return {
          order_no: o.no,
          karigar_id: o.karigarId,
          karigar_name: k?.name ?? 'Karigar',
          karigar_phone: k?.phone ?? null,
          karigar_language: k?.language ?? 'English',
          customer_name: o.customerName ?? null,
          customer_phone: o.customerPhone ?? null,
          item_name: o.item ?? 'Jewellery piece',
          gold_grams: givenFor(ledger, o.no),
          due_date: isoDate(o.due),
          wedding_date: o.wedding ? isoDate(o.wedding) : null,
          status: o.status,
        }
      })
      await syncSchedulerJobs(jobs)
      const summary = await runSchedulerNow({ send_real_sms: liveDelivery && channel !== 'whatsapp', lead_days: 3 })
      setSchedulerRunResult(summary)
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Due-date check failed')
    } finally {
      setBusy(null)
    }
  }

  async function handleParseReply() {
    if (!activeOrder) return
    setBusy('reply')
    try {
      const res = await runOpsTask('karigar_reply_parse', {
        order_no: activeOrder.no,
        reply_text: replyInput,
        due_date: isoDate(activeOrder.due),
        wedding_date: activeOrder.wedding ? isoDate(activeOrder.wedding) : null,
      })
      setReplyResult(res)
      await refreshAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not parse reply')
    } finally {
      setBusy(null)
    }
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
  const displayedCustomerMessage =
    (apEditMode ? apEditedMsg : autopilotState?.customer_whatsapp_message) ||
    autoCustomerPreview

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6">
      {/* Single Sleek Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-0.5">
        <div className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              { id: 'autopilot', label: 'Auto-Pilot' },
              { id: 'dispatch', label: 'Manual Dispatch' },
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
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-canvas"
          >
            <Plus className="size-3.5" />
            Karigar
          </button>
          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[12px] font-semibold text-on-dark hover:bg-primary-dark"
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
          <section className="relative rounded-2xl border border-line bg-surface p-5">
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
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Karigar</span>
                  {karigarSaved && <span className="text-success">Saved</span>}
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
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Active Order</span>
                  {activeOrder && isAtRisk(activeOrder) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-danger-tint px-2 py-0.5 text-[10px] font-bold text-danger">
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
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Customer Recipient</span>
                  {customerSaved && <span className="text-success">Saved</span>}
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
          <section className="relative rounded-2xl border border-line bg-surface p-5">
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

                <button
                  type="button"
                  onClick={() => setSampleModalOpen(true)}
                  className="text-[12px] font-semibold text-primary hover:underline"
                >
                  Use sample transcript
                </button>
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
                      No recorded call yet for {activeKarigar?.name}. Place a follow-up call or test with a sample transcript.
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
          <section className="relative rounded-2xl border border-line bg-surface p-5">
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

              {apEditMode ? (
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

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleStep3Send()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
              >
                {busy === 'ap-send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Send via {channelDisplay(channel)}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: MANUAL DISPATCH */}
      {activeTab === 'dispatch' && (
        <div className="flex flex-col gap-5">
          {/* Compact Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Active Order"
                value={activeOrder?.no ?? ''}
                onChange={(e) => setSelectedOrderNo(e.target.value)}
                className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[13px] font-semibold text-ink"
              >
                {orders.map((o) => {
                  const g = givenFor(ledger, o.no)
                  return (
                    <option key={o.no} value={o.no}>
                      {o.no} · {o.item ?? 'Order'} · {g > 0 ? `${g.toFixed(1)}g` : 'Pending'} · Due {shortDate(o.due)}
                    </option>
                  )
                })}
              </select>
              {activeOrder && isAtRisk(activeOrder) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-danger-tint px-2.5 py-0.5 text-[11px] font-semibold text-danger">
                  <AlertTriangle className="size-3" />
                  Wedding Risk
                </span>
              )}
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
                <span>Live Delivery</span>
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

          <div className="grid gap-5 md:grid-cols-2">
            {/* Left Card: Karigar */}
            <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Karigar</p>
                  <h3 className="font-heading text-[17px] font-bold text-ink">{activeKarigar?.name ?? 'Select Order'}</h3>
                </div>
                <select
                  aria-label="Karigar Language"
                  value={karigarLanguage}
                  onChange={(e) => handleKarigarLanguageChange(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[12px] font-semibold text-ink"
                >
                  {karigarLanguages.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Mobile Number</span>
                  {karigarSaved && <span className="text-success">Saved</span>}
                </div>
                <input
                  ref={karigarPhoneRef}
                  type="tel"
                  value={karigarPhone}
                  onChange={(e) => handleKarigarPhoneChange(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={cn(
                    'rounded-xl border bg-canvas px-3.5 py-2 text-[13px] text-ink',
                    karigarPhoneErr ? 'border-danger' : 'border-line',
                  )}
                />
                {karigarPhoneErr && <p className="text-[12px] font-medium text-danger">{karigarPhoneErr}</p>}
              </div>

              <div className="flex flex-1 flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span>Message (Editable)</span>
                  {karigarMsgEdited && (
                    <button
                      type="button"
                      onClick={() => setKarigarMsgEdited(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold normal-case text-primary hover:underline"
                    >
                      <RotateCcw className="size-3" /> Reset
                    </button>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={karigarCustomMsg}
                  onChange={(e) => {
                    setKarigarCustomMsg(e.target.value)
                    setKarigarMsgEdited(true)
                  }}
                  className="w-full flex-1 rounded-xl border border-line bg-canvas p-3 text-[13px] leading-relaxed text-ink"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSend('karigar')}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
                >
                  {busy === 'karigar' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send to Karigar
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/voice-ai')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink hover:bg-canvas"
                >
                  <PhoneCall className="size-4" />
                  Call
                </button>
              </div>

              {karigarDelivery && (
                <div className="flex flex-col gap-2">
                  <p
                    className={cn(
                      'inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold',
                      karigarDelivery.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-danger-tint text-danger',
                    )}
                  >
                    <Check className="size-3.5" />
                    {karigarDelivery.label}
                  </p>
                  {karigarDelivery.needs24hUnlock && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
                      <span>Ask recipient to reply &quot;Hi&quot; once to unlock custom messages.</span>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleUnlockTemplate('karigar')}
                        className="rounded-lg bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800"
                      >
                        Send Unlock Template
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Right Card: Customer */}
            <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Customer</p>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => handleCustomerFieldSave(e.target.value, customerPhone)}
                    placeholder="Customer Name"
                    className="mt-0.5 w-full rounded-lg border border-transparent bg-transparent font-heading text-[17px] font-bold text-ink hover:border-line focus:border-line focus:bg-canvas focus:px-2 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Order Status"
                  value={customerStatus}
                  onChange={(e) => setCustomerStatus(e.target.value as CustomerUpdateType)}
                  className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[12px] font-semibold text-ink"
                >
                  <option value="progress">Crafting</option>
                  <option value="deadline_update">Deadline Updated</option>
                  <option value="ready_for_pickup">Ready for Pickup</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Mobile Number</span>
                  {customerSaved && <span className="text-success">Saved</span>}
                </div>
                <input
                  ref={customerPhoneRef}
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => handleCustomerFieldSave(customerName, e.target.value)}
                  placeholder="+91 98765 43210"
                  className={cn(
                    'rounded-xl border bg-canvas px-3.5 py-2 text-[13px] text-ink',
                    customerPhoneErr ? 'border-danger' : 'border-line',
                  )}
                />
                {customerPhoneErr && <p className="text-[12px] font-medium text-danger">{customerPhoneErr}</p>}
              </div>

              <div className="flex flex-1 flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span>Message (Editable)</span>
                  {customerMsgEdited && (
                    <button
                      type="button"
                      onClick={() => setCustomerMsgEdited(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold normal-case text-primary hover:underline"
                    >
                      <RotateCcw className="size-3" /> Reset
                    </button>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={customerCustomMsg}
                  onChange={(e) => {
                    setCustomerCustomMsg(e.target.value)
                    setCustomerMsgEdited(true)
                  }}
                  className="w-full flex-1 rounded-xl border border-line bg-canvas p-3 text-[13px] leading-relaxed text-ink"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSend('customer')}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
                >
                  {busy === 'customer' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send to Customer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(customerCustomMsg)
                    setCopiedWa(true)
                    window.setTimeout(() => setCopiedWa(false), 1600)
                  }}
                  title="Copy message"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink hover:bg-canvas"
                >
                  {copiedWa ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                  {copiedWa ? 'Copied' : 'Copy'}
                </button>
              </div>

              {customerDelivery && (
                <div className="flex flex-col gap-2">
                  <p
                    className={cn(
                      'inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold',
                      customerDelivery.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-danger-tint text-danger',
                    )}
                  >
                    <Check className="size-3.5" />
                    {customerDelivery.label}
                  </p>
                  {customerDelivery.needs24hUnlock && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
                      <span>Ask recipient to reply &quot;Hi&quot; once to unlock custom messages.</span>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleUnlockTemplate('customer')}
                        className="rounded-lg bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800"
                      >
                        Send Unlock Template
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSend('both')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-[14px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
            >
              {busy === 'both' ? <Loader2 className="size-4 animate-spin" /> : <Users className="size-4" />}
              Notify Both via {channelDisplay(channel)}
            </button>
          </div>

          {/* Collapsible Due-Date Check & Reply Tester */}
          <div className="rounded-2xl border border-line bg-surface">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-[13px] font-semibold text-ink"
            >
              <span>Due-Date Check &amp; Reply Tester</span>
              <ChevronDown className={cn('size-4 text-muted transition-transform', toolsOpen && 'rotate-180')} />
            </button>

            {toolsOpen && (
              <div className="grid gap-5 border-t border-line p-5 md:grid-cols-2">
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[13px] font-semibold text-ink">Due-Date Check</p>
                      <p className="text-[12px] text-muted">
                        Checks orders due within {scheduler?.lead_days ?? 3} days
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleRunDueCheck()}
                      className="rounded-xl bg-ink px-3.5 py-2 text-[12px] font-semibold text-on-dark hover:opacity-90"
                    >
                      {busy === 'scheduler' ? 'Checking...' : 'Run Due-Date Check'}
                    </button>
                  </div>
                  {schedulerRunResult && (
                    <p className="rounded-xl bg-canvas px-3 py-2 text-[12px] text-ink">
                      Checked {schedulerRunResult.jobs_checked} orders · {schedulerRunResult.due_soon_count} due soon ·{' '}
                      {schedulerRunResult.wedding_risk_count} wedding risk(s)
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2.5">
                  <p className="text-[13px] font-semibold text-ink">Karigar Reply Tester</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyInput}
                      onChange={(e) => setReplyInput(e.target.value)}
                      placeholder='e.g. "2 days more" or "1"'
                      className="flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-[13px] text-ink"
                    />
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleParseReply()}
                      className="rounded-xl border border-line bg-surface px-3.5 py-2 text-[12px] font-semibold text-ink hover:bg-canvas"
                    >
                      Test Reply
                    </button>
                  </div>
                  {replyResult && (
                    <p className="rounded-xl bg-canvas px-3 py-2 text-[12px] text-ink">
                      Expected: <b>{String(replyResult.expected_date_formatted)}</b>
                      {Boolean(replyResult.wedding_date_risk) && (
                        <span className="ml-2 font-semibold text-danger">· {String(replyResult.owner_warning)}</span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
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

      {/* Modal: Sample Call Transcript */}
      {sampleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-heading text-[17px] font-bold text-ink">Test with Sample Call Transcript</h3>
              <button type="button" onClick={() => setSampleModalOpen(false)} className="text-muted hover:text-ink">
                <X className="size-5" />
              </button>
            </div>
            <div className="mb-3 flex flex-wrap gap-2">
              {[
                'Polishing 80% done, 42g necklace ready tomorrow evening.',
                'Stone supplier delayed, Karigar had a family excuse, need 2 extra days.',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSampleTranscript(preset)}
                  className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] text-ink hover:bg-line"
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={sampleTranscript}
              onChange={(e) => setSampleTranscript(e.target.value)}
              className="w-full rounded-xl border border-line bg-canvas p-3 text-[13px] text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSampleModalOpen(false)}
                className="rounded-xl border border-line px-4 py-2 text-[13px] font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  if (!activeKarigar || !activeOrder) return
                  setSampleModalOpen(false)
                  setLatestCall({
                    found: true,
                    call_id: 'sample-transcript',
                    timestamp: new Date().toISOString(),
                    karigar_name: activeKarigar.name,
                    karigar_phone: activeKarigar.phone,
                    status: 'Sample',
                    duration_sec: 30,
                    transcript: sampleTranscript,
                    summary: sampleTranscript,
                  })
                  await runPreviewAnalysis(activeKarigar, activeOrder, apStage, sampleTranscript)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
              >
                <Sparkles className="size-4" />
                Analyze Sample
              </button>
            </div>
          </div>
        </div>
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
