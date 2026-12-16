/** Domain models for the owner app. Weights are grams; dates are JS Dates (local time). */

export type Channel = 'whatsapp' | 'sms' | 'voice' | 'none'
export type Purity = '24K' | '22K' | '18K' | '14K' | '999' | '925'

export type Owner = { name: string; /** 10 digits, no country code. */ mobile: string }

export type Shop = {
  /** Unknown until the owner sets it. */
  name: string | null
  city: string | null
  state: string | null
  /** Set at sign-up. */
  owner: Owner | null
  signedIn: boolean
  /** Chosen during setup. */
  plan: 'free' | 'basic' | 'pro' | 'premium' | null
  /** The scale test passed during setup. */
  boxTested: boolean
  appLanguage: string
  setupDone: boolean
  box: { id: string; status: 'connected' | 'notFound'; foundOn: string }
  scale: { status: 'reading' | 'notFound'; port: 'RS232' | 'USB' | null }
}

export type Karigar = {
  id: string
  name: string
  /** His own language — null when not recorded. */
  language: string | null
  channel: Channel
  phone: string | null
  thumbEnrolled: boolean
  /** Making charge in ₹ per gram of finished piece. */
  labourPerGram?: number
  /** Last 4 digits of verified Aadhaar (never store full 12 digits). */
  aadhaarLast4?: string | null
  aadhaarVerified?: boolean
  aadhaarVerifiedAt?: string | null
}

export type SavedContact = {
  id: string
  label: string
  phone: string
  role: 'customer' | 'karigar' | 'other'
}

export type OrderStatus = 'new' | 'inProgress' | 'returned'

export type Order = {
  /** e.g. "#A-121". */
  no: string
  /** Null when SPEC doesn't name the item. */
  item: string | null
  /** Short name for alerts, e.g. "Bangles" for "Bangles (pair)". */
  shortItem?: string
  karigarId: string
  status: OrderStatus
  purity: Purity | null
  wastagePct: number | null
  due: Date
  wedding: Date | null
  /** Extra days the karigar asked for (voice note / SMS reply). */
  requestedExtraDays?: number
  /** Extra loss over the limit when it came back flagged. */
  flaggedExtraGrams?: number
  /** Customer pickup planned (shown in the risk alert). */
  pickup?: Date | null
  /** Live AI-synced progress from Voice Call + RAG engine. */
  aiWorkStage?: string | null
  aiCompletionPct?: number | null
  aiPromisedDeadline?: string | null
  aiDelayCount?: number
  aiVerified?: boolean
  /** Flagged extra loss added to the month-end settlement. */
  inSettlement?: boolean
  /** Optional customer contact for SMS/WhatsApp order updates. */
  customerName?: string
  customerPhone?: string
}

/**
 * Order history that is not a ledger entry (ledger handovers are shown from the ledger itself):
 * agent reminders, karigar replies, owner decisions and customer messages.
 */
export type OrderEvent = { orderNo: string; at: Date } & (
  | { kind: 'reminder' }
  | { kind: 'voiceReply'; durationSec: number; transcript: string; language: string }
  | { kind: 'expectedDate'; date: Date }
  | { kind: 'askedEarlier'; date: Date }
  | { kind: 'called' }
  | { kind: 'dateAccepted'; date: Date }
  | { kind: 'customerMessage'; message: 'expected'; date: Date }
  | { kind: 'customerMessage'; message: 'ready' }
  | { kind: 'note'; text: string }
  | { kind: 'addedToSettlement'; grams: number }
)

/** `payment` is a note (0 g) recording that a month-end statement was paid. */
export type LedgerKind = 'goldOut' | 'pieceIn' | 'scrapIn' | 'wastageAllowed' | 'correction' | 'payment'

/** Append-only. Each entry stores hash(previous hash + entry data). */
export type LedgerEntry = {
  no: number
  karigarId: string
  orderNo: string
  kind: LedgerKind
  /** Signed change to "gold with him": + out, − returned / allowed. */
  grams: number
  at: Date
  proof: 'thumb' | 'otp' | 'autoCheck' | 'thumbOtp' | 'owner'
  manualWeight?: boolean
  /** Free text for note entries (e.g. "November statement paid"). */
  note?: string
  /** Filled in asynchronously (Web Crypto). */
  hash?: string
  otpVerified?: boolean
  otpVerifiedAt?: string
  verificationToken?: string
  otpMaskedPhone?: string
}

/** Month-end statement: drafted by the agent, approved by both sides, then paid by the owner. */
export type Settlement = {
  karigarId: string
  /** e.g. "November". */
  period: string
  status: 'draft' | 'ownerApproved' | 'approved' | 'paid'
  ownerApprovedAt?: Date
  karigarApprovedAt?: Date
  paidAt?: Date
  /** Ledger note entry written when paid. */
  paymentEntryNo?: number
  /** Owner's question on the draft (agent passes it on; it never settles disputes). */
  question?: string
  otpVerified?: boolean
  otpVerifiedAt?: string
  verificationToken?: string
  otpMaskedPhone?: string
}

/** In-progress "Issue gold" flow. */
export type IssueDraft = {
  karigarId: string
  orderNo: string
  purity: Purity
  wastagePct: number
  /** Unknown money stays null → shown as a placeholder. */
  labourPerGram: number | null
  due: Date
}

/** In-progress "Receive piece" flow. */
export type ReceiveDraft = {
  karigarId: string
  orderNo: string
  piece: number | null
  manualWeight: boolean
}

/** Outcome of the automatic check (SPEC Flow 4 check rule). */
export type ReceiveResult = {
  orderNo: string
  karigarId: string
  given: number
  piece: number
  scrap: number
  /** given − (piece + scrap) */
  loss: number
  /** given × wastage%; wastage % is null when it was never agreed (then nothing is allowed). */
  wastagePct: number | null
  allowed: number
  clean: boolean
  /** loss − allowed when flagged, else 0. */
  extra: number
  /** What is still with the karigar for this job after the return. */
  jobBalance: number
  at: Date
  /** AI wastage check: his average loss % on earlier returned jobs. */
  history: { averagePct: number; similar: boolean; noun: string } | null
}

/** What the "Gold issued" screen shows. */
export type IssueResult = {
  entryNo: number
  karigarId: string
  orderNo: string
  purity: Purity
  grams: number
  at: Date
  balanceAfter: number
  manualWeight: boolean
}
