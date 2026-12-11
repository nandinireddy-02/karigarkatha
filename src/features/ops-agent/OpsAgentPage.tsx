import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  fetchOpsAgentStatus,
  fetchOpsAudit,
  fetchSchedulerStatus,
  runOpsTask,
  runSchedulerNow,
  sendWhatsAppTestTemplate,
  syncSchedulerJobs,
  type OpsAgentStatus,
  type OpsAuditEntry,
  type OpsChannel,
  type OpsSmsDelivery,
  type SchedulerStatusResponse,
} from '../../services/opsAgentApi'

type OpsTab = 'dispatch' | 'wastage' | 'settlements' | 'activity'
type CustomerUpdateType = 'progress' | 'deadline_update' | 'ready_for_pickup'

type CardDeliveryState = {
  label: string
  ok: boolean
  needs24hUnlock?: boolean
  unlockSent?: boolean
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
  if (ch === 'both') return 'WhatsApp + SMS'
  return 'SMS'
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
    English: `KarigarKhata: Namaste ${first}, order ${params.orderNo} (${params.itemName}, ${g}) is due on ${due}. Reply 1 if on time, or 2 with extra days needed.`,
    Telugu: `KarigarKhata: నమస్తే ${first} గారు, ఆర్డర్ ${params.orderNo} (${params.itemName}, ${g}) గడువు ${due}. సమయానికి సిద్ధమైతే 1, మరికొన్ని రోజులు కావాలంటే 2 అని రిప్లై ఇవ్వండి.`,
    Hindi: `KarigarKhata: नमस्ते ${first} जी, ऑर्डर ${params.orderNo} (${params.itemName}, ${g}) की तारीख ${due} है। समय पर हो तो 1 भेजें, या और दिन चाहिए तो 2 लिखकर भेजें।`,
    Bengali: `KarigarKhata: নমস্কার ${first}, অর্ডার ${params.orderNo} (${params.itemName}, ${g}) জমার তারিখ ${due}। ঠিক সময়ে হলে 1 লিখুন, আরও দিন লাগলে 2 লিখে জানান।`,
    Tamil: `KarigarKhata: வணக்கம் ${first}, ஆர்டர் ${params.orderNo} (${params.itemName}, ${g}) கடைசி தேதி ${due}. சரியான நேரத்தில் முடிந்தால் 1, கூடுதல் நாட்கள் தேவைப்பட்டால் 2 என பதிலளிக்கவும்.`,
    Marathi: `KarigarKhata: नमस्कार ${first}, ऑर्डर ${params.orderNo} (${params.itemName}, ${g}) देण्याची तारीख ${due} आहे. वेळेवर होणार असल्यास 1 पाठवा, किंवा जादा दिवस हवे असल्यास 2 कळवा.`,
    Gujarati: `KarigarKhata: નમસ્તે ${first}, ઓર્ડર ${params.orderNo} (${params.itemName}, ${g}) ની તારીખ ${due} છે. સમયસર હોય તો 1 મોકલો, વધુ દિવસ જોઈએ તો 2 લખીને જણાવો.`,
    Kannada: `KarigarKhata: ನಮಸ್ಕಾರ ${first}, ಆರ್ಡರ್ ${params.orderNo} (${params.itemName}, ${g}) ಕೊನೆಯ ದಿನಾಂಕ ${due}. ಸಮಯಕ್ಕೆ ಸಿದ್ಧವಾದರೆ 1, ಹೆಚ್ಚುವರಿ ದಿನ ಬೇಕಾದರೆ 2 ಎಂದು ಕಳುಹಿಸಿ.`,
  }
  return map[params.lang] ?? map.English
}

function buildCustomerPreview(params: {
  shopName: string
  customerName: string
  orderNo: string
  itemName: string
  updateType: CustomerUpdateType
  dueDate: Date
  weddingDate: Date | null
}): string {
  const cust = (params.customerName || 'Valued Customer').trim()
  const due = shortDate(params.dueDate)
  const weddingNote = params.weddingDate ? ` (for wedding on ${shortDate(params.weddingDate)})` : ''
  if (params.updateType === 'ready_for_pickup') {
    return `${params.shopName} via KarigarKhata: Namaste ${cust}, your ${params.itemName} (Order ${params.orderNo})${weddingNote} is ready for pickup! Please visit the shop at your convenience.`
  }
  if (params.updateType === 'deadline_update') {
    return `${params.shopName} via KarigarKhata: Namaste ${cust}, your ${params.itemName} (Order ${params.orderNo})${weddingNote} is being crafted. Updated expected ready date: ${due}.`
  }
  return `${params.shopName} via KarigarKhata: Namaste ${cust}, your ${params.itemName} (Order ${params.orderNo})${weddingNote} is in progress. Expected ready date: ${due}.`
}

