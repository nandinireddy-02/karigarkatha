/**
 * Demo data for the gallery — numbers exactly as in SPEC.md "Demo data".
 * (The app's own mock data will live in src/data/mock.)
 */

/** The demo's "today". */
export const today = new Date(2026, 10, 29)

export const karigars = [
  { name: 'Suresh Das', subtitle: 'Bengali · WhatsApp', balance: 32.45, flags: 0 },
  { name: 'Ramesh M.', subtitle: 'Hindi · SMS', balance: 18.45, flags: 0 },
  { name: 'Anil P.', subtitle: 'Voice call', balance: 0.5, flags: 1 },
  { name: 'Kalu B.', subtitle: 'No phone · slip only', balance: 25.3, flags: 0 },
] as const

/** New job #A-121: 50.000 g out at 2% → 48.200 piece + 0.900 scrap → clean. */
export const a121 = {
  orderNo: '#A-121',
  item: 'Bridal necklace',
  purity: '22K',
  given: 50,
  wastagePct: 2,
  piece: 48.2,
  scrap: 0.9,
  due: new Date(2026, 11, 10),
  wedding: new Date(2026, 11, 14),
}

/** Suresh's balance before the new issue: #A-118 32.400 g + correction 0.050 g. */
export const sureshBalanceBefore = 32.45
