/**
 * Formatter checks — run with `npm run check:format` (plain Node, no test framework).
 */
import assert from 'node:assert/strict'

import {
  clockTime,
  dueInLabel,
  grams,
  gramsValue,
  inr,
  inrPerGram,
  initials,
  percent,
  shortDate,
  signedGrams,
} from '../src/lib/format.ts'

const MINUS = '−'
let passed = 0
function check(name: string, fn: () => void) {
  fn()
  passed++
  console.log(`  ok  ${name}`)
}

check('grams: always 3 decimals + unit', () => {
  assert.equal(grams(48.2), '48.200 g')
  assert.equal(grams(0), '0.000 g')
  assert.equal(grams(32.45), '32.450 g')
  assert.equal(grams(0.9), '0.900 g')
})
check('grams: milligram rounding, no float noise or negative zero', () => {
  assert.equal(grams(50 - 48.2 - 0.9), '0.900 g')
  assert.equal(grams(48.2 + 0.9), '49.100 g')
  assert.equal(grams(-0.0004), '0.000 g')
})
check('grams: Indian grouping', () => {
  assert.equal(grams(1250), '1,250.000 g')
  assert.equal(grams(123456.5), '1,23,456.500 g')
})
check('gramsValue: no unit', () => {
  assert.equal(gramsValue(48.2), '48.200')
})
check('signedGrams: sign and true minus', () => {
  assert.equal(signedGrams(0.05), '+0.050 g')
  assert.equal(signedGrams(-1.5), `${MINUS}1.500 g`)
  assert.equal(signedGrams(0), '0.000 g')
})
check('inr: placeholder when unknown', () => {
  assert.equal(inr(null), '₹ —')
  assert.equal(inr(undefined), '₹ —')
  assert.equal(inrPerGram(null), '₹ —/g')
})
check('inr: Indian grouping, paise only when needed', () => {
  assert.equal(inr(1250), '₹1,250')
  assert.equal(inr(1234567), '₹12,34,567')
  assert.equal(inr(1250.5), '₹1,250.50')
  assert.equal(inr(-500), `${MINUS}₹500`)
})
check('percent: trims zeros', () => {
  assert.equal(percent(2), '2%')
  assert.equal(percent(1.75), '1.75%')
})
check('initials', () => {
  assert.equal(initials('Suresh Das'), 'SD')
  assert.equal(initials('Ramesh M.'), 'RM')
  assert.equal(initials('Kalu B.'), 'KB')
  assert.equal(initials('Anil'), 'AN')
})
check('dates', () => {
  const d = new Date(2026, 10, 30, 16, 32)
  assert.equal(shortDate(d), '30 Nov')
  assert.equal(clockTime(d), '4:32 pm')
  assert.equal(dueInLabel(new Date(2026, 11, 1), new Date(2026, 10, 29)), 'Due in 2 days')
  assert.equal(dueInLabel(new Date(2026, 10, 30), new Date(2026, 10, 29)), 'Due tomorrow')
  assert.equal(dueInLabel(new Date(2026, 10, 27), new Date(2026, 10, 29)), 'Overdue 2 days')
})

console.log(`\n${passed} formatter checks passed`)
