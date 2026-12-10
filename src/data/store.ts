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
  ReceiveDraft,
  ReceiveResult,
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
  updateKarigarPhone: (karigarId: string, phone: string | null) => void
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
  createOrder: (o: { karigarId: string; item: string; wedding: Date | null; due: Date }) => Order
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

  /** Owner approves the agent's draft; the karigar's approval arrives on his own channel. */
  approveStatement: (karigarId: string, period: string) => void
  /** Owner approves the month's bill and pays it as soon as the karigar approves on his own channel. */
  approveAndPay: (karigarId: string, period: string) => void
  raiseQuestion: (karigarId: string, period: string, text: string) => void
  /** Owner records the payment: a 0 g note entry is appended to the shared ledger. */
  markPaid: (karigarId: string, period: string) => void
  /** Back to the sample data (keeps the app language). */
  resetSampleData: () => void
}

/** Demo: how long the karigar takes to approve on WhatsApp / SMS / voice call / at the box. */
const KARIGAR_APPROVAL_MS = 2500

function upsertSettlement(list: Settlement[], karigarId: string, period: string, patch: Partial<Settlement>): Settlement[] {
  const found = list.some((x) => x.karigarId === karigarId && x.period === period)
  if (!found) return [...list, { karigarId, period, status: 'draft', ...patch }]
  return list.map((x) => (x.karigarId === karigarId && x.period === period ? { ...x, ...patch } : x))
}

const sampleData = () => ({
  shop: seedShop,
  karigars: seedKarigars,
  orders: seedOrders,
  ledger: seedLedger,
  settlements: seedSettlements,
  events: seedEvents,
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
    set((s) => ({ karigars: [...s.karigars, karigar] }))
    return karigar
  },

  updateKarigarPhone: (karigarId, phone) =>
    set((s) => ({
      karigars: s.karigars.map((k) => (k.id === karigarId ? { ...k, phone: phone?.trim() || null } : k)),
    })),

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

  markSettlementOtpVerified: (karigarId, period, meta) =>
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, {
        otpVerified: true,
        otpVerifiedAt: meta.otpVerifiedAt,
        verificationToken: meta.verificationToken,
        otpMaskedPhone: meta.otpMaskedPhone,
      }),
    })),

  createOrder: ({ karigarId, item, wedding, due }) => {
    const top = get().orders.reduce((m, o) => Math.max(m, Number(o.no.match(/\d+/)?.[0] ?? 0)), 0)
    const order: Order = {
      no: `#A-${top + 1}`,
      item: item.trim() || null,
      karigarId,
      status: 'new',
      purity: '22K',
      wastagePct: 2,
      due,
      wedding,
    }
    set((s) => ({ orders: [...s.orders, order] }))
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
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'ownerApproved', ownerApprovedAt: now() }),
    }))
    setTimeout(() => {
      const st = get().settlements.find((x) => x.karigarId === karigarId && x.period === period)
      if (st?.status !== 'ownerApproved') return
      set((s) => ({
        settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'approved', karigarApprovedAt: now() }),
      }))
    }, KARIGAR_APPROVAL_MS)
  },

  approveAndPay: (karigarId, period) => {
    set((s) => ({
      settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'ownerApproved', ownerApprovedAt: now() }),
    }))
    setTimeout(() => {
      const st = get().settlements.find((x) => x.karigarId === karigarId && x.period === period)
      if (st?.status !== 'ownerApproved') return
      set((s) => ({
        settlements: upsertSettlement(s.settlements, karigarId, period, { status: 'approved', karigarApprovedAt: now() }),
      }))
      get().markPaid(karigarId, period)
    }, KARIGAR_APPROVAL_MS)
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
}),
    {
      // Only the shop profile is kept across reloads (who signed up, shop name, city, plan).
      name: 'karigarkhata-shop',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ shop: s.shop }),
      merge: (persisted, current) => ({
        ...current,
        shop: { ...current.shop, ...((persisted as Partial<AppState> | undefined)?.shop ?? {}) },
      }),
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
