import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { LABOUR_PER_GRAM, seedEvents, seedKarigars, seedLedger, seedOrders, seedSettlements, seedShop } from './mock/demoData'
import type {
  Owner,
  IssueDraft,
  IssueResult,
  Karigar,
  LedgerEntry,
  Order,
  OrderEvent,
  Purity,
  ReceiveDraft,
  ReceiveResult,
  SavedContact,
  Settlement,
  Shop,
} from './models'
import { now } from './services/clock'
import { entryHash, GENESIS_HASH } from './services/hash'
import type { DemoReturn } from './services/scale'
import { balanceOf, checkReturn, expectedDate, givenFor, jobBalance, wastageHistory } from './selectors'

/** Events the screens add; the store stamps the time. */
type NewEvent = OrderEvent extends infer E ? (E extends OrderEvent ? Omit<E, 'at'> : never) : never

type AppState = {
  shop: Shop
  karigars: Karigar[]
  orders: Order[]
  ledger: LedgerEntry[]
  settlements: Settlement[]
  events: OrderEvent[]
  savedContacts: SavedContact[]
  issue: IssueDraft | null
  lastIssue: IssueResult | null
  receive: ReceiveDraft | null
  lastReceive: ReceiveResult | null
  /** Demo only: what the simulated scale returns for a piece (within or over the wastage limit). */
  demoReturn: DemoReturn

  /** Sign up, step 1: owner verified by OTP. */
  registerOwner: (owner: Owner) => void
  /** Sign up, step 2: the shop profile. */
  saveShopProfile: (p: { name: string; city: string; state: string; appLanguage: string }) => void
  signIn: (mobile: string) => void
  signOut: () => void
  choosePlan: (plan: NonNullable<Shop['plan']>) => void
  updateShop: (p: { name: string; city: string; state: string }) => void
  setBoxTested: (ok: boolean) => void
  setAppLanguage: (code: string) => void
  finishSetup: () => void
  addKarigar: (k: Omit<Karigar, 'id'>) => Karigar
  updateKarigarPhone: (karigarId: string, phone: string | null, language?: string | null) => void
  verifyKarigarAadhaar: (karigarId: string, aadhaarNumber: string) => boolean
  updateOrderCustomer: (orderNo: string, patch: { customerName?: string; customerPhone?: string }) => void
  addSavedContact: (c: { label: string; phone: string; role?: SavedContact['role'] }) => SavedContact
  markLedgerOtpVerified: (
    entryNo: number,
    meta: { otpVerifiedAt: string; verificationToken: string; otpMaskedPhone: string },
  ) => void
  markSettlementOtpVerified: (
    karigarId: string,
    period: string,
    meta: { otpVerifiedAt: string; verificationToken: string; otpMaskedPhone: string },
  ) => void
  /** New order waiting for gold; numbered after the highest existing "#A-…". */
  createOrder: (o: {
    karigarId: string
    item: string
    wedding: Date | null
    due: Date
    weightGrams?: number
    wastagePct?: number
    purity?: Purity
    customerName?: string
    customerPhone?: string
  }) => Order
  startIssue: (karigarId: string, orderNo: string) => void
  updateIssue: (patch: Partial<IssueDraft>) => void
  /** Appends the "Gold out" ledger entry (append-only, hash-linked) and returns the result. */
  commitIssue: (grams: number, manualWeight: boolean) => IssueResult | null

  setDemoReturn: (d: DemoReturn) => void
  logEvent: (e: NewEvent) => void
  /** Owner accepts the karigar's new date: it becomes the due date, and the customer is told. */
  acceptNewDate: (orderNo: string) => void
  tellCustomerReady: (orderNo: string) => void
  addToSettlement: (orderNo: string) => void

  startReceive: (karigarId: string, orderNo: string) => void
  savePiece: (grams: number) => void
  /** Thumb confirmed: appends piece-in, scrap-in and allowed-wastage entries and runs the check. */
  commitReceive: (scrap: number) => ReceiveResult | null

  /** Owner approves the agent's draft; karigar approval is recorded via real SMS OTP / agent confirmation. */
  approveStatement: (karigarId: string, period: string) => void
  /** Owner approves the month's bill and pays once karigar SMS OTP verification is confirmed. */
  approveAndPay: (karigarId: string, period: string) => void
  raiseQuestion: (karigarId: string, period: string, text: string) => void
  /** Owner records the payment: a 0 g note entry is appended to the shared ledger. */
  markPaid: (karigarId: string, period: string) => void
  /** Back to the sample data (keeps the app language). */
  resetSampleData: () => void
  /** Syncs latest AI call stage, %, promised deadline & RAG delay count onto Order cards. */
  syncOrderProgressFromAI: () => Promise<void>
  /** Hydrates decrypted business state from SQLite Vault (/api/vault/state). */
  hydrateFromVault: () => Promise<void>
}

