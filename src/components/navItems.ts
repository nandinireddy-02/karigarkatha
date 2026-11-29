import { House, ReceiptText, Users, Wallet, type LucideIcon } from 'lucide-react'

export type NavItem = { label: string; to: string; icon: LucideIcon }

/** Owner-app tabs: Home · Orders · Karigars · Settle. */
export const appNavItems: NavItem[] = [
  { label: 'Home', to: '/app/home', icon: House },
  { label: 'Orders', to: '/app/orders', icon: ReceiptText },
  { label: 'Karigars', to: '/app/karigars', icon: Users },
  { label: 'Settle', to: '/app/settle', icon: Wallet },
]
