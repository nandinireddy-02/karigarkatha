/**
 * Demo clock. The demo runs on a fixed date (SPEC demo data is set around
 * the end of November 2026) with the real time of day, so relative labels
 * ("due in 2 days") stay consistent with the demo story.
 */
export const DEMO_DATE = new Date(2026, 10, 28)

export function now(): Date {
  const real = new Date()
  const d = new Date(DEMO_DATE)
  d.setHours(real.getHours(), real.getMinutes(), real.getSeconds(), 0)
  return d
}

export function today(): Date {
  return new Date(DEMO_DATE)
}
