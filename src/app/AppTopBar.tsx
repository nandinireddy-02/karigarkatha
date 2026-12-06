import { AnimatePresence, motion } from 'framer-motion'
import { Bell, LogOut, Settings, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Logo } from '../components/Logo'
import { homeAlerts, type Alert } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { initials } from '../lib/format'
import { orderPaths, paths } from './paths'

/** Width of the desktop app content. */
export const appWrap = 'mx-auto w-full max-w-[1200px] px-5 sm:px-8'

/** Opens/closes a popover; closes on outside click and Escape. */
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

function Popover({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className={cn(
            'absolute top-full right-0 z-40 mt-2 origin-top-right rounded-[16px] border border-line bg-surface shadow-mock',
            className,
          )}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const alertDot: Record<Alert['tone'], string> = { danger: 'bg-danger', warning: 'bg-gold', neutral: 'bg-muted' }

/** App top bar: shop name left; alerts bell and profile menu right. */
export function AppTopBar() {
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)
  const signOut = useAppStore((s) => s.signOut)
  const alerts = useMemo(() => homeAlerts(orders, settlements, today()), [orders, settlements])
  const bell = usePopover()
  const profile = usePopover()
  const ownerName = shop.owner?.name || 'Shop owner'

  const openAlert = (a: Alert) => {
    bell.setOpen(false)
    const t = a.target
    navigate(t.kind === 'settle' ? paths.accounts : t.kind === 'risk' ? orderPaths.risk(t.orderNo) : orderPaths.detail(t.orderNo))
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
      <div className={cn(appWrap, 'flex h-[68px] items-center justify-between gap-4')}>
        <Link to={paths.home} className="flex min-w-0 items-center gap-3 text-ink no-underline">
          <Logo size={36} />
          <span className="min-w-0">
            <span className="block truncate font-heading text-[18px] leading-tight font-bold">{shop.name ?? 'Your shop'}</span>
            <span className="block truncate text-[12px] text-muted">
              {[shop.city, shop.state].filter(Boolean).join(', ') || 'KarigarKhata'}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <div ref={bell.ref} className="relative">
            <button
              type="button"
              aria-label={`Alerts, ${alerts.length}`}
              aria-expanded={bell.open}
              onClick={() => bell.setOpen((o) => !o)}
              className="relative flex size-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-ground"
            >
              <Bell className="size-[22px]" strokeWidth={1.9} aria-hidden="true" />
              {alerts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-[18px] font-bold text-on-dark tabular-nums">
                  {alerts.length}
                </span>
              )}
            </button>
            <Popover open={bell.open} className="w-[min(360px,calc(100vw-40px))] p-2">
              <p className="px-3 pt-2 pb-1 text-[13px] font-semibold text-muted">Needs attention</p>
              {alerts.length === 0 && <p className="px-3 py-3 text-[14px] text-muted">All clear. Nothing needs you right now.</p>}
              {alerts.map((a) => (
                <button
                  key={`${a.title}-${a.cause}`}
                  type="button"
                  onClick={() => openAlert(a)}
                  className="flex w-full items-start gap-3 rounded-[12px] px-3 py-2.5 text-left hover:bg-canvas"
                >
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', alertDot[a.tone])} />
                  <span>
                    <span className="block text-[14px] font-semibold">{a.title}</span>
                    <span className="block text-[13px] text-muted tabular-nums">{a.cause}</span>
                  </span>
                </button>
              ))}
            </Popover>
          </div>

          <div ref={profile.ref} className="relative">
            <button
              type="button"
              aria-label="Profile menu"
              aria-expanded={profile.open}
              onClick={() => profile.setOpen((o) => !o)}
              className="flex size-11 items-center justify-center rounded-full bg-primary text-[14px] font-bold text-gold-bright ring-offset-2 transition-shadow hover:ring-2 hover:ring-primary/30"
            >
              {initials(ownerName)}
            </button>
            <Popover open={profile.open} className="w-[260px] p-2">
              <div className="border-b border-line px-3 pt-2 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{ownerName}</p>
                  <span className="rounded-full bg-primary-tint px-2 py-0.5 text-[10px] font-bold text-primary">
                    Super Admin
                  </span>
                </div>
                {shop.owner?.mobile && <p className="text-[13px] text-muted tabular-nums">+91 {shop.owner.mobile}</p>}
              </div>
              <Link
                to={paths.ownerProfile}
                onClick={() => profile.setOpen(false)}
                className="mt-1 flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[14px] font-medium text-ink no-underline hover:bg-canvas"
              >
                <ShieldCheck className="size-[18px] text-primary" aria-hidden="true" /> Profile &amp; Call Logs
              </Link>
              <Link
                to={paths.settings}
                onClick={() => profile.setOpen(false)}
                className="flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[14px] font-medium text-ink no-underline hover:bg-canvas"
              >
                <Settings className="size-[18px] text-muted" aria-hidden="true" /> Settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  signOut()
                  navigate(paths.landing)
                }}
                className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[14px] font-medium hover:bg-canvas"
              >
                <LogOut className="size-[18px] text-muted" aria-hidden="true" /> Sign out
              </button>
            </Popover>
          </div>
        </div>
      </div>
    </header>
  )
}
