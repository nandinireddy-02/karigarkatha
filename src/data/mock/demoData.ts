import type { Karigar, LedgerEntry, Order, OrderEvent, Settlement, Shop } from '../models'

/**
 * Seed data — SPEC.md "Demo data". Numbers are kept consistent everywhere;
 * totals are computed from this, never hard-coded.
 *
 * Where SPEC gives only a result, the ledger uses SPEC's own worked examples:
 * Anil's #A-109 follows the 4.4b example (50.000 g at 2%, 48.500 g back →
 * 0.500 g over). Seed dates and entry numbers are illustrative.
 */

const d = (month: number, day: number, h = 11, m = 0) => new Date(2026, month - 1, day, h, m)

/** Making charge in the sample data: ₹500 per gram of finished piece. */
export const LABOUR_PER_GRAM = 500

type PastJob = {
  no: string
  item: string
  shortItem?: string
  karigarId: string
  out: Date
  due: Date
  back: Date
  given: number
  piece: number
  scrap: number
}

/**
 * Earlier jobs, all returned within the agreed 2% (so they don't change anyone's balance).
 * They give the work record and the month's bill real numbers.
 */
const pastJobs: PastJob[] = [
  { no: '#A-071', item: 'Chain', karigarId: 'suresh', out: d(6, 8), due: d(6, 22), back: d(6, 20, 16), given: 20, piece: 19.54, scrap: 0.22 },
  { no: '#A-074', item: 'Earrings', karigarId: 'ramesh', out: d(6, 25), due: d(7, 8), back: d(7, 7, 16), given: 10, piece: 9.76, scrap: 0.08 },
  { no: '#A-078', item: 'Necklace', karigarId: 'suresh', out: d(7, 10), due: d(7, 30), back: d(7, 29, 16), given: 35, piece: 34.18, scrap: 0.33 },
  { no: '#A-080', item: 'Bangles (pair)', shortItem: 'Bangles', karigarId: 'anil', out: d(7, 15), due: d(8, 5), back: d(8, 4, 16), given: 45, piece: 44.01, scrap: 0.25 },
  { no: '#A-082', item: 'Ring', karigarId: 'ramesh', out: d(8, 5), due: d(8, 15), back: d(8, 18, 16), given: 8, piece: 7.82, scrap: 0.05 },
  { no: '#A-084', item: 'Anklets (pair)', shortItem: 'Anklets', karigarId: 'kalu', out: d(8, 10), due: d(8, 25), back: d(8, 27, 16), given: 22, piece: 21.52, scrap: 0.15 },
  { no: '#A-086', item: 'Pendant set', karigarId: 'suresh', out: d(8, 18), due: d(9, 2), back: d(9, 4, 16), given: 15, piece: 14.61, scrap: 0.18 },
  { no: '#A-090', item: 'Earrings', karigarId: 'ramesh', out: d(9, 12), due: d(9, 26), back: d(9, 25, 16), given: 12, piece: 11.7, scrap: 0.11 },
  { no: '#A-093', item: 'Necklace', karigarId: 'suresh', out: d(9, 22), due: d(10, 12), back: d(10, 10, 16), given: 40, piece: 39.05, scrap: 0.42 },
  { no: '#A-095', item: 'Kada', karigarId: 'anil', out: d(9, 28), due: d(10, 15), back: d(10, 14, 16), given: 30, piece: 29.36, scrap: 0.15 },
  { no: '#A-098', item: 'Earrings', karigarId: 'kalu', out: d(10, 10), due: d(10, 28), back: d(10, 27, 16), given: 14, piece: 13.7, scrap: 0.09 },
  { no: '#A-101', item: 'Chain', karigarId: 'suresh', out: d(10, 20), due: d(11, 5), back: d(11, 4, 16), given: 24, piece: 23.42, scrap: 0.25 },
  { no: '#A-103', item: 'Ring', karigarId: 'ramesh', out: d(10, 24), due: d(11, 6), back: d(11, 6, 16), given: 9, piece: 8.79, scrap: 0.07 },
  { no: '#A-105', item: 'Anklets (pair)', shortItem: 'Anklets', karigarId: 'kalu', out: d(10, 28), due: d(11, 10), back: d(11, 9, 16), given: 20, piece: 19.58, scrap: 0.12 },
  { no: '#A-106', item: 'Mangalsutra', karigarId: 'suresh', out: d(11, 1), due: d(11, 14), back: d(11, 13, 16), given: 12, piece: 11.7, scrap: 0.14 },
]

const pastOrders: Order[] = pastJobs.map((j) => ({
  no: j.no,
  item: j.item,
  ...(j.shortItem ? { shortItem: j.shortItem } : {}),
  karigarId: j.karigarId,
  status: 'returned',
  purity: '22K',
  wastagePct: 2,
  due: j.due,
  wedding: null,
}))

type Unnumbered = Omit<LedgerEntry, 'no'>

const pastEntries: Unnumbered[] = pastJobs.flatMap((j) => {
  const base = { karigarId: j.karigarId, orderNo: j.no }
  const loss = Math.round((j.given - j.piece - j.scrap) * 1000) / 1000
  return [
    { ...base, kind: 'goldOut', grams: j.given, at: j.out, proof: 'thumb' },
    { ...base, kind: 'pieceIn', grams: -j.piece, at: j.back, proof: 'thumb' },
    { ...base, kind: 'scrapIn', grams: -j.scrap, at: j.back, proof: 'thumb' },
    { ...base, kind: 'wastageAllowed', grams: -loss, at: j.back, proof: 'autoCheck' },
  ] satisfies Unnumbered[]
})

