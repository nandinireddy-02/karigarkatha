import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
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
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { paths } from '../app/paths'
import { appLanguages } from '../data/mock/demoData'
import { useAppStore } from '../data/store'
import { useThemeStore } from '../data/themeStore'
import { cn } from '../lib/cn'
import { initials } from '../lib/format'
import type { KarigarRtpStatsResponse } from './KarigarVoiceCallPanel'

const NAV_GROUPS = [
  {
    title: 'Core Operations',
    items: [
      { label: 'Home Overview', to: paths.home, icon: House, exact: true },
    ],
  },
  {
    title: 'AI & Automation',
    items: [
      { label: 'Voice AI Console', to: paths.voiceAi, icon: PhoneCall, exact: false },
      { label: 'Multi-Task Ops', to: paths.opsAgent, icon: Bot, exact: false },
    ],
  },
  {
    title: 'Finance & Admin',
    items: [
      { label: 'Super Admin & Logs', to: paths.ownerProfile, icon: ShieldCheck, exact: false },
      { label: 'Settings & Language', to: paths.settings, icon: Settings, exact: false },
    ],
  },
] as const

function getPageHeader(pathname: string): { title: string; subtitle: string } {
  if (pathname === '/app' || pathname === '/app/') {
    return { title: 'Home Overview', subtitle: 'Workshop gold ledger, active orders, and AI voice operations' }
  }
  if (pathname.startsWith('/app/voice-ai')) {
    return { title: 'Voice AI Console', subtitle: 'Live Asterisk ARI + Lyzr AI calling studio & transcripts' }
  }
  if (pathname.startsWith('/app/ops-agent')) {
    return { title: 'Multi-Task Ops Agent', subtitle: 'Auto-Pilot call-to-WhatsApp updates, wastage checks & settlements' }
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

type LiveAlert = {
  id: string
  tone: 'danger' | 'warning' | 'neutral'
  title: string
  cause: string
  to: string
  timestamp: string
}

const alertDot: Record<LiveAlert['tone'], string> = { danger: 'bg-danger', warning: 'bg-gold', neutral: 'bg-primary' }

export function SaaSLayout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const setAppLanguage = useAppStore((s) => s.setAppLanguage)
  const signOut = useAppStore((s) => s.signOut)
  const theme = useThemeStore((s) => s.theme)
  const toggleTheme = useThemeStore((s) => s.toggleTheme)

  const [mobileOpen, setMobileOpen] = useState(false)
  const [telemetry, setTelemetry] = useState<KarigarRtpStatsResponse | null>(null)
  const [liveAlerts, setLiveAlerts] = useState<LiveAlert[]>([])
  const [dismissedIds, setDismissedIds] = useState<string[]>([])

  const bell = usePopover()
  const langPop = usePopover()
  const profile = usePopover()
  const activeAppLang = appLanguages.find((l) => l.code === shop.appLanguage) ?? appLanguages[0]

  const alerts = useMemo(
    () => liveAlerts.filter((a) => !dismissedIds.includes(a.id)),
    [liveAlerts, dismissedIds],
  )
  const ownerName = shop.owner?.name || 'Shop owner'
  const header = getPageHeader(location.pathname)

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const [rtpRes, auditRes, callsRes] = await Promise.allSettled([
          fetch('/api/karigar-voice/rtp-stats'),
          fetch('/api/ops-agent/audit?limit=8'),
          fetch('/api/karigar-voice/call-logs?limit=5'),
        ])

        if (rtpRes.status === 'fulfilled' && rtpRes.value.ok) {
          const json = (await rtpRes.value.json()) as KarigarRtpStatsResponse
          if (!cancelled) setTelemetry(json)
        }

        const nextAlerts: LiveAlert[] = []

        if (auditRes.status === 'fulfilled' && auditRes.value.ok) {
          const auditJson = (await auditRes.value.json()) as {
            entries?: Array<{
              task_id?: string
              task_type?: string
              channel?: string
              status?: string
              summary?: string
              wedding_risk?: boolean
              timestamp?: string
            }>
          }
          for (const e of auditJson.entries ?? []) {
            if (!e.task_id || e.channel === 'consent_guard') continue
            const failed = e.status === 'failed' || e.status === 'error'
            nextAlerts.push({
              id: `audit-${e.task_id}`,
              tone: failed || e.wedding_risk ? 'danger' : e.status === 'skipped' ? 'warning' : 'neutral',
              title: `${e.channel === 'whatsapp' ? 'WhatsApp' : e.channel === 'sms' ? 'SMS' : 'Ops'} · ${e.status ?? 'updated'}`,
              cause: e.summary || e.task_type || 'Live dispatch update',
              to: paths.opsAgent,
              timestamp: e.timestamp ?? '',
            })
          }
        }

        if (callsRes.status === 'fulfilled' && callsRes.value.ok) {
          const callsJson = (await callsRes.value.json()) as {
            calls?: Array<{
              call_id?: string
              karigar_name?: string
              order_id?: string
              status?: string
              duration_seconds?: number
              timestamp?: string
            }>
          }
          for (const c of callsJson.calls ?? []) {
            if (!c.call_id) continue
            const failed = c.status === 'failed' || c.status === 'no_answer'
            nextAlerts.push({
              id: `call-${c.call_id}`,
              tone: failed ? 'warning' : 'neutral',
              title: `Voice AI · ${c.karigar_name || 'Karigar'}${c.order_id ? ` (${c.order_id})` : ''}`,
              cause: `${c.status ?? 'completed'}${c.duration_seconds ? ` · ${Math.round(c.duration_seconds)}s` : ''}`,
              to: paths.voiceAi,
              timestamp: c.timestamp ?? '',
            })
          }
        }

        nextAlerts.sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        if (!cancelled) setLiveAlerts(nextAlerts.slice(0, 10))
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

  const openAlert = (a: LiveAlert) => {
    bell.setOpen(false)
    navigate(a.to)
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
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-on-dark shadow-sm">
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
        <nav className="space-y-4 p-3" aria-label="Primary navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3.5 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon
                const isHomeCoreSub =
                  item.to === paths.home &&
                  (location.pathname.startsWith('/app/karigars') ||
                    location.pathname.startsWith('/app/people') ||
                    location.pathname.startsWith('/app/orders') ||
                    location.pathname.startsWith('/app/deadlines') ||
                    location.pathname.startsWith('/app/handover') ||
                    location.pathname.startsWith('/app/accounts') ||
                    location.pathname.startsWith('/app/settle'))

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.exact}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => {
                      const active = isActive || isHomeCoreSub
                      return cn(
                        'flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13.5px] font-medium no-underline transition-colors',
                        active
                          ? 'bg-primary font-semibold !text-white shadow-sm'
                          : 'text-muted hover:bg-canvas hover:text-ink',
                      )
                    }}
                  >
                    {({ isActive }) => {
                      const active = isActive || isHomeCoreSub
                      return (
                        <>
                          <Icon className={cn('size-[17px] shrink-0', active ? 'text-white' : 'text-muted')} />
                          <span className="truncate">{item.label}</span>
                        </>
                      )
                    }}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom System Telemetry Strip (compact) */}
      <div className="border-t border-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted">
            <span
              className={cn(
                'size-1.5 rounded-full',
                telemetry?.ari_ws_connected ? 'bg-[#22C55E]' : 'bg-[#F59E0B]',
              )}
            />
            ARI {telemetry?.ari_ws_connected ? 'On' : 'Off'}
          </span>
          <span className="text-muted">·</span>
          <span className="inline-flex items-center gap-1 font-medium text-muted">
            <Sparkles className="size-3 text-ink" />
            {telemetry?.rtp.lyzr_configured ? 'Lyzr' : 'No Lyzr'}
          </span>
          <span className="ml-auto rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink border border-line">
            1002
          </span>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-dvh w-full overflow-x-hidden bg-ground text-ink">
      {/* Collapsible Navigation Drawer (hidden by default on all screens) */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 h-full w-64 border-r border-line bg-surface shadow-xl"
            >
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="absolute top-4 right-3 rounded-lg p-1 text-muted hover:bg-canvas hover:text-ink"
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/95 px-6 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-canvas"
            >
              <Menu className="size-5" />
            </button>
            {location.pathname !== paths.home && location.pathname !== '/app/' && (
              <button
                type="button"
                aria-label="Go back"
                onClick={() => {
                  if (window.history.length > 1) navigate(-1)
                  else navigate(paths.home)
                }}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold text-ink transition hover:bg-canvas"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            <div className="min-w-0">
              <h1 className="truncate font-heading text-[16px] font-semibold leading-tight tracking-[-0.025em] text-ink">
                {header.title}
              </h1>
              <p className="hidden truncate text-[12px] text-muted sm:block">{header.subtitle}</p>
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
            <div ref={langPop.ref} data-no-translate="true" className="relative">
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
                                ? 'bg-primary font-semibold text-on-dark'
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
                    <div className="flex items-center justify-between px-3 pt-2 pb-1">
                      <p className="text-[12px] font-bold uppercase tracking-wider text-[#71717A]">
                        Live notifications
                      </p>
                      {alerts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDismissedIds((prev) => [...new Set([...prev, ...alerts.map((a) => a.id)])])}
                          className="text-[11px] font-semibold text-primary hover:underline"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    {alerts.length === 0 && (
                      <p className="px-3 py-3 text-[13px] text-[#71717A]">All clear. No live notifications right now.</p>
                    )}
                    {alerts.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => openAlert(a)}
                        className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F4F4F5]"
                      >
                        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', alertDot[a.tone])} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[#18181B]">{a.title}</span>
                          <span className="block line-clamp-2 text-[12px] text-[#71717A] tabular-nums">{a.cause}</span>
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
                className="flex size-9 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-dark ring-2 ring-line transition hover:bg-primary-dark"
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
        <main className="flex min-w-0 flex-1 flex-col px-6 py-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col">{children}</div>
        </main>
      </div>
    </div>
  )
}
