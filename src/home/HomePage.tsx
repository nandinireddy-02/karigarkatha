import { format } from 'date-fns'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Coins,
  ReceiptText,
  Send,
  Users,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { today } from '../data/services/clock'
import { useAppStore } from '../data/store'
import { grams, greeting } from '../lib/format'
import { sendOwnerMorningBriefing } from '../services/opsAgentApi'
import { timing } from '../theme/tokens'
import { useHomeStats } from './sections'

/** Executive Home Overview — Greeting Header and 3 Core Operations cards (Gold handover, Orders & Jobs, Karigar Directory). */
export function HomePage() {
  const owner = useAppStore((s) => s.shop.owner)
  const karigars = useAppStore((s) => s.karigars)
  const orders = useAppStore((s) => s.orders)
  const settlements = useAppStore((s) => s.settlements)
  const syncOrderProgressFromAI = useAppStore((s) => s.syncOrderProgressFromAI)

  const [hello] = useState(() => greeting(new Date()))
  const [briefingBusy, setBriefingBusy] = useState(false)
  const [briefingNotice, setBriefingNotice] = useState<string | null>(null)
  const stats = useHomeStats()
  const first = owner?.name.split(' ')[0]

  useEffect(() => {
    void syncOrderProgressFromAI()
  }, [syncOrderProgressFromAI])

  const handleMorningBriefing = async () => {
    setBriefingBusy(true)
    setBriefingNotice(null)
    try {
      const kNameMap = new Map(karigars.map((k) => [k.id, k.name]))
      const payloadOrders = orders
        .filter((o) => o.status !== 'returned')
        .map((o) => ({
          order_no: o.no,
          karigar_name: kNameMap.get(o.karigarId) ?? 'Karigar',
          due_date: o.due.toISOString().slice(0, 10),
          wedding_date: o.wedding ? o.wedding.toISOString().slice(0, 10) : null,
          status: o.status,
        }))
      const ownerPhone = owner?.mobile?.trim() || null
      const res = await sendOwnerMorningBriefing({
        owner_phone: ownerPhone,
        orders: payloadOrders,
        dry_run: !ownerPhone,
      })
      if (res.sent) {
        setBriefingNotice('✓ Briefing sent to WhatsApp')
      } else if (res.dry_run) {
        setBriefingNotice(`✓ Briefing prepared (${res.due_count} due, ${res.rag_delay_alerts.length} RAG delays)`)
      } else {
        setBriefingNotice(res.error || 'Briefing dispatch failed')
      }
    } catch (err) {
      setBriefingNotice(err instanceof Error ? err.message : 'Failed to send briefing')
    } finally {
      setBriefingBusy(false)
    }
  }

  const openOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'returned').length,
    [orders],
  )
  const waitingForGoldCount = useMemo(
    () => orders.filter((o) => o.status === 'new').length,
    [orders],
  )
  const inProgressJobsCount = useMemo(
    () => orders.filter((o) => o.status === 'inProgress').length,
    [orders],
  )
  const pendingSettlementsCount = useMemo(
    () => settlements.filter((s) => s.status !== 'paid').length,
    [settlements],
  )

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 pt-1">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-muted">{format(today(), 'EEEE, d MMMM')}</p>
          <h2 className="font-heading text-[24px] font-bold tracking-tight text-ink sm:text-[28px]">
            {hello}
            {first ? `, ${first}` : ''}
          </h2>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            disabled={briefingBusy}
            onClick={() => void handleMorningBriefing()}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-primary transition-colors hover:bg-primary-tint disabled:opacity-60"
          >
            <Send className="size-3.5" aria-hidden="true" />
            {briefingBusy ? 'Sending Briefing…' : 'Send Morning Briefing'}
          </button>
          {briefingNotice && (
            <p className="text-[12px] font-medium text-primary">{briefingNotice}</p>
          )}
        </div>
      </div>

      {/* 4 Core Operations Cards (Gold handover, Orders & Jobs, Karigar Directory, Gold Settlement) */}
      <section aria-label="Core Operations" className="grid gap-4 sm:grid-cols-2">
        <motion.div
          className="group"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0, ease: timing.easeEmphasized }}
          whileHover={{ y: -3 }}
        >
          <Link
            to={paths.handover}
            className="flex h-full min-h-[196px] flex-col justify-between gap-5 rounded-[24px] border border-primary bg-primary p-6 text-on-dark no-underline transition-shadow duration-300 hover:text-on-dark group-hover:shadow-mock"
          >
            <div className="flex items-start justify-between">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-primary-dark text-gold-bright transition-transform duration-300 group-hover:scale-105">
                <Coins className="size-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-primary-dark transition-transform duration-300 group-hover:translate-x-1">
                <ArrowRight className="size-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-heading text-[22px] font-bold tracking-[-0.02em] sm:text-[24px]">
                Gold handover
              </h2>
              <p className="text-[13.5px] leading-[1.5] text-on-primary-soft">
                Give gold to a karigar or receive a finished piece. Every handover is weighed and confirmed by thumb.
              </p>
              <p className="pt-0.5 text-[13px] font-semibold text-gold-bright">
                {waitingForGoldCount} waiting · {inProgressJobsCount} open with karigars
              </p>
            </div>
          </Link>
        </motion.div>

        <motion.div
          className="group"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.06, ease: timing.easeEmphasized }}
          whileHover={{ y: -3 }}
        >
          <Link
            to={paths.deadlines}
            className="flex h-full min-h-[196px] flex-col justify-between gap-5 rounded-[24px] border border-line bg-surface p-6 text-ink no-underline transition-shadow duration-300 hover:text-ink group-hover:shadow-mock"
          >
            <div className="flex items-start justify-between">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-primary-tint text-primary transition-transform duration-300 group-hover:scale-105">
                <ReceiptText className="size-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-canvas transition-transform duration-300 group-hover:translate-x-1">
                <ArrowRight className="size-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-heading text-[22px] font-bold tracking-[-0.02em] sm:text-[24px]">
                Orders &amp; Jobs
              </h2>
              <p className="text-[13.5px] leading-[1.5] text-muted">
                Track deadlines, wedding risk alerts, and workshop progress across every active jewellery order.
              </p>
              <p className="pt-0.5 text-[13px] font-semibold text-primary">
                {openOrdersCount} active {openOrdersCount === 1 ? 'order' : 'orders'} · {stats.dueThisWeek} due this week
              </p>
            </div>
          </Link>
        </motion.div>

        <motion.div
          className="group"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.12, ease: timing.easeEmphasized }}
          whileHover={{ y: -3 }}
        >
          <Link
            to={paths.people}
            className="flex h-full min-h-[196px] flex-col justify-between gap-5 rounded-[24px] border border-line bg-surface p-6 text-ink no-underline transition-shadow duration-300 hover:text-ink group-hover:shadow-mock"
          >
            <div className="flex items-start justify-between">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-primary-tint text-primary transition-transform duration-300 group-hover:scale-105">
                <Users className="size-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-canvas transition-transform duration-300 group-hover:translate-x-1">
                <ArrowRight className="size-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-heading text-[22px] font-bold tracking-[-0.02em] sm:text-[24px]">
                Karigar Directory
              </h2>
              <p className="text-[13.5px] leading-[1.5] text-muted">
                View gold balances, place AI voice calls, send WhatsApp or SMS updates, and manage khata accounts.
              </p>
              <p className="pt-0.5 text-[13px] font-semibold text-primary">
                {karigars.length} {karigars.length === 1 ? 'karigar' : 'karigars'} · {grams(stats.totalGrams)} out
              </p>
            </div>
          </Link>
        </motion.div>

        <motion.div
          className="group"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.18, ease: timing.easeEmphasized }}
          whileHover={{ y: -3 }}
        >
          <Link
            to={paths.accounts}
            className="flex h-full min-h-[196px] flex-col justify-between gap-5 rounded-[24px] border border-line bg-surface p-6 text-ink no-underline transition-shadow duration-300 hover:text-ink group-hover:shadow-mock"
          >
            <div className="flex items-start justify-between">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-primary-tint text-primary transition-transform duration-300 group-hover:scale-105">
                <Wallet className="size-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-canvas transition-transform duration-300 group-hover:translate-x-1">
                <ArrowRight className="size-4" aria-hidden="true" />
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-heading text-[22px] font-bold tracking-[-0.02em] sm:text-[24px]">
                Gold Settlement
              </h2>
              <p className="text-[13.5px] leading-[1.5] text-muted">
                Review monthly labour bills, gold closing balances, adjustments, and karigar settlement status.
              </p>
              <p className="pt-0.5 text-[13px] font-semibold text-primary">
                {pendingSettlementsCount} pending · {karigars.length} karigar accounts
              </p>
            </div>
          </Link>
        </motion.div>
      </section>
    </div>
  )
}
