import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { CheckGlyph, ClockGlyph, FingerprintGlyph, NotebookGlyph, WarningGlyph } from '../components/icons'
import { Logo } from '../components/Logo'
import { cn } from '../lib/cn'
import { timing } from '../theme/tokens'
import { HeroVisual } from './HeroVisual'
import { useCountUp, useSeen } from './hooks'
import { Reveal } from './motion'
import { Pricing } from './Pricing'

/*
 * Landing page. Every fact comes from LANDING.md — no invented numbers, customers or prices.
 * Desktop-first: big type and generous whitespace, collapsing to one column on phones.
 */

const wrap = 'mx-auto w-full max-w-[1240px] px-6 sm:px-10'
const eyebrow = 'text-[13px] font-bold uppercase tracking-[0.14em] text-gold'
const h2 = 'font-heading text-[clamp(32px,4.2vw,54px)] leading-[1.05] font-bold tracking-[-0.02em]'
const btnBase =
  'inline-flex items-center justify-center rounded-button font-body font-semibold no-underline transition-colors duration-150'
const btnPrimary = cn(btnBase, 'bg-primary px-7 py-4 text-[16px] text-on-dark hover:bg-primary-dark hover:text-on-dark')
const btnGhost = cn(btnBase, 'border-[1.5px] border-primary bg-surface px-7 py-[14.5px] text-[16px] text-primary hover:bg-primary-tint')

export function LandingPage() {
  return (
    <div className="min-h-dvh w-full scroll-smooth bg-surface font-body text-[16px] [line-height:normal] text-ink">
      <Nav />
      <main>
        <Hero />
        <Problem />
        <Steps />
        <WhyUs />
        <Stats />
        <Pricing />
        <Cta />
      </main>
      <Footer />
    </div>
  )
}

function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-md">
      <div className={cn(wrap, 'flex h-[72px] items-center justify-between gap-6')}>
        <Link to={paths.landing} className="flex items-center gap-2.5 text-ink no-underline" aria-label="KarigarKhata, home">
          <Logo size={36} />
          <span className="font-heading text-[20px] font-bold">KarigarKhata</span>
        </Link>
        <nav aria-label="Sections" className="hidden items-center gap-9 text-[15px] font-medium text-muted md:flex">
          <a href="#problem" className="no-underline hover:text-ink">
            Problem
          </a>
          <a href="#how" className="no-underline hover:text-ink">
            How it works
          </a>
          <a href="#why" className="no-underline hover:text-ink">
            Why us
          </a>
          <a href="#pricing" className="no-underline hover:text-ink">
            Pricing
          </a>
        </nav>
        <div className="flex items-center gap-2 sm:gap-5">
          <Link to={paths.signIn} className="px-2 py-2 text-[15px] font-semibold text-ink no-underline hover:text-primary">
            Sign in
          </Link>
          <Link to={paths.signUp} className={cn(btnBase, 'bg-primary px-5 py-3 text-[15px] text-on-dark hover:bg-primary-dark hover:text-on-dark')}>
            Sign up
          </Link>
        </div>
      </div>
    </header>
  )
}