function upsertSettlement(list: Settlement[], karigarId: string, period: string, patch: Partial<Settlement>): Settlement[] {
  const found = list.some((x) => x.karigarId === karigarId && x.period === period)
  if (!found) return [...list, { karigarId, period, status: 'draft', ...patch }]
  return list.map((x) => (x.karigarId === karigarId && x.period === period ? { ...x, ...patch } : x))
}

const last10Digits = (phone: string | null | undefined): string => {
  const digits = (phone ?? '').replace(/\D+/g, '')
  return digits.length >= 10 ? digits.slice(-10) : ''
}

function upsertContactList(
  list: SavedContact[],
  entry: { label: string; phone: string; role?: SavedContact['role'] },
): { list: SavedContact[]; saved: SavedContact } {
  const key = last10Digits(entry.phone)
  const cleanPhone = entry.phone.trim()
  const cleanLabel = entry.label.trim() || cleanPhone
  const role: SavedContact['role'] = entry.role ?? 'customer'
  if (key) {
    const idx = list.findIndex((c) => last10Digits(c.phone) === key)
    if (idx >= 0) {
      const updated: SavedContact = {
        ...list[idx],
        label: entry.label.trim() ? cleanLabel : list[idx].label,
        phone: cleanPhone,
      }
      const next = [...list]
      next[idx] = updated
      return { list: next, saved: updated }
    }
  }
  const saved: SavedContact = {
    id: `contact-${key || Date.now()}`,
    label: cleanLabel,
    phone: cleanPhone,
    role,
  }
  return { list: [...list, saved], saved }
}

function seedSavedContacts(): SavedContact[] {
  let list: SavedContact[] = [
    { id: 'meta-arun', label: 'Arun (Meta Verified)', phone: '+91 7893088895', role: 'customer' },
  ]
  for (const k of seedKarigars) {
    if (last10Digits(k.phone)) {
      list = upsertContactList(list, { label: k.name, phone: k.phone!, role: 'karigar' }).list
    }
  }
  return list
}

