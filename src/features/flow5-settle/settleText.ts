import type { Settlement } from '../../data/models'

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
