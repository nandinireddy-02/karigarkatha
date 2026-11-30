import { differenceInCalendarDays, format } from 'date-fns'

/**
 * Display formatters. Rules from SPEC.md / DESIGN.md:
 * - weights always 3 decimals + " g", Western digits in every language;
 * - unknown money shows the placeholder "₹ —";
 * - Indian digit grouping (12,34,567).
 *
 * Kept free of DOM/React so it also runs under plain Node (scripts/check-format.ts).
 */

const MINUS = '−' // true minus sign — same width as "+", aligns in columns
export const MONEY_PLACEHOLDER = '₹ —'

const gramsFmt = new Intl.NumberFormat('en-IN', {
  numberingSystem: 'latn',
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})
const rupeesFmt = new Intl.NumberFormat('en-IN', { numberingSystem: 'latn', maximumFractionDigits: 0 })
const rupeesPaiseFmt = new Intl.NumberFormat('en-IN', {
  numberingSystem: 'latn',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const percentFmt = new Intl.NumberFormat('en-IN', { numberingSystem: 'latn', maximumFractionDigits: 2 })

/** Rounds to whole milligrams and removes negative zero / float noise. */
function roundMg(g: number): number {
  const r = Math.round(g * 1000) / 1000
  return r === 0 ? 0 : r
}

/** `48.2` → `"48.200"` (no unit) — for big displays that style the unit apart. */
export function gramsValue(g: number): string {
  const r = roundMg(g)
  return (r < 0 ? MINUS : '') + gramsFmt.format(Math.abs(r))
}

/** `48.2` → `"48.200 g"`. */
export function grams(g: number): string {
  return `${gramsValue(g)} g`
}

/** Ledger amounts: `0.05` → `"+0.050 g"`, `-1.5` → `"−1.500 g"`, `0` → `"0.000 g"`. */
export function signedGrams(g: number): string {
  const r = roundMg(g)
  if (r === 0) return '0.000 g'
  return `${r > 0 ? '+' : MINUS}${gramsFmt.format(Math.abs(r))} g`
}

/** Rupees. `null` → `"₹ —"`; `1250` → `"₹1,250"`; `1250.5` → `"₹1,250.50"`; `1234567` → `"₹12,34,567"`. */
export function inr(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return MONEY_PLACEHOLDER
  const abs = Math.abs(amount)
  const body = Number.isInteger(abs) ? rupeesFmt.format(abs) : rupeesPaiseFmt.format(abs)
  return `${amount < 0 ? MINUS : ''}₹${body}`
}

/** Labour rate: `450` → `"₹450/g"`, `null` → `"₹ —/g"`. */
export function inrPerGram(rate: number | null | undefined): string {
  return `${inr(rate)}/g`
}

/** `2` → `"2%"`, `1.75` → `"1.75%"`. */
export function percent(p: number): string {
  return `${percentFmt.format(p)}%`
}

/** `30 Nov`. */
export function shortDate(d: Date): string {
  return format(d, 'd MMM')
}

/** `Sat, 30 Nov`. */
export function dayDate(d: Date): string {
  return format(d, 'EEE, d MMM')
}

/** `4:32 pm`. */
export function clockTime(d: Date): string {
  return format(d, 'h:mm a').toLowerCase()
}

/** `10:42` (24-hour, as on the "Gold issued" screen). */
export function time24(d: Date): string {
  return format(d, 'HH:mm')
}

/** `18 Nov · 11:05` (order timeline). */
export function dateTime24(d: Date): string {
  return `${shortDate(d)} · ${time24(d)}`
}

/** Voice-note length: `6` → `0:06`. */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** `10 Dec 2026`. */
export function longDate(d: Date): string {
  return format(d, 'd MMM yyyy')
}

/** Ledger entry number as printed: `381` → `#00381`. */
export function entryNoLabel(n: number): string {
  return `#${String(n).padStart(5, '0')}`
}

/** `30 Nov · 4:32 pm`. */
export function dateTime(d: Date): string {
  return `${shortDate(d)} · ${clockTime(d)}`
}

/** "Due in 2 days" / "Due tomorrow" / "Due today" / "Overdue 3 days". */
export function dueInLabel(due: Date, today: Date): string {
  const days = differenceInCalendarDays(due, today)
  if (days < 0) return days === -1 ? 'Overdue 1 day' : `Overdue ${-days} days`
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return `Due in ${days} days`
}

/** Time-of-day greeting for the Home header. */
export function greeting(now: Date): string {
  const h = now.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

/** Ends a sentence with one full stop, even after a name like "Kalu B.". */
export function endSentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`
}

/** `"Suresh Das"` → `"SD"`, `"Ramesh M."` → `"RM"`, `"Anil"` → `"AN"`. */
export function initials(name: string): string {
  const parts = name
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
