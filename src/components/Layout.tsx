import { AnimatePresence, motion } from 'framer-motion'
import {
  AudioWaveform,
  Bell,
  Bot,
  Check,
  Globe,
  House,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  Radio,
  ReceiptText,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { orderPaths, paths } from '../app/paths'
import { appLanguages } from '../data/mock/demoData'
import { homeAlerts, type Alert } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { useThemeStore } from '../data/themeStore'
import { cn } from '../lib/cn'
import { initials } from '../lib/format'
import type { KarigarRtpStatsResponse } from './KarigarVoiceCallPanel'

const NAV_ITEMS = [
  { label: 'Home Overview', to: paths.home, icon: House, exact: true },
  { label: 'Orders & Jobs', to: paths.deadlines, icon: ReceiptText, exact: false },
  { label: 'Karigar Directory', to: paths.people, icon: Users, exact: false },
  { label: 'Voice AI Console', to: paths.voiceAi, icon: PhoneCall, exact: false },
  { label: 'Multi-Task Ops', to: paths.opsAgent, icon: Bot, exact: false },
  { label: 'Gold Settlement', to: paths.accounts, icon: Wallet, exact: false },
  { label: 'Super Admin & Logs', to: paths.ownerProfile, icon: ShieldCheck, exact: false },
  { label: 'Settings & Language', to: paths.settings, icon: Settings, exact: false },
]

function getPageHeader(pathname: string): { title: string; subtitle: string } {
  if (pathname === '/app' || pathname === '/app/') {
    return { title: 'Home Overview', subtitle: 'Workshop gold ledger, active orders, and AI voice operations' }
  }
  if (pathname.startsWith('/app/voice-ai')) {
    return { title: 'Voice AI Console', subtitle: 'Live Asterisk ARI + Lyzr AI calling studio & transcripts' }
  }
  if (pathname.startsWith('/app/ops-agent')) {
    return { title: 'Multi-Task Ops Agent', subtitle: 'SMS reminders, customer updates, wastage checks, settlements & translation' }
  }
  if (pathname.startsWith('/app/owner-profile')) {
    return { title: 'Super Admin & Call Logs', subtitle: 'Shop owner profile, quick call launcher, and global call history' }
  }
  if (pathname.startsWith('/app/people') || pathname.startsWith('/app/karigars')) {
    if (pathname.startsWith('/app/karigars/new')) {
      return { title: 'Add Karigar', subtitle: 'Open a new shared gold account' }
    }
    if (pathname.startsWith('/app/karigars/') && pathname !== '/app/karigars') {
      return { title: 'Karigar Profile & Khata', subtitle: 'Gold balance, live AI call workflow, transcripts, and ledger' }
    }
    return { title: 'Karigar Directory', subtitle: 'Live gold balances, open jobs, and one-click AI voice calls' }
  }
  if (pathname.startsWith('/app/deadlines') || pathname.startsWith('/app/orders')) {
    return { title: 'Orders & Jobs', subtitle: 'Deadlines, risk alerts, and workshop progress' }
  }
  if (pathname.startsWith('/app/accounts') || pathname.startsWith('/app/settle')) {
    return { title: 'Gold Settlement', subtitle: 'Monthly labour bills and karigar settlement status' }
  }
  if (pathname.startsWith('/app/handover') || pathname.startsWith('/app/issue') || pathname.startsWith('/app/receive')) {
    return { title: 'Gold Handover', subtitle: 'Weigh, verify thumbprint, and record hash-linked entries' }
  }
  if (pathname.startsWith('/app/settings')) {
    return { title: 'Settings', subtitle: 'Shop language and demo workspace preferences' }
  }
  return { title: 'KarigarKhata', subtitle: 'Shared gold ledger & Voice AI assistant' }
}

function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return { open, setOpen, ref }
}

const alertDot: Record<Alert['tone'], string> = { danger: 'bg-danger', warning: 'bg-gold', neutral: 'bg-muted' }

