import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, Search, UserPlus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { karigarPaths } from '../app/paths'
import { KarigarAvatar } from '../components/KarigarCard'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import { channelShort, karigarSummary } from '../data/selectors'
import { useAppStore } from '../data/store'
import { SectionFrame } from '../home/SectionPage'
import { cn } from '../lib/cn'
import { grams } from '../lib/format'
import { timing } from '../theme/tokens'
import { KarigarForm } from './KarigarForm'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const cols = 'md:grid md:grid-cols-[minmax(0,1fr)_130px_140px_90px_20px] md:items-center md:gap-5'

/** Karigars — every karigar with language, channel, open jobs, balance and flags; add one in a side panel. */
export function PeoplePage() {
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return karigars
      .filter((k) => !q || k.name.toLowerCase().includes(q))
      .map((k) => ({ k, ...karigarSummary(orders, ledger, k.id) }))
  }, [karigars, orders, ledger, query])

  return (
    <SectionFrame id="people">
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block w-full sm:max-w-[360px]">
            <span className="sr-only">Search karigars</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search karigars…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-button border border-input-border bg-surface py-3 pr-4 pl-11 text-[15px] font-medium placeholder:text-muted/70 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center justify-center gap-2 rounded-button bg-primary px-5 py-3 text-[15px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
          >
            <UserPlus className="size-[18px]" aria-hidden="true" /> Add karigar
          </button>
        </div>

        <AnimatePresence>
          {added && (
            <motion.p
              role="status"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-[14px] border border-success-border bg-success-tint px-4 py-3 text-[14px] font-semibold text-success"
            >
              {added.name} added · gold account opened at {grams(0)}
            </motion.p>
          )}
        </AnimatePresence>

        <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
          <div className={cn(cols, 'hidden border-b border-line px-6 py-3 text-[13px] font-semibold text-muted')}>
            <span>Karigar</span>
            <span>Open jobs</span>
            <span className="text-right">Balance</span>
            <span>Flags</span>
            <span />
          </div>
          <ul>
            {rows.map(({ k, openJobs, flags, balance }) => (
              <li key={k.id} className="border-b border-line last:border-b-0">
                <Link
                  to={karigarPaths.account(k.id)}
                  className={cn(
                    cols,
                    'group flex items-center gap-4 px-5 py-4 text-ink no-underline transition-colors hover:bg-canvas hover:text-ink sm:px-6',
                    added?.id === k.id && 'bg-primary-tint',
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3.5">
                    <KarigarAvatar name={k.name} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{k.name}</span>
                      <span className="block text-[13px] text-muted">
                        {[k.language, channelShort(k)].filter(Boolean).join(' · ')}
                      </span>
                      {/* compact facts on phones */}
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted md:hidden">
                        {openJobs > 0 ? count(openJobs, 'open job', 'open jobs') : 'No open jobs'}
                        {flags > 0 && <FlagBadge n={flags} />}
                      </span>
                    </span>
                  </span>
                  <span className="hidden text-[15px] md:block">{openJobs > 0 ? count(openJobs, 'job', 'jobs') : <span className="text-muted">—</span>}</span>
                  <b className="shrink-0 text-right text-[16px] tabular-nums">{grams(balance)}</b>
                  <span className="hidden md:block">{flags > 0 ? <FlagBadge n={flags} /> : <span className="text-muted">—</span>}</span>
                  <ChevronRight
                    className="hidden size-5 text-muted transition-transform group-hover:translate-x-0.5 md:block"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p className="px-6 py-10 text-center text-[15px] text-muted">No karigar matches “{query}”.</p>}
        </div>
      </section>

      <AddKarigarPanel
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(k) => {
          setAdding(false)
          setQuery('')
          setAdded(k)
        }}
      />
    </SectionFrame>
  )
}

function FlagBadge({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center rounded-full bg-danger-tint px-2.5 py-1 text-[12px] font-semibold text-danger">
      {count(n, 'flag', 'flags')}
    </span>
  )
}

/** Side panel (slides in from the right) to add a karigar without leaving the list. */
function AddKarigarPanel({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: (k: { id: string; name: string }) => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-karigar-title"
            className="relative flex h-full w-full max-w-[480px] flex-col bg-surface shadow-mock"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.32, ease: timing.easeEmphasized }}
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <h2 id="add-karigar-title" className="font-heading text-[22px] font-bold">
                Add karigar
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-6">
              <KarigarForm compact autoFocus onSaved={(k) => onSaved({ id: k.id, name: k.name })}>
                <div className="mt-8 grid grid-cols-2 gap-3">
                  <SecondaryButton label="Cancel" onClick={onClose} />
                  <PrimaryButton type="submit" label="Save karigar" />
                </div>
              </KarigarForm>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