const currentEntries: Unnumbered[] = [
  { karigarId: 'anil', orderNo: '#A-109', kind: 'goldOut', grams: 50, at: d(11, 5), proof: 'thumb' },
  { karigarId: 'suresh', orderNo: '#A-118', kind: 'goldOut', grams: 32.4, at: d(11, 18, 11, 5), proof: 'thumb' },
  { karigarId: 'ramesh', orderNo: '#A-115', kind: 'goldOut', grams: 18.45, at: d(11, 15), proof: 'thumb' },
  { karigarId: 'suresh', orderNo: '#A-118', kind: 'correction', grams: 0.05, at: d(11, 20), proof: 'thumbOtp' },
  { karigarId: 'anil', orderNo: '#A-109', kind: 'pieceIn', grams: -48.5, at: d(11, 24), proof: 'thumb' },
  { karigarId: 'anil', orderNo: '#A-109', kind: 'wastageAllowed', grams: -1, at: d(11, 24), proof: 'autoCheck' },
  { karigarId: 'kalu', orderNo: '#A-130', kind: 'goldOut', grams: 25.3, at: d(11, 25), proof: 'thumb' },
]

/** First entry number in the sample ledger. */
const FIRST_ENTRY_NO = 321

/** The shared ledger, in time order (entry numbers follow it). */
export const seedLedger: LedgerEntry[] = [...pastEntries, ...currentEntries]
  .sort((a, b) => a.at.getTime() - b.at.getTime())
  .map((e, i) => ({ ...e, no: FIRST_ENTRY_NO + i }))

export const seedShop: Shop = {
  name: null,
  city: null,
  state: null,
  owner: null,
  signedIn: false,
  plan: null,
  boxTested: false,
  appLanguage: 'gu',
  setupDone: false,
  box: { id: 'KB-0042', status: 'connected', foundOn: 'shop Wi-Fi' },
  scale: { status: 'reading', port: 'RS232' },
}

export const seedKarigars: Karigar[] = [
  { id: 'suresh', name: 'Suresh Das', language: 'Bengali', channel: 'whatsapp', phone: null, thumbEnrolled: true, labourPerGram: LABOUR_PER_GRAM },
  { id: 'ramesh', name: 'Ramesh M.', language: 'Hindi', channel: 'sms', phone: null, thumbEnrolled: true, labourPerGram: LABOUR_PER_GRAM },
  { id: 'anil', name: 'Anil P.', language: null, channel: 'voice', phone: null, thumbEnrolled: true, labourPerGram: LABOUR_PER_GRAM },
  { id: 'kalu', name: 'Kalu B.', language: null, channel: 'none', phone: null, thumbEnrolled: true, labourPerGram: LABOUR_PER_GRAM },
]

export const seedOrders: Order[] = [
  {
    no: '#A-118',
    item: 'Necklace',
    karigarId: 'suresh',
    status: 'inProgress',
    purity: '22K',
    wastagePct: null,
    due: d(11, 30),
    wedding: d(12, 2),
    requestedExtraDays: 2,
    pickup: d(12, 1),
  },
  {
    no: '#A-121',
    item: 'Bridal necklace',
    karigarId: 'suresh',
    status: 'new',
    purity: '22K',
    wastagePct: 2,
    due: d(12, 10),
    wedding: d(12, 14),
  },
  { no: '#A-115', item: 'Earrings', karigarId: 'ramesh', status: 'inProgress', purity: null, wastagePct: null, due: d(12, 1), wedding: null },
  { no: '#A-104', item: 'Ring', karigarId: 'ramesh', status: 'inProgress', purity: null, wastagePct: null, due: d(12, 6), wedding: null },
  {
    no: '#A-109',
    item: 'Bangles (pair)',
    shortItem: 'Bangles',
    karigarId: 'anil',
    status: 'returned',
    purity: null,
    wastagePct: 2,
    due: d(11, 24),
    wedding: null,
    flaggedExtraGrams: 0.5,
  },
  { no: '#A-130', item: null, karigarId: 'kalu', status: 'inProgress', purity: null, wastagePct: null, due: d(12, 15), wedding: null },
  ...pastOrders,
]

/** #A-118 follow-up, as in the approved order timeline (reminder → voice reply → new date). */
export const seedEvents: OrderEvent[] = [
  { orderNo: '#A-118', at: d(11, 27, 9, 0), kind: 'reminder' },
  {
    orderNo: '#A-118',
    at: d(11, 27, 19, 40),
    kind: 'voiceReply',
    durationSec: 6,
    transcript: 'Need 2 more days, stone setting left',
    language: 'Bengali',
  },
  { orderNo: '#A-118', at: d(11, 27, 19, 41), kind: 'expectedDate', date: d(12, 2) },
]

export const seedSettlements: Settlement[] = [
  { karigarId: 'suresh', period: 'November', status: 'draft' },
  { karigarId: 'ramesh', period: 'November', status: 'draft' },
  { karigarId: 'anil', period: 'November', status: 'draft' },
  { karigarId: 'kalu', period: 'November', status: 'draft' },
]

/** App languages (shown in their own script). */
export const appLanguages = [
  { code: 'en', native: 'English', english: 'English' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu' },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil' },
  { code: 'mr', native: 'मराठी', english: 'Marathi' },
  { code: 'gu', native: 'ગુજરાતી', english: 'Gujarati' },
  { code: 'kn', native: 'ಕನ್ನಡ', english: 'Kannada' },
] as const

/** Karigar preferred call languages offered when adding a karigar. */
export const karigarLanguages = [
  'English',
  'Telugu',
  'Hindi',
  'Bengali',
  'Tamil',
  'Marathi',
  'Gujarati',
  'Kannada',
]

export const channelLabels: Record<Karigar['channel'], string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  voice: 'Voice call',
  none: 'No phone (slip only)',
}
