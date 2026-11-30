/** Subscription plans (prices as given by the product owner). Shared by the landing page and setup. */
export type PlanId = 'starter' | 'growth' | 'premium'

export type Plan = {
  id: PlanId
  name: string
  price: string
  karigars: string
  staff: string
  support: string
  popular?: boolean
}

export const plans: Plan[] = [
  { id: 'starter', name: 'Starter', price: '₹499', karigars: 'Up to 5 karigars', staff: '1 staff account', support: 'Email support' },
  { id: 'growth', name: 'Growth', price: '₹999', karigars: 'Up to 20 karigars', staff: '3 staff accounts', support: 'Priority support', popular: true },
  { id: 'premium', name: 'Premium', price: '₹1,999', karigars: 'Unlimited karigars', staff: 'Unlimited staff', support: 'Dedicated support' },
]

/** Feature rows; `from` is the index of the first plan that includes it. */
export const planFeatures: Array<{ label: string; from: 0 | 1 | 2 }> = [
  { label: 'Counter box connection', from: 0 },
  { label: 'Shared gold ledger', from: 0 },
  { label: 'Automatic wastage check', from: 0 },
  { label: 'SMS receipts & reminders', from: 0 },
  { label: 'WhatsApp receipts & reminders', from: 1 },
  { label: 'AI settlement drafts', from: 1 },
  { label: 'Multilingual messages', from: 1 },
  { label: 'Customer order updates', from: 1 },
  { label: "AI voice-call assistant in the karigar's language", from: 2 },
  { label: 'Voice-note translation', from: 2 },
]

export const SETUP_FEE = '₹5,000'