const sampleData = () => ({
  shop: seedShop,
  karigars: seedKarigars,
  orders: seedOrders,
  ledger: seedLedger,
  settlements: seedSettlements,
  events: seedEvents,
  savedContacts: seedSavedContacts(),
  issue: null,
  lastIssue: null,
  receive: null,
  lastReceive: null,
  demoReturn: 'clean' as DemoReturn,
})

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
  ...sampleData(),

  registerOwner: (owner) => set((s) => ({ shop: { ...s.shop, owner, signedIn: true } })),
  saveShopProfile: (p) => set((s) => ({ shop: { ...s.shop, ...p, setupDone: false } })),
  // An existing account is already set up, so signing in goes straight to the app.
  signIn: (mobile) =>
    set((s) => ({ shop: { ...s.shop, signedIn: true, setupDone: true, owner: s.shop.owner ?? { name: '', mobile } } })),
  signOut: () => set((s) => ({ shop: { ...s.shop, signedIn: false } })),
  choosePlan: (plan) => set((s) => ({ shop: { ...s.shop, plan } })),
  updateShop: (p) => set((s) => ({ shop: { ...s.shop, ...p } })),
  setBoxTested: (boxTested) => set((s) => ({ shop: { ...s.shop, boxTested } })),
  setAppLanguage: (code) => set((s) => ({ shop: { ...s.shop, appLanguage: code } })),
  finishSetup: () => set((s) => ({ shop: { ...s.shop, setupDone: true } })),

  addKarigar: (k) => {
    const base = k.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'karigar'
    const taken = new Set(get().karigars.map((x) => x.id))
    let id = base
    for (let i = 2; taken.has(id); i++) id = `${base}-${i}`
    const karigar: Karigar = { labourPerGram: LABOUR_PER_GRAM, ...k, id }
    set((s) => ({
      karigars: [...s.karigars, karigar],
      savedContacts: last10Digits(karigar.phone)
        ? upsertContactList(s.savedContacts, { label: karigar.name, phone: karigar.phone!, role: 'karigar' }).list
        : s.savedContacts,
    }))
    return karigar
  },

  updateKarigarPhone: (karigarId, phone, language) =>
    set((s) => {
      const target = s.karigars.find((k) => k.id === karigarId)
      const clean = phone?.trim() || null
      return {
        karigars: s.karigars.map((k) =>
          k.id === karigarId
            ? {
                ...k,
                phone: clean,
                ...(language !== undefined ? { language } : {}),
              }
            : k,
        ),
        savedContacts:
          target && last10Digits(clean)
            ? upsertContactList(s.savedContacts, { label: target.name, phone: clean!, role: 'karigar' }).list
            : s.savedContacts,
      }
    }),

  verifyKarigarAadhaar: (karigarId, aadhaarNumber) => {
    const digits = aadhaarNumber.replace(/\D+/g, '')
    if (!/^[2-9]\d{11}$/.test(digits)) return false
    const verifiedAt = new Date().toISOString()
    set((s) => ({
      karigars: s.karigars.map((k) =>
        k.id === karigarId
          ? {
              ...k,
              aadhaarLast4: digits.slice(-4),
              aadhaarVerified: true,
              aadhaarVerifiedAt: verifiedAt,
            }
          : k,
      ),
    }))
    return true
  },

  updateOrderCustomer: (orderNo, patch) =>
    set((s) => {
      const target = s.orders.find((o) => o.no === orderNo)
      const phone = patch.customerPhone ?? target?.customerPhone
      const label = patch.customerName ?? target?.customerName ?? `Order ${orderNo}`
      return {
        orders: s.orders.map((o) => (o.no === orderNo ? { ...o, ...patch } : o)),
        savedContacts: last10Digits(phone)
          ? upsertContactList(s.savedContacts, { label, phone: phone!, role: 'customer' }).list
          : s.savedContacts,
      }
    }),

  addSavedContact: (c) => {
    const res = upsertContactList(get().savedContacts, c)
    set({ savedContacts: res.list })
    return res.saved
  },

  markLedgerOtpVerified: (entryNo, meta) =>
    set((s) => ({
      ledger: s.ledger.map((e) =>
        e.no === entryNo
          ? {
              ...e,
              otpVerified: true,
              otpVerifiedAt: meta.otpVerifiedAt,
              verificationToken: meta.verificationToken,
              otpMaskedPhone: meta.otpMaskedPhone,
            }
          : e,
      ),
    })),

  markSettlementOtpVerified: (karigarId, period, meta) => {
    const existing = get().settlements.find((x) => x.karigarId === karigarId && x.period === period)
    const nextStatus: Settlement['status'] =
      existing?.status === 'paid'
        ? 'paid'
        : existing?.status === 'ownerApproved' || existing?.status === 'approved'
          ? 'approved'
          : (existing?.status ?? 'draft')
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, {
        status: nextStatus,
        karigarApprovedAt: nextStatus === 'approved' ? now() : existing?.karigarApprovedAt,
        otpVerified: true,
        otpVerifiedAt: meta.otpVerifiedAt,
        verificationToken: meta.verificationToken,
        otpMaskedPhone: meta.otpMaskedPhone,
      }),
    }))
  },

  createOrder: ({ karigarId, item, wedding, due, weightGrams, wastagePct, purity, customerName, customerPhone }) => {
    const { orders, ledger } = get()
    const top = orders.reduce((m, o) => Math.max(m, Number(o.no.match(/\d+/)?.[0] ?? 0)), 0)
    const hasWeight = typeof weightGrams === 'number' && weightGrams > 0
    const order: Order = {
      no: `#A-${top + 1}`,
      item: item.trim() || null,
      karigarId,
      status: hasWeight ? 'inProgress' : 'new',
      purity: purity ?? '22K',
      wastagePct: typeof wastagePct === 'number' ? wastagePct : 2,
      due,
      wedding,
      ...(customerName?.trim() ? { customerName: customerName.trim() } : {}),
      ...(customerPhone?.trim() ? { customerPhone: customerPhone.trim() } : {}),
    }
    if (hasWeight) {
      const entry: LedgerEntry = {
        no: (ledger.at(-1)?.no ?? 0) + 1,
        karigarId,
        orderNo: order.no,
        kind: 'goldOut',
        grams: weightGrams,
        at: now(),
        proof: 'owner',
        manualWeight: true,
      }
      set((s) => ({
        orders: [...s.orders, order],
        ledger: [...s.ledger, entry],
        savedContacts: last10Digits(customerPhone)
          ? upsertContactList(s.savedContacts, {
              label: customerName?.trim() || `Order ${order.no}`,
              phone: customerPhone!.trim(),
              role: 'customer',
            }).list
          : s.savedContacts,
      }))
      void sealEntry(entry.no)
    } else {
      set((s) => ({
        orders: [...s.orders, order],
        savedContacts: last10Digits(customerPhone)
          ? upsertContactList(s.savedContacts, {
              label: customerName?.trim() || `Order ${order.no}`,
              phone: customerPhone!.trim(),
              role: 'customer',
            }).list
          : s.savedContacts,
      }))
    }
    return order
  },

  startIssue: (karigarId, orderNo) => {
    const order = get().orders.find((o) => o.no === orderNo)
    set({
      issue: {
        karigarId,
        orderNo,
        purity: order?.purity ?? '22K',
        wastagePct: order?.wastagePct ?? 2,
        labourPerGram: null,
        due: order?.due ?? now(),
      },
    })
  },

  updateIssue: (patch) => set((s) => (s.issue ? { issue: { ...s.issue, ...patch } } : {})),

  commitIssue: (grams, manualWeight) => {
    const { issue, ledger } = get()
    if (!issue) return null
    const at = now()
    const entry: LedgerEntry = {
      no: (ledger.at(-1)?.no ?? 0) + 1,
      karigarId: issue.karigarId,
      orderNo: issue.orderNo,
      kind: 'goldOut',
      grams,
      at,
      proof: 'thumb',
      manualWeight,
    }
    const nextLedger = [...ledger, entry]
    const result: IssueResult = {
      entryNo: entry.no,
      karigarId: issue.karigarId,
      orderNo: issue.orderNo,
      purity: issue.purity,
      grams,
      at,
      balanceAfter: balanceOf(nextLedger, issue.karigarId),
      manualWeight,
    }
    set((s) => ({
      ledger: nextLedger,
      orders: s.orders.map((o) =>
        o.no === issue.orderNo
          ? { ...o, status: 'inProgress', purity: issue.purity, wastagePct: issue.wastagePct, due: issue.due }
          : o,
      ),
      issue: null,
      lastIssue: result,
    }))
    void sealEntry(entry.no)
    return result
  },

  setDemoReturn: (demoReturn) => set({ demoReturn }),

  logEvent: (e) => set((s) => ({ events: [...s.events, { ...e, at: now() } as OrderEvent] })),

  acceptNewDate: (orderNo) => {
    const order = get().orders.find((o) => o.no === orderNo)
    if (!order) return
    const date = expectedDate(order)
    set((s) => ({
      orders: s.orders.map((o) => (o.no === orderNo ? { ...o, due: date, requestedExtraDays: 0 } : o)),
    }))
    get().logEvent({ orderNo, kind: 'dateAccepted', date })
    get().logEvent({ orderNo, kind: 'customerMessage', message: 'expected', date })
  },

  tellCustomerReady: (orderNo) => get().logEvent({ orderNo, kind: 'customerMessage', message: 'ready' }),

  addToSettlement: (orderNo) => {
    const order = get().orders.find((o) => o.no === orderNo)
    if (!order?.flaggedExtraGrams || order.inSettlement) return
    set((s) => ({ orders: s.orders.map((o) => (o.no === orderNo ? { ...o, inSettlement: true } : o)) }))
    get().logEvent({ orderNo, kind: 'addedToSettlement', grams: order.flaggedExtraGrams })
  },

  startReceive: (karigarId, orderNo) => set({ receive: { karigarId, orderNo, piece: null, manualWeight: false } }),

  savePiece: (grams) => set((s) => (s.receive ? { receive: { ...s.receive, piece: grams } } : {})),

  commitReceive: (scrap) => {
    const { receive, ledger, orders } = get()
    const order = orders.find((o) => o.no === receive?.orderNo)
    if (!receive || receive.piece === null || !order) return null
    const at = now()
    const given = givenFor(ledger, order.no)
    const { loss, allowed, clean, extra } = checkReturn(given, receive.piece, scrap, order.wastagePct)
    const history = wastageHistory(ledger, orders, receive.karigarId, order)

    let no = ledger.at(-1)?.no ?? 0
    const entry = (kind: LedgerEntry['kind'], grams: number, proof: LedgerEntry['proof']): LedgerEntry => ({
      no: ++no,
      karigarId: receive.karigarId,
      orderNo: order.no,
      kind,
      grams: -grams,
      at,
      proof,
    })
    const added = [entry('pieceIn', receive.piece, 'thumb')]
    if (scrap > 0) added.push(entry('scrapIn', scrap, 'thumb'))
    const allowedUsed = Math.min(Math.max(loss, 0), allowed)
    if (allowedUsed > 0) added.push(entry('wastageAllowed', allowedUsed, 'autoCheck'))
    const nextLedger = [...ledger, ...added]

    const result: ReceiveResult = {
      orderNo: order.no,
      karigarId: receive.karigarId,
      given,
      piece: receive.piece,
      scrap,
      loss,
      wastagePct: order.wastagePct,
      allowed,
      clean,
      extra,
      jobBalance: jobBalance(nextLedger, order.no),
      at,
      history,
    }
    set((s) => ({
      ledger: nextLedger,
      orders: s.orders.map((o) =>
        o.no === order.no ? { ...o, status: 'returned', flaggedExtraGrams: clean ? undefined : extra } : o,
      ),
      receive: null,
      lastReceive: result,
    }))
    void sealEntry(no)
    return result
  },

  approveStatement: (karigarId, period) => {
    const st = get().settlements.find((x) => x.karigarId === karigarId && x.period === period)
    if (st?.otpVerified) {
      set((s) => ({
        settlements: upsertSettlement(s.settlements, karigarId, period, {
          status: 'approved',
          ownerApprovedAt: now(),
          karigarApprovedAt: st.karigarApprovedAt ?? now(),
        }),
      }))
      return
    }
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'ownerApproved', ownerApprovedAt: now() }),
    }))
  },

  approveAndPay: (karigarId, period) => {
    const st = get().settlements.find((x) => x.karigarId === karigarId && x.period === period)
    if (st?.otpVerified) {
      set((s) => ({
        settlements: upsertSettlement(s.settlements, karigarId, period, {
          status: 'approved',
          ownerApprovedAt: st.ownerApprovedAt ?? now(),
          karigarApprovedAt: st.karigarApprovedAt ?? now(),
        }),
      }))
      get().markPaid(karigarId, period)
      return
    }
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'ownerApproved', ownerApprovedAt: now() }),
    }))
  },

  raiseQuestion: (karigarId, period, text) =>
    set((s) => ({ settlements: upsertSettlement(s.settlements, karigarId, period, { question: text }) })),

  markPaid: (karigarId, period) => {
    const { ledger, settlements } = get()
    const st = settlements.find((x) => x.karigarId === karigarId && x.period === period)
    if (st?.status !== 'approved') return
    const at = now()
    const entry: LedgerEntry = {
      no: (ledger.at(-1)?.no ?? 0) + 1,
      karigarId,
      orderNo: '',
      kind: 'payment',
      grams: 0,
      at,
      proof: 'owner',
      note: `${period} statement paid`,
    }
    set((s) => ({
      ledger: [...s.ledger, entry],
      settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'paid', paidAt: at, paymentEntryNo: entry.no }),
    }))
    void sealEntry(entry.no)
  },

  resetSampleData: () => {
    // Keep who is signed in and the shop profile; reset only the sample records.
    const { appLanguage, setupDone, name, city, state, owner, signedIn, plan, boxTested } = get().shop
    const data = sampleData()
    set({ ...data, shop: { ...data.shop, appLanguage, setupDone, name, city, state, owner, signedIn, plan, boxTested } })
    void sealSeedLedger()
  },

  syncOrderProgressFromAI: async () => {
    try {
      const res = await fetch('/api/ops-agent/order-progress')
      if (!res.ok) return
      const payload = (await res.json()) as {
        orders?: Record<
          string,
          {
            work_stage?: string | null
            completion_pct?: number | null
            promised_deadline?: string | null
            delay_count?: number
            ai_verified?: boolean
          }
        >
      }
      const map = payload.orders ?? {}
      if (Object.keys(map).length === 0) return
      set((s) => ({
        orders: s.orders.map((o) => {
          const key = o.no.trim().toUpperCase()
          const ai = map[key] ?? map[key.startsWith('#') ? key : `#${key}`]
          if (!ai) return o
          let nextDue = o.due
          if (ai.promised_deadline && /^\d{4}-\d{2}-\d{2}/.test(ai.promised_deadline)) {
            const parsed = new Date(ai.promised_deadline.slice(0, 10))
            if (!Number.isNaN(parsed.getTime())) nextDue = parsed
          }
          return {
            ...o,
            due: nextDue,
            aiWorkStage: ai.work_stage ?? o.aiWorkStage ?? null,
            aiCompletionPct: ai.completion_pct ?? o.aiCompletionPct ?? null,
            aiPromisedDeadline: ai.promised_deadline ?? o.aiPromisedDeadline ?? null,
            aiDelayCount: ai.delay_count ?? o.aiDelayCount ?? 0,
            aiVerified: Boolean(ai.ai_verified),
          }
        }),
      }))
    } catch {
      // Offline / backend unreachable — keep existing local order state
    }
  },

  hydrateFromVault: async () => {
    try {
      const res = await fetch('/api/vault/state')
      if (!res.ok) return
      const payload = (await res.json()) as {
        has_data?: boolean
        state?: Partial<AppState> | null
      }
      if (!payload.has_data || !payload.state) {
        // Seed initial encrypted SQLite vault from current local workspace
        const cur = get()
        await fetch('/api/vault/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shop: cur.shop,
            karigars: cur.karigars,
            orders: cur.orders,
            ledger: cur.ledger,
            savedContacts: cur.savedContacts,
            settlements: cur.settlements,
          }),
        }).catch(() => {})
        return
      }
      const p = payload.state
      const toDate = (v: unknown) => {
        if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v
        if (!v) return undefined
        const d = new Date(String(v))
        return Number.isNaN(d.getTime()) ? undefined : d
      }
      set((cur) => ({
        shop: { ...cur.shop, ...(p.shop ?? {}) },
        karigars: Array.isArray(p.karigars) && p.karigars.length > 0 ? p.karigars : cur.karigars,
        savedContacts: Array.isArray(p.savedContacts) && p.savedContacts.length > 0 ? p.savedContacts : cur.savedContacts,
        orders:
          Array.isArray(p.orders) && p.orders.length > 0
            ? p.orders.map((o) => ({
                ...o,
                due: toDate(o.due) ?? now(),
                wedding: o.wedding ? (toDate(o.wedding) ?? null) : null,
                pickup: o.pickup ? (toDate(o.pickup) ?? null) : o.pickup,
              }))
            : cur.orders,
        ledger:
          Array.isArray(p.ledger) && p.ledger.length > 0
            ? p.ledger.map((e) => ({ ...e, at: toDate(e.at) ?? now() }))
            : cur.ledger,
        settlements: Array.isArray(p.settlements)
          ? p.settlements.map((st) => ({
              ...st,
              ownerApprovedAt: toDate(st.ownerApprovedAt),
              karigarApprovedAt: toDate(st.karigarApprovedAt),
              paidAt: toDate(st.paidAt),
            }))
          : cur.settlements,
      }))
    } catch {
      // Offline / Vault locked — keep local state
    }
  },
}),
    {
      name: 'karigarkhata-shop',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        shop: s.shop,
        karigars: s.karigars,
        orders: s.orders,
        ledger: s.ledger,
        settlements: s.settlements,
        events: s.events,
        savedContacts: s.savedContacts,
      }),
      merge: (persisted, current) => {
        const p = (persisted as Partial<AppState> | undefined) ?? {}
        const toDate = (v: unknown) => {
          if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v
          if (!v) return undefined
          const d = new Date(String(v))
          return Number.isNaN(d.getTime()) ? undefined : d
        }
        return {
          ...current,
          shop: { ...current.shop, ...(p.shop ?? {}) },
          karigars: Array.isArray(p.karigars) && p.karigars.length > 0
            ? p.karigars.map((k) =>
                // Suresh's demo language moved from Bengali to English; update older saved copies.
                k.id === 'suresh' && k.language === 'Bengali' ? { ...k, language: 'English' } : k,
              )
            : current.karigars,
          savedContacts: Array.isArray(p.savedContacts) && p.savedContacts.length > 0 ? p.savedContacts : current.savedContacts,
          orders: Array.isArray(p.orders) && p.orders.length > 0
            ? p.orders.map((o) => ({
                ...o,
                due: toDate(o.due) ?? now(),
                wedding: o.wedding ? (toDate(o.wedding) ?? null) : null,
                pickup: o.pickup ? (toDate(o.pickup) ?? null) : o.pickup,
              }))
            : current.orders,
          ledger: Array.isArray(p.ledger) && p.ledger.length > 0
            ? p.ledger.map((e) => ({ ...e, at: toDate(e.at) ?? now() }))
            : current.ledger,
          settlements: Array.isArray(p.settlements)
            ? p.settlements.map((st) => ({
                ...st,
                ownerApprovedAt: toDate(st.ownerApprovedAt),
                karigarApprovedAt: toDate(st.karigarApprovedAt),
                paidAt: toDate(st.paidAt),
              }))
            : current.settlements,
          events: Array.isArray(p.events)
            ? p.events.map((ev) => ({
                ...ev,
                at: toDate(ev.at) ?? now(),
                ...('date' in ev && ev.date ? { date: toDate(ev.date) ?? now() } : {}),
              })) as OrderEvent[]
            : current.events,
        }
      },
    },
  ),
)