export function OpsAgentPage() {
  const navigate = useNavigate()
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const settlements = useAppStore((s) => s.settlements)
  const shop = useAppStore((s) => s.shop)
  const addKarigar = useAppStore((s) => s.addKarigar)
  const createOrder = useAppStore((s) => s.createOrder)
  const updateKarigarPhone = useAppStore((s) => s.updateKarigarPhone)
  const updateOrderCustomer = useAppStore((s) => s.updateOrderCustomer)
  const markSettlementOtpVerified = useAppStore((s) => s.markSettlementOtpVerified)

  const [status, setStatus] = useState<OpsAgentStatus | null>(null)
  const [audit, setAudit] = useState<OpsAuditEntry[]>([])
  const [scheduler, setScheduler] = useState<SchedulerStatusResponse | null>(null)
  const [activeTab, setActiveTab] = useState<OpsTab>('dispatch')
  const [busy, setBusy] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Live Dispatch State
  const openOrders = useMemo(() => orders.filter(isOpen), [orders])
  const [selectedOrderNo, setSelectedOrderNo] = useState<string>(() => openOrders[0]?.no ?? orders[0]?.no ?? '')
  const activeOrder = useMemo(
    () => orders.find((o) => o.no === selectedOrderNo) ?? openOrders[0] ?? orders[0],
    [orders, openOrders, selectedOrderNo],
  )
  const activeKarigar = useMemo(
    () => karigars.find((k) => k.id === activeOrder?.karigarId) ?? karigars[0],
    [karigars, activeOrder],
  )

  const [karigarPhone, setKarigarPhone] = useState<string>(activeKarigar?.phone ?? '')
  const [karigarLanguage, setKarigarLanguage] = useState<string>(activeKarigar?.language ?? 'English')
  const [customerName, setCustomerName] = useState<string>(activeOrder?.customerName ?? 'Bridal Customer')
  const [customerPhone, setCustomerPhone] = useState<string>(activeOrder?.customerPhone ?? '')
  const [customerStatus, setCustomerStatus] = useState<CustomerUpdateType>('deadline_update')
  const [channel, setChannel] = useState<OpsChannel>('sms')
  const [channelInitialized, setChannelInitialized] = useState<boolean>(false)
  const [liveDelivery, setLiveDelivery] = useState<boolean>(true)

  const [karigarSaved, setKarigarSaved] = useState<boolean>(false)
  const [customerSaved, setCustomerSaved] = useState<boolean>(false)
  const [karigarPhoneErr, setKarigarPhoneErr] = useState<string | null>(null)
  const [customerPhoneErr, setCustomerPhoneErr] = useState<string | null>(null)
  const [karigarDelivery, setKarigarDelivery] = useState<CardDeliveryState | null>(null)
  const [customerDelivery, setCustomerDelivery] = useState<CardDeliveryState | null>(null)
  const [copiedWa, setCopiedWa] = useState<boolean>(false)

  const karigarPhoneRef = useRef<HTMLInputElement>(null)
  const customerPhoneRef = useRef<HTMLInputElement>(null)

  // Collapsible Daily Check & Reply Simulator
  const [toolsOpen, setToolsOpen] = useState<boolean>(false)
  const [replyInput, setReplyInput] = useState<string>('2 days more')
  const [replyResult, setReplyResult] = useState<Record<string, unknown> | null>(null)
  const [schedulerRunResult, setSchedulerRunResult] = useState<SchedulerStatusResponse['last_run_summary']>(null)

  // Modals: + Add Karigar, + New Order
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

  useEffect(() => {
    setKarigarPhone(activeKarigar?.phone ?? '')
    setKarigarLanguage(activeKarigar?.language ?? 'English')
    setKarigarPhoneErr(null)
    setKarigarDelivery(null)
  }, [activeKarigar?.id])

  useEffect(() => {
    setCustomerName(activeOrder?.customerName ?? 'Bridal Customer')
    setCustomerPhone(activeOrder?.customerPhone ?? '')
    setCustomerPhoneErr(null)
    setCustomerDelivery(null)
  }, [activeOrder?.no])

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

  const activeOrderGrams = useMemo(
    () => (activeOrder ? givenFor(ledger, activeOrder.no) || 12.5 : 12.5),
    [ledger, activeOrder],
  )

  const karigarPreview = useMemo(() => {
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

  const customerPreview = useMemo(() => {
    if (!activeOrder) return ''
    return buildCustomerPreview({
      shopName: shop.name || 'KarigarKhata Jewellers',
      customerName,
      orderNo: activeOrder.no,
      itemName: activeOrder.item ?? 'Jewellery piece',
      updateType: customerStatus,
      dueDate: activeOrder.due,
      weddingDate: activeOrder.wedding,
    })
  }, [activeOrder, shop.name, customerName, customerStatus])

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

  function toDeliveryState(del?: OpsSmsDelivery): CardDeliveryState {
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
        customer_name: customerName.trim() || 'Valued Customer',
        customer_phone: customerPhone.trim() || null,
        shop_name: shop.name || 'KarigarKhata Jewellers',
        update_type: customerStatus,
        channel,
        send_live: liveDelivery,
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

  async function handleUnlockTemplate(target: 'karigar' | 'customer') {
    const phone = target === 'karigar' ? karigarPhone : customerPhone
    if (!isValidIndianPhone(phone)) return
    setBusy(`unlock-${target}`)
    try {
      const res = await sendWhatsAppTestTemplate({ phone, template_name: 'hello_world' })
      if (target === 'karigar') {
        setKarigarDelivery(
          res.ok
            ? { label: `Unlock template sent · ${formatTimeShort()}`, ok: true, unlockSent: true }
            : { label: res.error || 'Template send failed', ok: false, needs24hUnlock: true },
        )
      } else {
        setCustomerDelivery(
          res.ok
            ? { label: `Unlock template sent · ${formatTimeShort()}`, ok: true, unlockSent: true }
            : { label: res.error || 'Template send failed', ok: false, needs24hUnlock: true },
        )
      }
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

  return (
    <div className="flex flex-col gap-6">
      {/* Clean Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-[24px] font-bold tracking-tight text-ink">Operations</h2>
          <p className="text-[14px] text-muted">Live WhatsApp &amp; SMS updates for your karigars and customers</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold',
              waReady
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800',
            )}
          >
            <span className={cn('size-2 rounded-full', waReady ? 'bg-emerald-500' : 'bg-amber-500')} />
            {waReady ? 'WhatsApp Ready' : 'WhatsApp Offline'}
          </span>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold',
              smsReady
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800',
            )}
          >
            <span className={cn('size-2 rounded-full', smsReady ? 'bg-emerald-500' : 'bg-amber-500')} />
            {smsReady ? 'SMS Ready' : 'SMS Offline'}
          </span>

          <button
            type="button"
            onClick={() => setAddKarigarOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-[13px] font-semibold text-ink hover:bg-canvas"
          >
            <Plus className="size-4" />
            Add Karigar
          </button>
          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-[13px] font-semibold text-on-dark hover:bg-primary-dark"
          >
            <Plus className="size-4" />
            New Order
          </button>
        </div>
      </div>

      {/* Horizontal Underline Tab Bar */}
      <div className="flex items-center gap-6 border-b border-line">
        {(
          [
            { id: 'dispatch', label: 'Live Dispatch' },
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

      {errorMsg && (
        <div className="rounded-xl border border-danger-border bg-danger-tint px-4 py-3 text-[13px] font-medium text-danger">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: LIVE DISPATCH */}
      {activeTab === 'dispatch' && (
        <div className="flex flex-col gap-5">
          {/* Top Control Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Active Order"
                value={activeOrder?.no ?? ''}
                onChange={(e) => setSelectedOrderNo(e.target.value)}
                className="rounded-xl border border-line bg-canvas px-3.5 py-2 text-[14px] font-semibold text-ink"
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
                <span className="inline-flex items-center gap-1 rounded-full border border-danger-border bg-danger-tint px-2.5 py-0.5 text-[11px] font-semibold text-danger">
                  <AlertTriangle className="size-3" />
                  Wedding Risk
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {/* Segmented Channel Switcher */}
              <div role="group" aria-label="Delivery Channel" className="inline-flex rounded-xl border border-line bg-canvas p-1">
                {(['whatsapp', 'sms', 'both'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannel(ch)}
                    className={cn(
                      'rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors',
                      channel === ch ? 'bg-primary text-on-dark' : 'text-muted hover:text-ink',
                    )}
                  >
                    {ch === 'whatsapp' ? 'WhatsApp' : ch === 'sms' ? 'SMS' : 'Both'}
                  </button>
                ))}
              </div>

              {/* Minimal Live Delivery Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={liveDelivery}
                onClick={() => setLiveDelivery((v) => !v)}
                className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink"
              >
                <span>Live Delivery</span>
                <span
                  className={cn(
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    liveDelivery ? 'bg-primary' : 'bg-line-strong',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block size-4 transform rounded-full bg-white transition-transform',
                      liveDelivery ? 'translate-x-6' : 'translate-x-1',
                    )}
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Side-by-Side Recipient Cards */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Left Card: Karigar */}
            <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Karigar</p>
                  <h3 className="font-heading text-[18px] font-bold text-ink">{activeKarigar?.name ?? 'Select Order'}</h3>
                </div>
                <select
                  aria-label="Karigar Language"
                  value={karigarLanguage}
                  onChange={(e) => handleKarigarLanguageChange(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[13px] font-semibold text-ink"
                >
                  {karigarLanguages.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Mobile Number</span>
                  {karigarSaved && (
                    <span className="inline-flex items-center gap-1 text-success">
                      <Check className="size-3" /> Saved
                    </span>
                  )}
                </div>
                <input
                  ref={karigarPhoneRef}
                  type="tel"
                  value={karigarPhone}
                  onChange={(e) => handleKarigarPhoneChange(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={cn(
                    'rounded-xl border bg-canvas px-3.5 py-2.5 text-[14px] text-ink',
                    karigarPhoneErr ? 'border-danger' : 'border-line',
                  )}
                />
                {karigarPhoneErr && <p className="text-[12px] font-medium text-danger">{karigarPhoneErr}</p>}
              </div>

              <div className="flex flex-1 flex-col gap-1.5 rounded-xl border border-line bg-canvas p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Live Message Preview</span>
                <p className="text-[13px] leading-relaxed text-ink">{karigarPreview}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSend('karigar')}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
                >
                  {busy === 'karigar' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send to Karigar
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/voice-ai')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[13px] font-semibold text-ink hover:bg-canvas"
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
                    className="mt-0.5 w-full rounded-lg border border-transparent bg-transparent font-heading text-[18px] font-bold text-ink hover:border-line focus:border-line focus:bg-canvas focus:px-2 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Order Status"
                  value={customerStatus}
                  onChange={(e) => setCustomerStatus(e.target.value as CustomerUpdateType)}
                  className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[13px] font-semibold text-ink"
                >
                  <option value="progress">Crafting</option>
                  <option value="deadline_update">Deadline Updated</option>
                  <option value="ready_for_pickup">Ready for Pickup</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>Mobile Number</span>
                  {customerSaved && (
                    <span className="inline-flex items-center gap-1 text-success">
                      <Check className="size-3" /> Saved
                    </span>
                  )}
                </div>
                <input
                  ref={customerPhoneRef}
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => handleCustomerFieldSave(customerName, e.target.value)}
                  placeholder="+91 98765 43210"
                  className={cn(
                    'rounded-xl border bg-canvas px-3.5 py-2.5 text-[14px] text-ink',
                    customerPhoneErr ? 'border-danger' : 'border-line',
                  )}
                />
                {customerPhoneErr && <p className="text-[12px] font-medium text-danger">{customerPhoneErr}</p>}
              </div>

              <div className="flex flex-1 flex-col gap-1.5 rounded-xl border border-line bg-canvas p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Live Message Preview</span>
                <p className="text-[13px] leading-relaxed text-ink">{customerPreview}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSend('customer')}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-on-dark hover:bg-primary-dark disabled:opacity-60"
                >
                  {busy === 'customer' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send to Customer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(customerPreview)
                    setCopiedWa(true)
                    window.setTimeout(() => setCopiedWa(false), 1600)
                  }}
                  title="Copy message"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[13px] font-semibold text-ink hover:bg-canvas"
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

          {/* Primary Footer Action Strip */}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSend('both')}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-primary px-6 py-3.5 text-[15px] font-semibold text-on-dark shadow-sm hover:bg-primary-dark disabled:opacity-60"
          >
            {busy === 'both' ? <Loader2 className="size-5 animate-spin" /> : <Users className="size-5" />}
            Notify Both (Karigar &amp; Customer) · {channelDisplay(channel)}
          </button>

          {/* Collapsible Secondary Drawer */}
          <div className="rounded-2xl border border-line bg-surface">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-[13px] font-semibold text-ink"
            >
              <span>Daily Check &amp; Reply Simulator</span>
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

      {/* TAB 2: WASTAGE */}
      {activeTab === 'wastage' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
            <h3 className="font-heading text-[17px] font-bold text-ink">Piece &amp; Scrap Return Check</h3>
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
                <h3 className="font-heading text-[17px] font-bold text-ink">Wastage Summary</h3>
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
                Send Receipt to Karigar ({channelDisplay(channel)})
              </button>
              {wastageDelivery && <p className="text-center text-[12px] font-semibold text-emerald-700">{wastageDelivery}</p>}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SETTLEMENTS */}
      {activeTab === 'settlements' && (
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-[18px] font-bold text-ink">Month-End Settlement</h3>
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
              Send Summary ({channelDisplay(channel)})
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

      {/* TAB 4: ACTIVITY */}
      {activeTab === 'activity' && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-heading text-[17px] font-bold text-ink">Activity Log</h3>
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
                            entry.status.includes('sent')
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
