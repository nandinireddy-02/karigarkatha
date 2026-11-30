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
  { id: 'suresh', name: 'Suresh Das', language: 'Bengali', channel: 'whatsapp', phone: null, thumbEnrolled: true },
  { id: 'ramesh', name: 'Ramesh M.', language: 'Hindi', channel: 'sms', phone: null, thumbEnrolled: true },
  { id: 'anil', name: 'Anil P.', language: null, channel: 'voice', phone: null, thumbEnrolled: true },
  { id: 'kalu', name: 'Kalu B.', language: null, channel: 'none', phone: null, thumbEnrolled: true },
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
]

export const seedLedger: LedgerEntry[] = [
  { no: 374, karigarId: 'anil', orderNo: '#A-109', kind: 'goldOut', grams: 50, at: d(11, 5), proof: 'thumb' },
  { no: 375, karigarId: 'suresh', orderNo: '#A-118', kind: 'goldOut', grams: 32.4, at: d(11, 18, 11, 5), proof: 'thumb' },
  { no: 376, karigarId: 'ramesh', orderNo: '#A-115', kind: 'goldOut', grams: 18.45, at: d(11, 15), proof: 'thumb' },
  { no: 377, karigarId: 'suresh', orderNo: '#A-118', kind: 'correction', grams: 0.05, at: d(11, 20), proof: 'thumbOtp' },
  { no: 378, karigarId: 'anil', orderNo: '#A-109', kind: 'pieceIn', grams: -48.5, at: d(11, 24), proof: 'thumb' },
  { no: 379, karigarId: 'anil', orderNo: '#A-109', kind: 'wastageAllowed', grams: -1, at: d(11, 24), proof: 'autoCheck' },
  { no: 380, karigarId: 'kalu', orderNo: '#A-130', kind: 'goldOut', grams: 25.3, at: d(11, 25), proof: 'thumb' },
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
]

/** App languages (shown in their own script). */
export const appLanguages = [
  { code: 'gu', native: 'ગુજરાતી', english: 'Gujarati' },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil' },
  { code: 'en', native: 'English', english: 'English' },
] as const

/** Karigar languages offered when adding a karigar. */
export const karigarLanguages = ['Bengali', 'Hindi', 'Gujarati', 'Tamil', 'English']

export const channelLabels: Record<Karigar['channel'], string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  voice: 'Voice call',
  none: 'No phone (slip only)',
}