/** Stores hash(previous hash + entry data) on an entry once Web Crypto returns it. */
async function sealEntry(no: number) {
  const ledger = useAppStore.getState().ledger
  const i = ledger.findIndex((e) => e.no === no)
  if (i < 0) return
  const prev = i === 0 ? GENESIS_HASH : (ledger[i - 1].hash ?? (await sealAndGet(i - 1)))
  const hash = await entryHash(prev, ledger[i])
  useAppStore.setState((s) => ({ ledger: s.ledger.map((e) => (e.no === no ? { ...e, hash } : e)) }))
}

async function sealAndGet(index: number): Promise<string> {
  await sealEntry(useAppStore.getState().ledger[index].no)
  return useAppStore.getState().ledger[index].hash ?? GENESIS_HASH
}

/** Hash-links the seed ledger at startup. */
export async function sealSeedLedger() {
  const last = useAppStore.getState().ledger.at(-1)
  if (last && !last.hash) await sealEntry(last.no)
}

// Debounced sync of business state to encrypted SQLite vault (/api/vault/state)
let _vaultSyncTimer: number | undefined
if (typeof window !== 'undefined') {
  useAppStore.subscribe((state, prev) => {
    if (
      state.shop === prev.shop &&
      state.karigars === prev.karigars &&
      state.orders === prev.orders &&
      state.ledger === prev.ledger &&
      state.savedContacts === prev.savedContacts &&
      state.settlements === prev.settlements
    ) {
      return
    }
    window.clearTimeout(_vaultSyncTimer)
    _vaultSyncTimer = window.setTimeout(() => {
      void fetch('/api/vault/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop: state.shop,
          karigars: state.karigars,
          orders: state.orders,
          ledger: state.ledger,
          savedContacts: state.savedContacts,
          settlements: state.settlements,
        }),
      }).catch(() => {})
    }, 800)
  })
}