function Hero() {
  const line = {
    hidden: { opacity: 0, y: 24 },
    show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.7, ease: timing.easeEmphasized, delay: 0.08 * i } }),
  }
  return (
    <section className="overflow-hidden">
      <div className={cn(wrap, 'grid items-center gap-14 pt-16 pb-24 lg:grid-cols-[1.05fr_1fr] lg:pt-24 lg:pb-32')}>
        <div className="flex flex-col gap-7">
          <motion.p className={eyebrow} variants={line} initial="hidden" animate="show" custom={0}>
            Fair gold tracking for jewellers and karigars
          </motion.p>
          <motion.h1
            className="font-heading text-[clamp(44px,6.4vw,86px)] leading-[0.98] font-bold tracking-[-0.03em]"
            variants={line}
            initial="hidden"
            animate="show"
            custom={1}
          >
            Every gram weighed by machine. <span className="text-primary">Confirmed by both sides.</span>
          </motion.h1>
          <motion.p
            className="max-w-[540px] text-[clamp(17px,1.5vw,20px)] leading-[1.55] text-muted"
            variants={line}
            initial="hidden"
            animate="show"
            custom={2}
          >
            A shared gold account between a jeweller and each karigar. The scale sends the weight, his thumbprint
            confirms it, and both see the same record.
          </motion.p>
          <motion.div className="flex flex-wrap gap-3" variants={line} initial="hidden" animate="show" custom={3}>
            <Link to={paths.signUp} className={btnPrimary}>
              Sign up your shop
            </Link>
            <a href="#how" className={btnGhost}>
              See how it works
            </a>
          </motion.div>
          <motion.p className="text-[14px] text-muted" variants={line} initial="hidden" animate="show" custom={4}>
            Free for karigars · no app for him to install
          </motion.p>
        </div>
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, delay: 0.2 }}>
          <HeroVisual />
        </motion.div>
      </div>
    </section>
  )
}

function SectionHead({ kicker, title, lead, light = false }: { kicker: string; title: ReactNode; lead?: string; light?: boolean }) {
  return (
    <Reveal className="flex max-w-[760px] flex-col gap-4">
      <p className={cn(eyebrow, light && 'text-gold-bright')}>{kicker}</p>
      <h2 className={h2}>{title}</h2>
      {lead && <p className={cn('text-[18px] leading-[1.55]', light ? 'text-on-primary-soft' : 'text-muted')}>{lead}</p>}
    </Reveal>
  )
}

const problems = [
  { icon: NotebookGlyph, title: 'One side keeps the record', text: 'Gold goes out by weight, but the only record is a notebook or slip that one side controls.' },
  { icon: WarningGlyph, title: 'Wastage agreed by word', text: 'Normal loss while making jewellery is agreed verbally, so numbers rarely match.' },
  { icon: ClockGlyph, title: 'Deadlines chased by phone', text: 'Follow-ups are calls, accounts wait for month end, and mistakes multiply across shops.' },
]

