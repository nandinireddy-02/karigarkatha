import type { Karigar, Settlement } from '../../data/models'
import { firstName, type Statement } from '../../data/selectors'

/** "Sent to Suresh in Bengali at the same time as you." */
export function sentLine(k: Karigar | undefined): string {
  const first = firstName(k)
  if (!k || k.channel === 'none') return `Printed on a slip for ${first} at the same time as you.`
  if (k.language) return `Sent to ${first} in ${k.language} at the same time as you.`
  const how = { whatsapp: 'on WhatsApp', sms: 'by SMS', voice: 'by voice call' }[k.channel]
  return `Sent to ${first} ${how} at the same time as you.`
}

/** How the karigar approves on his own channel. */
export function approvedVia(k: Karigar | undefined): string {
  switch (k?.channel) {
    case 'whatsapp':
      return 'via WhatsApp button'
    case 'sms':
      return 'via SMS reply'
    case 'voice':
      return 'via voice call (pressed 1)'
    default:
      return 'by thumb at the counter box'
  }
}

/** Status label + tone for the Settle list. */
export function statusLabel(s: Settlement['status'], first: string): { label: string; tone: 'gold' | 'success' } {
  switch (s) {
    case 'draft':
      return { label: 'Needs approval', tone: 'gold' }
    case 'ownerApproved':
      return { label: `Waiting for ${first}`, tone: 'gold' }
    case 'approved':
      return { label: 'Payment due', tone: 'gold' }
    case 'paid':
      return { label: 'Paid', tone: 'success' }
  }
}

/**
 * Money block. Labour rates and the price of extra loss are not set in the app yet,
 * so those amounts stay unknown (shown as "₹ —") — except when there is nothing to charge.
 */
export function statementMoney(s: Statement) {
  const labour = s.jobsClosed === 0 ? 0 : null
  const extra = s.flaggedGrams > 0 ? null : 0
  return { labour, extra, total: labour !== null && extra !== null ? labour + extra : null }
}