export function SaaSLayout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)
  const signOut = useAppStore((s) => s.signOut)
  const theme = useThemeStore((s) => s.theme)
  const toggleTheme = useThemeStore((s) => s.toggleTheme)

  const [mobileOpen, setMobileOpen] = useState(false)
  const [telemetry, setTelemetry] = useState<KarigarRtpStatsResponse | null>(null)

  const bell = usePopover()
  const langPop = usePopover()
  const profile = usePopover()
  const activeAppLang = appLanguages.find((l) => l.code === shop.appLanguage) ?? appLanguages[0]

  const alerts = useMemo(() => homeAlerts(orders, settlements, today()), [orders, settlements])
  const ownerName = shop.owner?.name || 'Shop owner'
  const header = getPageHeader(location.pathname)

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch('/api/karigar-voice/rtp-stats')
        if (!res.ok) return
        const json = (await res.json()) as KarigarRtpStatsResponse
        if (!cancelled) setTelemetry(json)
      } catch {
        // ignore transient errors
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const openAlert = (a: Alert) => {
    bell.setOpen(false)
    const t = a.target
    navigate(
      t.kind === 'settle' ? paths.accounts : t.kind === 'risk' ? orderPaths.risk(t.orderNo) : orderPaths.detail(t.orderNo),
    )
  }

  const sidebarContent = (
    <div className="flex h-full w-64 flex-col justify-between bg-white text-[#18181B]">
      <div className="min-w-0">
        {/* Brand Header */}
        <Link
          to={paths.home}
          onClick={() => setMobileOpen(false)}
          className="flex h-16 items-center gap-3 border-b border-[#E4E4E7] px-5 text-[#18181B] no-underline"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#18181B] text-white shadow-sm">
            <AudioWaveform className="size-5 text-white" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-[15px] font-bold tracking-tight text-[#18181B]">
              {shop.name ?? 'KarigarKhata'}
            </p>
            <p className="truncate text-[11px] text-[#71717A]">Voice AI &amp; Gold Ledger</p>
          </div>
        </Link>

        {/* Nav Links */}
        <nav className="space-y-1 p-3" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isKarigarSub =
              item.to === paths.people &&
              (location.pathname.startsWith('/app/karigars') || location.pathname.startsWith('/app/people'))
            const isOrderSub =
              item.to === paths.deadlines &&
              (location.pathname.startsWith('/app/orders') || location.pathname.startsWith('/app/deadlines'))
            const isSettleSub =
              item.to === paths.accounts &&
              (location.pathname.startsWith('/app/settle') || location.pathname.startsWith('/app/accounts'))

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => {
                  const active = isActive || isKarigarSub || isOrderSub || isSettleSub
                  return cn(
                    'flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium no-underline transition-colors',
                    active
                      ? 'bg-[#18181B] font-semibold !text-white shadow-sm'
                      : 'text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]',
                  )
                }}
              >
                {({ isActive }) => {
                  const active = isActive || isKarigarSub || isOrderSub || isSettleSub
                  return (
                    <>
                      <Icon className={cn('size-[18px] shrink-0', active ? 'text-white' : 'text-[#71717A]')} />
                      <span className="truncate">{item.label}</span>
                    </>
                  )
                }}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Bottom System Telemetry Card */}
      <div className="border-t border-[#E4E4E7] p-3">
        <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
              <Radio className="size-3.5 text-[#18181B]" /> Telemetry
            </span>
            <span className="rounded-full border border-[#E4E4E7] bg-white px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#18181B]">
              SIP 1002
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="text-[#71717A]">Asterisk ARI</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181B]">
                <span
                  className={cn(
                    'size-2 rounded-full',
                    telemetry?.ari_ws_connected ? 'bg-[#22C55E]' : 'bg-[#F59E0B]',
                  )}
                />
                {telemetry?.ari_ws_connected ? 'Connected' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#71717A]">Lyzr AI</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181B]">
                <Sparkles className="size-3 text-[#18181B]" />
                {telemetry?.rtp.lyzr_configured ? 'Ready' : 'Missing'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-[#FAFAFA] text-[#18181B]">
      {/* Desktop Left Sidebar */}
      <aside className="sticky top-0 z-30 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-[#E4E4E7] bg-white lg:flex">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/50"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 h-full w-64 bg-[#111113] shadow-xl"
            >
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="absolute top-4 right-3 rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white"
              >
                <X className="size-5" />
              </button>
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Right Main Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Single Clean Sticky Top Header Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E4E4E7] bg-white/95 px-6 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#18181B] hover:bg-[#F4F4F5] lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-heading text-[17px] font-bold leading-tight text-[#18181B]">
                {header.title}
              </h1>
              <p className="hidden truncate text-[12px] text-[#71717A] sm:block">{header.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Dark / Light Mode Toggle */}
            <button
              type="button"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-[12px] font-semibold text-[#18181B] transition hover:bg-[#F4F4F5]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="size-3.5 text-[#F59E0B]" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="size-3.5 text-[#71717A]" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            {/* App Language Switcher */}
            <div ref={langPop.ref} className="relative">
              <button
                type="button"
                aria-label="App language"
                onClick={() => langPop.setOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#18181B] transition hover:bg-[#F4F4F5]"
              >
                <Globe className="size-3.5 text-[#71717A]" />
                <span>{activeAppLang.native}</span>
              </button>
              <AnimatePresence>
                {langPop.open && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="absolute top-full right-0 z-40 mt-2 w-56 rounded-2xl border border-[#E4E4E7] bg-white p-2 shadow-xl"
                  >
                    <p className="px-3 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
                      App Language
                    </p>
                    <div className="space-y-0.5">
                      {appLanguages.map((l) => {
                        const isSelected = l.code === activeAppLang.code
                        return (
                          <button
                            key={l.code}
                            type="button"
                            onClick={() => {
                              setAppLanguage(l.code)
                              langPop.setOpen(false)
                            }}
                            className={cn(
                              'flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] transition',
                              isSelected
                                ? 'bg-[#18181B] font-semibold text-white'
                                : 'text-[#18181B] hover:bg-[#F4F4F5]',
                            )}
                          >
                            <span>
                              {l.native === l.english ? l.english : `${l.native} · ${l.english}`}
                            </span>
                            {isSelected && <Check className="size-3.5 text-white" />}
                          </button>
                        )
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <Link
              to={paths.voiceAi}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] px-4 py-2 text-[13px] font-semibold !text-white no-underline transition hover:bg-[#27272A]"
            >
              <PhoneCall className="size-3.5 text-white" />
              <span>Quick AI Call</span>
            </Link>

            {/* Alerts Bell */}
            <div ref={bell.ref} className="relative">
              <button
                type="button"
                aria-label={`Alerts, ${alerts.length}`}
                onClick={() => bell.setOpen((o) => !o)}
                className="relative flex size-9 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#18181B] transition hover:bg-[#F4F4F5]"
              >
                <Bell className="size-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex min-w-[17px] items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-[17px] font-bold text-white tabular-nums">
                    {alerts.length}
                  </span>
                )}
              </button>
              <AnimatePresence>
                {bell.open && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="absolute top-full right-0 z-40 mt-2 w-[min(340px,calc(100vw-32px))] rounded-2xl border border-[#E4E4E7] bg-white p-2 shadow-xl"
                  >
                    <p className="px-3 pt-2 pb-1 text-[12px] font-bold uppercase tracking-wider text-[#71717A]">
                      Needs attention
                    </p>
                    {alerts.length === 0 && (
                      <p className="px-3 py-3 text-[13px] text-[#71717A]">All clear. Nothing needs you right now.</p>
                    )}
                    {alerts.map((a) => (
                      <button
                        key={`${a.title}-${a.cause}`}
                        type="button"
                        onClick={() => openAlert(a)}
                        className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F4F4F5]"
                      >
                        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', alertDot[a.tone])} />
                        <span>
                          <span className="block text-[13px] font-semibold text-[#18181B]">{a.title}</span>
                          <span className="block text-[12px] text-[#71717A] tabular-nums">{a.cause}</span>
                        </span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Shop Owner Super Admin Menu */}
            <div ref={profile.ref} className="relative">
              <button
                type="button"
                aria-label="Profile menu"
                onClick={() => profile.setOpen((o) => !o)}
                className="flex size-9 items-center justify-center rounded-full bg-[#18181B] text-[12px] font-bold text-white ring-2 ring-[#E4E4E7] transition hover:bg-[#27272A]"
              >
                {initials(ownerName)}
              </button>
              <AnimatePresence>
                {profile.open && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="absolute top-full right-0 z-40 mt-2 w-[260px] rounded-2xl border border-[#E4E4E7] bg-white p-2 shadow-xl"
                  >
                    <div className="border-b border-[#E4E4E7] px-3 pt-2 pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#18181B]">{ownerName}</p>
                        <span className="rounded-full bg-[#F4F4F5] px-2 py-0.5 text-[10px] font-bold text-[#18181B]">
                          Super Admin
                        </span>
                      </div>
                      {shop.owner?.mobile && (
                        <p className="text-[12px] text-[#71717A] tabular-nums">+91 {shop.owner.mobile}</p>
                      )}
                    </div>
                    <Link
                      to={paths.ownerProfile}
                      onClick={() => profile.setOpen(false)}
                      className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[#18181B] no-underline hover:bg-[#F4F4F5]"
                    >
                      <ShieldCheck className="size-4 text-[#18181B]" /> Profile &amp; Call Logs
                    </Link>
                    <Link
                      to={paths.settings}
                      onClick={() => profile.setOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[#18181B] no-underline hover:bg-[#F4F4F5]"
                    >
                      <Settings className="size-4 text-[#71717A]" /> Settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        signOut()
                        navigate(paths.landing)
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                    >
                      <LogOut className="size-4 text-[#71717A]" /> Sign out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="min-w-0 flex-1 px-6 py-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  )
}
