/** Subscription plans (prices as given by the product owner). Shared by the landing page and setup. */
export type PlanId = 'free' | 'basic' | 'pro' | 'premium'

export type Plan = {
  id: PlanId
  name: string
  price: string
  period: string
  summary: string
  highlights: string[]
  popular?: boolean
}

export const plans: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: '₹0',
    period: 'forever',
    summary: 'Shared ledger (all metals)',
    highlights: ['Weight entry + karigar OTP confirm', '30 SMS/month'],
  },
  {
    id: 'basic',
    name: 'Basic',
    price: '₹2,999',
    period: '/month',
    summary: '+ unlimited SMS',
    highlights: ['Wastage check', 'Printable slips'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '₹5,999',
    period: '/month',
    summary: '+ WhatsApp & AI settlements',
    highlights: ['All languages', 'Customer updates', '3 staff'],
    popular: true,
  },
  {
    id: 'premium',
    name: 'Premium',
    price: '₹9,999',
    period: '/month',
    summary: '+ AI voice calls (fair use)',
    highlights: ['Voice-note translation', 'Unlimited staff', 'Priority support'],
  },
]

/** Feature rows; `from` is the index of the first plan that includes it. */
export const planFeatures: Array<{ label: string; from: 0 | 1 | 2 | 3 }> = [
  { label: 'Shared ledger (all metals)', from: 0 },
  { label: 'Weight entry + karigar OTP confirm', from: 0 },
  { label: '30 SMS/month', from: 0 },
  { label: 'Unlimited SMS', from: 1 },
  { label: 'Wastage check', from: 1 },
  { label: 'Printable slips', from: 1 },
  { label: 'WhatsApp updates', from: 2 },
  { label: 'AI settlements', from: 2 },
  { label: 'All languages', from: 2 },
  { label: 'Customer updates', from: 2 },
  { label: '3 staff', from: 2 },
  { label: 'AI voice calls (fair use)', from: 3 },
  { label: 'Voice-note translation', from: 3 },
  { label: 'Unlimited staff', from: 3 },
  { label: 'Priority support', from: 3 },
]

export const PRICING_SUBLINE = 'Every plan works for gold, silver and all purities.'
export const PRICING_NOTE = 'Counter box – coming soon · Always free for karigars'