function Problem() {
  return (
    <section id="problem" className="scroll-mt-20 bg-canvas py-24 lg:py-32">
      <div className={cn(wrap, 'flex flex-col gap-14')}>
        <SectionHead
          kicker="The problem"
          title="When the numbers don't match, the karigar usually loses."
          lead="Unexplained gold losses, disputes, missed wedding dates and karigars waiting weeks to be paid."
        />
        <div className="grid gap-5 md:grid-cols-3">
          {problems.map((p, i) => (
            <Reveal key={p.title} delay={0.08 * i} className="flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-8">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-gold-tint text-gold">
                <p.icon size={24} />
              </span>
              <h3 className="font-heading text-[22px] font-bold">{p.title}</h3>
              <p className="text-[16px] leading-[1.55] text-muted">{p.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

const steps = [
  { title: 'Gold goes out', text: 'The scale reads the weight. He confirms with his thumb; a slip prints and a receipt reaches his phone.' },
  { title: 'Work in progress', text: 'The AI agent sends reminders. He can reply with a voice note like “2 more days”.' },
  { title: 'Piece comes back', text: 'Finished piece and leftover scrap are weighed, and he confirms with his thumb again.' },
  { title: 'Automatic check', text: 'Gold given vs returned vs allowed wastage. Extra loss is flagged to both sides.' },
  { title: 'Month-end settlement', text: 'The agent drafts the statement. Both approve before any payment.' },
]

function Steps() {
  return (
    <section id="how" className="scroll-mt-20 py-24 lg:py-32">
      <div className={cn(wrap, 'flex flex-col gap-14')}>
        <SectionHead kicker="How it works" title="One job, five steps. Every gram on record." />
        <ol className="relative grid gap-8 md:grid-cols-5 md:gap-6">
          <span aria-hidden="true" className="absolute top-6 right-[10%] left-[10%] hidden h-px bg-line md:block" />
          {steps.map((s, i) => (
            <motion.li
              key={s.title}
              className="relative flex flex-col gap-3"
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.7, ease: timing.easeEmphasized, delay: 0.08 * i }}
            >
              <span className="relative flex size-12 items-center justify-center rounded-full bg-primary font-heading text-[18px] font-bold text-gold-bright">
                {i + 1}
              </span>
              <h3 className="font-heading text-[20px] font-bold">{s.title}</h3>
              <p className="text-[15px] leading-[1.55] text-muted">{s.text}</p>
            </motion.li>
          ))}
        </ol>
        <Reveal className="flex flex-col gap-2 rounded-[20px] border border-gold-border bg-gold-tint px-8 py-6 md:flex-row md:items-center md:gap-8">
          <p className="text-[13px] font-bold tracking-[0.12em] text-gold-text uppercase">Like a bank account, in grams</p>
          <p className="text-[16px] leading-[1.55] text-gold-deep tabular-nums">
            50 g of 22K at 2% wastage allows up to 1.000 g loss. Necklace 48.200 g + scrap 0.900 g back → 0.900 g loss →
            the order closes cleanly.
          </p>
        </Reveal>
      </div>
    </section>
  )
}

const compare: Array<[string, string, string]> = [
  ['Who enters the weight', 'Staff type it in', 'The scale sends it automatically'],
  ['Who sees the record', 'Jeweller only', 'Jeweller and karigar'],
  ["Karigar's confirmation", 'None, or a signature on paper', 'Thumbprint on every handover'],
  ['Follow-ups', 'Phone calls', 'AI agent on WhatsApp, voice, in his language'],
  ['Settlement', "Jeweller's own calculation", 'Drafted by the agent, approved by both'],
]

function WhyUs() {
  return (
    <section id="why" className="scroll-mt-20 bg-primary py-24 text-on-dark lg:py-32">
      <div className={cn(wrap, 'grid gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-start')}>
        <div className="flex flex-col gap-8">
          <SectionHead
            light
            kicker="Why us"
            title="Existing software tracks job work. Only the jeweller sees it."
            lead="KarigarKhata puts both sides on the same record, with proof neither side can quietly change."
          />
          <Reveal className="flex flex-col gap-3 text-[16px] text-on-primary-soft">
            {[
              'Counter box reads the scale you already own',
              'Each entry is hash-linked; corrections are new entries both see',
              'Works offline and syncs when the internet returns',
            ].map((t) => (
              <p key={t} className="flex items-start gap-3">
                <span className="mt-0.5 text-gold-bright">
                  <CheckGlyph size={18} />
                </span>
                {t}
              </p>
            ))}
          </Reveal>
        </div>
        <Reveal delay={0.1} className="overflow-hidden rounded-[20px] bg-surface text-ink">
          <table className="w-full border-collapse text-left text-[15px]">
            <thead>
              <tr className="border-b border-line text-[13px] text-muted">
                <th className="w-[30%] px-6 py-4 font-medium" scope="col">
                  <span className="sr-only">Topic</span>
                </th>
                <th className="px-4 py-4 font-medium" scope="col">
                  Existing jewellery software
                </th>
                <th className="bg-primary-tint px-6 py-4 font-bold text-primary" scope="col">
                  KarigarKhata
                </th>
              </tr>
            </thead>
            <tbody>
              {compare.map(([topic, old, ours]) => (
                <tr key={topic} className="border-b border-line last:border-b-0">
                  <th scope="row" className="px-6 py-4 font-semibold">
                    {topic}
                  </th>
                  <td className="px-4 py-4 text-muted">{old}</td>
                  <td className="bg-primary-tint px-6 py-4 font-semibold">{ours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
      </div>
    </section>
  )
}

const inr = (n: number) => Math.round(n).toLocaleString('en-IN')

/** One big number that counts up when it scrolls into view. `to` is the optional upper end of a range. */
function Stat({
  from,
  to,
  format,
  label,
  source,
}: {
  from: number
  to?: number
  format: (a: number, b: number) => string
  label: string
  source?: string
}) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const a = useCountUp(from, seen)
  const b = useCountUp(to ?? 0, seen)
  return (
    <div ref={ref} className="flex flex-col gap-3 border-t-2 border-primary pt-6">
      <p className="font-heading text-[clamp(44px,5.6vw,76px)] leading-none font-bold tracking-[-0.03em] text-primary tabular-nums">
        {format(a, b)}
      </p>
      <p className="text-[17px] leading-[1.5] font-medium">{label}</p>
      {source && <p className="text-[13px] text-muted">{source}</p>}
    </div>
  )
}

function Stats() {
  return (
    <section id="numbers" className="py-24 lg:py-32">
      <div className={cn(wrap, 'flex flex-col gap-14')}>
        <SectionHead kicker="The numbers" title="A big market that still runs on notebooks." />
        <div className="grid gap-10 md:grid-cols-3">
          <Stat from={62} format={(a) => `${Math.round(a)}%`} label="of India's jewellery market is held by the unorganised sector" />
          <Stat
            from={15}
            to={20}
            format={(a, b) => `${Math.round(a)}–${Math.round(b)}%`}
            label="of manufacturing units are organised, and large players increasingly work only with them"
            source="World Gold Council"
          />
          <Stat
            from={4000}
            to={6500}
            format={(a, b) => `₹${inr(a)}–${inr(b)}`}
            label="estimated cost of one counter box per shop, reusing the scale it already owns"
            source="Rough estimate"
          />
        </div>
      </div>
    </section>
  )
}

function Cta() {
  return (
    <section className="pb-24 lg:pb-32">
      <div className={wrap}>
        <Reveal className="flex flex-col items-start gap-8 rounded-[32px] bg-ink px-8 py-14 text-on-dark sm:px-14 lg:flex-row lg:items-center lg:justify-between lg:py-20">
          <div className="flex max-w-[640px] flex-col gap-4">
            <span className="flex size-14 items-center justify-center rounded-[16px] bg-primary text-gold-bright">
              <FingerprintGlyph size={28} />
            </span>
            <h2 className={h2}>Know where every gram is.</h2>
            <p className="text-[18px] leading-[1.55] text-on-dark-soft">
              Fewer disputes, orders on time, karigars paid faster. Set up your shop with one counter box.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to={paths.signUp} className={cn(btnBase, 'bg-gold-bright px-8 py-4 text-[16px] text-ink hover:brightness-95 hover:text-ink')}>
              Sign up your shop
            </Link>
            <Link to={paths.signIn} className={cn(btnBase, 'border-[1.5px] border-on-dark-line px-8 py-[14.5px] text-[16px] text-on-dark hover:bg-on-dark-line hover:text-on-dark')}>
              Sign in
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-line py-10">
      <div className={cn(wrap, 'flex flex-col gap-6 text-[14px] text-muted md:flex-row md:items-center md:justify-between')}>
        <div className="flex items-center gap-2.5">
          <Logo size={36} />
          <div>
            <p className="font-heading text-[16px] font-bold text-ink">KarigarKhata</p>
            <p>Fair gold tracking for jewellers and karigars</p>
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-6">
          <a href="#how" className="no-underline hover:text-ink">
            How it works
          </a>
          <a href="#why" className="no-underline hover:text-ink">
            Why us
          </a>
          <a href="#pricing" className="no-underline hover:text-ink">
            Pricing
          </a>
          <Link to={paths.signIn} className="text-muted no-underline hover:text-ink">
            Sign in
          </Link>
          <Link to={paths.signUp} className="text-muted no-underline hover:text-ink">
            Sign up
          </Link>
        </nav>
        <p>First month free · always free for karigars</p>
      </div>
    </footer>
  )
}
