import { addDays, format } from 'date-fns'
import { AnimatePresence, motion } from 'framer-motion'
import { Coins, Scale, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { AuthTextField, FieldShell } from '../auth/fields'
import { KarigarAvatar } from '../components/KarigarCard'
import { PrimaryButton } from '../components/PrimaryButton'
import { SecondaryButton } from '../components/SecondaryButton'
import type { Karigar, Purity } from '../data/models'
import { balanceOf, ordersAwaitingGold } from '../data/selectors'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'
import { grams, shortDate } from '../lib/format'
import { timing } from '../theme/tokens'

const PURITIES: Purity[] = ['24K', '22K', '18K', '14K', '999', '925']
const QUICK_GRAMS = [5, 10, 25, 50]

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Side drawer to assign gold directly to a karigar (creates an order + goldOut ledger entry, or fulfills an awaiting order). */
export function AssignGoldPanel({
  karigar,
  onClose,
  onAssigned,
}: {
  karigar: Karigar | null
  onClose: () => void
  onAssigned: (result: { karigar: Karigar; orderNo: string; grams: number }) => void
}) {
  const orders = useAppStore((s) => s.orders)
  const ledger = useAppStore((s) => s.ledger)
  const createOrder = useAppStore((s) => s.createOrder)
  const startIssue = useAppStore((s) => s.startIssue)
  const updateIssue = useAppStore((s) => s.updateIssue)
  const commitIssue = useAppStore((s) => s.commitIssue)

  const awaiting = useMemo(
    () => (karigar ? ordersAwaitingGold(orders, karigar.id) : []),
    [orders, karigar],
  )
  const currentBalance = karigar ? balanceOf(ledger, karigar.id) : 0

  const [selectedOrderNo, setSelectedOrderNo] = useState<'__new__' | string>('__new__')
  const [weight, setWeight] = useState('')
  const [purity, setPurity] = useState<Purity>('22K')
  const [item, setItem] = useState('')
  const [wastage, setWastage] = useState('2')
  const [due, setDue] = useState(() => iso(addDays(today(), 14)))
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!karigar) return
    setSelectedOrderNo(awaiting[0]?.no ?? '__new__')
    setWeight('')
    setPurity(awaiting[0]?.purity ?? '22K')
    setItem('')
    setWastage(String(awaiting[0]?.wastagePct ?? 2))
    setDue(iso(awaiting[0]?.due ?? addDays(today(), 14)))
    setCustomerName('')
    setCustomerPhone('')
    setTouched(false)
  }, [karigar?.id])

  useEffect(() => {
    if (!karigar) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [karigar, onClose])

  const parsedWeight = Number(weight)
  const weightError =
    !weight.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0
      ? 'Enter gold weight in grams (e.g. 25.000)'
      : parsedWeight > 5000
        ? 'Weight seems too high — check grams'
        : null

  const parsedWastage = Number(wastage)
  const wastageError =
    Number.isNaN(parsedWastage) || parsedWastage < 0 || parsedWastage > 25
      ? 'Enter wastage between 0% and 25%'
      : null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!karigar) return
    setTouched(true)
    if (weightError || wastageError) return

    if (selectedOrderNo !== '__new__') {
      startIssue(karigar.id, selectedOrderNo)
      updateIssue({
        purity,
        wastagePct: parsedWastage,
        due: fromIso(due),
      })
      const res = commitIssue(parsedWeight, true)
      if (res) {
        onAssigned({ karigar, orderNo: res.orderNo, grams: parsedWeight })
      }
      return
    }

    const order = createOrder({
      karigarId: karigar.id,
      item: item.trim(),
      wedding: null,
      due: fromIso(due),
      weightGrams: parsedWeight,
      wastagePct: parsedWastage,
      purity,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
    })
    onAssigned({ karigar, orderNo: order.no, grams: parsedWeight })
  }

  return (
    <AnimatePresence>
      {karigar && (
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
            aria-labelledby="assign-gold-title"
            className="relative flex h-full w-full max-w-[480px] flex-col bg-surface shadow-mock"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.32, ease: timing.easeEmphasized }}
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-amber-50 text-gold">
                  <Coins className="size-5" aria-hidden="true" />
                </span>
                <h2 id="assign-gold-title" className="font-heading text-[20px] font-bold text-ink">
                  Assign gold
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <form noValidate onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto px-6 py-5">
              {/* Karigar summary */}
              <div className="mb-5 flex items-center justify-between rounded-2xl border border-line bg-canvas px-4 py-3">
                <div className="flex items-center gap-3">
                  <KarigarAvatar name={karigar.name} />
                  <div>
                    <p className="font-semibold text-ink">{karigar.name}</p>
                    {karigar.phone && (
                      <p className="text-[12px] text-muted tabular-nums">{karigar.phone}</p>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Current balance</p>
                  <p className="font-heading text-[16px] font-bold text-gold tabular-nums">
                    {grams(currentBalance)}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-5">
                {/* Existing awaiting order vs new order */}
                {awaiting.length > 0 && (
                  <FieldShell label="Assign to order">
                    <div className="flex flex-col gap-2">
                      {awaiting.map((o) => (
                        <button
                          key={o.no}
                          type="button"
                          onClick={() => {
                            setSelectedOrderNo(o.no)
                            setPurity(o.purity ?? '22K')
                            setWastage(String(o.wastagePct))
                            setDue(iso(o.due))
                          }}
                          className={cn(
                            'flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-colors',
                            selectedOrderNo === o.no
                              ? 'border-primary bg-primary-tint text-primary ring-1 ring-primary ring-inset'
                              : 'border-input-border hover:bg-canvas',
                          )}
                        >
                          <span className="font-semibold">
                            {o.no}
                            {o.item ? ` · ${o.item}` : ''}
                          </span>
                          <span className="text-[12px] text-muted">Due {shortDate(o.due)}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedOrderNo('__new__')}
                        className={cn(
                          'rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-colors',
                          selectedOrderNo === '__new__'
                            ? 'border-primary bg-primary-tint text-primary ring-1 ring-primary ring-inset'
                            : 'border-input-border text-ink hover:bg-canvas',
                        )}
                      >
                        + Create new job / order
                      </button>
                    </div>
                  </FieldShell>
                )}

                {/* Gold weight */}
                <div>
                  <AuthTextField
                    label="Gold weight (grams)"
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="e.g. 25.000"
                    autoFocus
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    error={touched ? weightError : null}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {QUICK_GRAMS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setWeight(String(g))}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 text-[12px] font-semibold tabular-nums transition-colors',
                          Number(weight) === g
                            ? 'border-primary bg-primary-tint text-primary'
                            : 'border-line bg-canvas text-muted hover:text-ink',
                        )}
                      >
                        +{g} g
                      </button>
                    ))}
                  </div>
                </div>

                {/* Purity */}
                <FieldShell label="Purity">
                  <div role="radiogroup" aria-label="Purity" className="grid grid-cols-3 gap-2">
                    {PURITIES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        role="radio"
                        aria-checked={p === purity}
                        onClick={() => setPurity(p)}
                        className={cn(
                          'rounded-button border py-2.5 text-[14px] font-semibold transition-colors',
                          p === purity
                            ? 'border-primary bg-primary-tint text-primary ring-1 ring-primary ring-inset'
                            : 'border-input-border hover:bg-canvas',
                        )}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </FieldShell>

                {/* Item description (only for new order) */}
                {selectedOrderNo === '__new__' && (
                  <AuthTextField
                    label="Item / job description (optional)"
                    placeholder="e.g. Bridal necklace, Gold bangles"
                    value={item}
                    onChange={(e) => setItem(e.target.value)}
                  />
                )}

                {/* Wastage & Due date */}
                <div className="grid grid-cols-2 gap-4">
                  <AuthTextField
                    label="Allowed wastage (%)"
                    type="number"
                    step="0.1"
                    min="0"
                    max="25"
                    value={wastage}
                    onChange={(e) => setWastage(e.target.value)}
                    error={touched ? wastageError : null}
                  />
                  <AuthTextField
                    label="Due date"
                    type="date"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </div>

                {/* Optional customer details for new order */}
                {selectedOrderNo === '__new__' && (
                  <div className="grid grid-cols-2 gap-4">
                    <AuthTextField
                      label="Customer name (optional)"
                      placeholder="e.g. Meera"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                    <AuthTextField
                      label="Customer phone (optional)"
                      type="tel"
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="mt-auto pt-6">
                <div className="grid grid-cols-2 gap-3">
                  <SecondaryButton label="Cancel" onClick={onClose} />
                  <PrimaryButton type="submit" label="Assign gold" />
                </div>
                <p className="mt-3 text-center text-[12px] text-muted">
                  Need live scale &amp; thumbprint?{' '}
                  <Link
                    to={paths.handoverGive}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <Scale className="size-3.5" aria-hidden="true" />
                    Use counter handover
                  </Link>
                </p>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
