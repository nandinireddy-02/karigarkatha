import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { ClockGlyph, FingerprintGlyph, NotebookGlyph, WarningGlyph } from '../components/icons'
import { Logo } from '../components/Logo'
import { cn } from '../lib/cn'

/*
 * Intro page — rebuilt 1:1 from design-screens/Intro.html (the approved design).
 * "Get started" and "Sign in" open the Login screen.
 */

const wrap = 'mx-auto box-border w-full max-w-[1200px] px-8'
const eyebrow = 'text-[13px] font-bold uppercase tracking-[0.1em] text-gold'
const heading = 'font-heading tracking-[-0.01em]'
const btn =
  'inline-block rounded-button bg-primary px-[26px] py-[15px] font-body text-[16px] font-semibold text-on-dark no-underline transition-colors hover:bg-primary-dark hover:text-on-dark'
const btnGold =
  'inline-block rounded-button bg-gold-bright px-[26px] py-[15px] font-body text-[16px] font-semibold text-ink no-underline transition-[filter] hover:brightness-95'
const btn2 =
  'inline-block rounded-button border-[1.5px] border-primary bg-surface px-6 py-[14px] font-body text-[16px] font-semibold text-primary no-underline transition-colors hover:text-primary-dark'
const card = 'flex flex-col gap-2 rounded-panel border border-line bg-surface p-6'

export function IntroPage() {
  return (
    <div className="min-h-dvh w-full bg-surface font-body text-[16px] [line-height:normal] text-ink">
      <Header />
      <Hero />
      <Problem />
      <HowItWorks />
      <Different />
      <Business />
      <FinalCta />
    </div>
  )
}

function Header() {
  return (
    <header className="border-b border-line bg-surface">
      <div className={cn(wrap, 'flex flex-wrap items-center justify-between gap-4 py-[18px]')}>
        <Link to="/" className="flex items-center gap-[10px] text-ink no-underline" aria-label="KarigarKhata, home">
          <Logo size={36} />
          <span className="font-heading text-[20px] font-bold">KarigarKhata</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-7 text-[15px] font-medium">
          <a href="#how" className="text-muted no-underline">
            How it works
          </a>
          <a href="#different" className="text-muted no-underline">
            Why us
          </a>
          <a href="#business" className="text-muted no-underline">
            Business
          </a>
          <Link to={paths.login} className={cn(btn2, 'px-[18px] py-[9px] text-[15px]')}>
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  )
}

function Hero() {
  return (
    <section className="bg-canvas">
      <div className={cn(wrap, 'flex flex-wrap items-center gap-14 py-[88px]')}>
        <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-[22px]">
          <p className={eyebrow}>Fair gold tracking for jewellers &amp; karigars</p>
          <h1 className={cn(heading, 'text-[clamp(40px,9vw,56px)] leading-[1.05] font-bold')}>
            Every gram weighed by machine. Confirmed by both sides.
          </h1>
          <p className="max-w-[540px] text-[19px] leading-[1.5] text-muted">
            A shared gold account between a jeweller and each karigar — no notebooks, no disputes, no waiting to be paid.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to={paths.login} className={btn}>
              Get started
            </Link>
            <a href="#how" className={btn2}>
              See how it works
            </a>
          </div>
        </div>

        <div className="flex min-w-0 flex-[1_1_420px] items-end justify-center gap-6" aria-hidden="true">
          {/* Counter box */}
          <div className="flex w-[250px] flex-col gap-3 rounded-[20px] bg-device p-[18px] shadow-mock">
            <p className="text-[11px] font-semibold tracking-[0.08em] text-on-dark-soft">COUNTER BOX</p>
            <div className="flex flex-col gap-0.5 rounded-[8px] bg-oled p-3 font-mono text-oled-text">
              <p className="text-[11px]">SURESH D. · #A-121</p>
              <p className="text-[26px] font-bold">50.000 g</p>
              <p className="text-[11px]">THUMB OK · PRINTING</p>
            </div>
            <div className="flex items-center gap-[10px]">
              <span className="flex size-[52px] items-center justify-center rounded-button bg-device-pad text-gold-bright">
                <FingerprintGlyph size={28} />
              </span>
              <span className="flex-1 rounded-[8px] bg-success p-2 text-center text-[12px] font-bold text-on-dark">CONFIRM</span>
            </div>
          </div>

          {/* Karigar's phone — WhatsApp receipt */}
          <div className="w-[210px] overflow-hidden rounded-[30px] border-[6px] border-ink bg-surface shadow-mock">
            <div className="bg-whatsapp-header px-[14px] py-3 text-[13px] font-semibold text-on-dark">KarigarKhata</div>
            <div className="box-border flex h-[230px] flex-col gap-2 bg-whatsapp-chat p-3">
              <div className="rounded-[10px] bg-surface p-[10px] text-[12px] leading-[1.4]">
                <b>Receipt · #A-121</b>
                <br />
                You received <b>50.000 g</b> (22K). Due 10 Dec. Balance: <b>82.450 g</b>
              </div>
              <div className="rounded-[8px] bg-surface p-2 text-center text-[12px] font-semibold text-whatsapp-header">
                Check my balance
              </div>
              <p className="text-center text-[11px] text-muted">In his own language</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function SectionHead({ eyebrowText, title, maxW = 640, onPrimary = false }: {
  eyebrowText: string
  title: string
  maxW?: 640 | 680
  onPrimary?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-[10px]', maxW === 680 ? 'max-w-[680px]' : 'max-w-[640px]')}>
      <p className={cn(eyebrow, onPrimary && 'text-gold-bright')}>{eyebrowText}</p>
      <h2 className={cn(heading, 'text-[38px] font-bold')}>{title}</h2>
    </div>
  )
}

function Problem() {
  const items: Array<{ icon: ReactNode; tile: string; title: string; body: string }> = [
    {
      icon: <NotebookGlyph size={22} className="text-danger" />,
      tile: 'bg-danger-tint',
      title: 'One-sided notebooks',
      body: 'Only one side controls the record, so losses go unexplained.',
    },
    {
      icon: <WarningGlyph size={22} className="text-gold" />,
      tile: 'bg-gold-tint',
      title: 'Verbal wastage deals',
      body: 'Loss limits agreed by word lead to disputes at month end.',
    },
    {
      icon: <ClockGlyph size={22} className="text-ink" />,
      tile: 'bg-neutral-tint',
      title: 'Late orders, late pay',
      body: 'Wedding dates slip, and karigars wait weeks to be paid.',
    },
  ]
  return (
    <section>
      <div className={cn(wrap, 'flex flex-col gap-9 py-[88px]')}>
        <SectionHead eyebrowText="The problem" title="Gold moves on trust. The record doesn't." />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
          {items.map((it) => (
            <div key={it.title} className={card}>
              <div className={cn('flex size-11 items-center justify-center rounded-button', it.tile)}>{it.icon}</div>
              <h3 className={cn(heading, 'text-[19px] font-bold')}>{it.title}</h3>
              <p className="leading-[1.5] text-muted">{it.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  const steps = [
    ['01', 'Gold goes out', 'Scale reads the weight. Karigar confirms with his thumb.'],
    ['02', 'Work in progress', 'AI agent reminds him. He replies by voice.'],
    ['03', 'Piece comes back', 'Piece and scrap weighed. Thumb again.'],
    ['04', 'Automatic check', 'Extra loss is flagged to both sides.'],
    ['05', 'Settlement', 'Agent drafts it. Both approve before payment.'],
  ] as const
  return (
    <section id="how" className="bg-primary text-on-dark">
      <div className={cn(wrap, 'flex flex-col gap-10 py-[88px]')}>
        <SectionHead eyebrowText="How it works" title="One job, five steps, zero arguments." onPrimary />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
          {steps.map(([n, title, body]) => (
            <div key={n} className="flex flex-col gap-2 rounded-panel bg-primary-dark p-5">
              <span className="font-heading text-[28px] font-bold text-gold-bright">{n}</span>
              <h3 className={cn(heading, 'text-[17px] font-bold')}>{title}</h3>
              <p className="text-[14px] leading-[1.45] text-on-primary-soft">{body}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-panel bg-surface px-[26px] py-[22px] text-ink">
          <p className="font-semibold">Example · 50 g of 22K at 2% wastage</p>
          <div className="flex flex-wrap gap-7 tabular-nums">
            {[
              ['Given', '50.000 g'],
              ['Returned', '49.100 g'],
              ['Loss / allowed', '0.900 / 1.000 g'],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-[12px] text-muted">{label}</p>
                <p className="font-heading text-[22px] font-bold">{value}</p>
              </div>
            ))}
          </div>
          <span className="rounded-full bg-success-tint px-[14px] py-2 text-[14px] font-bold text-success">Closed cleanly</span>
        </div>
      </div>
    </section>
  )
}

function Different() {
  const rows = [
    ['Weight entry', 'Typed by staff', '✓ Straight from the scale'],
    ['Who sees the record', 'Jeweller only', '✓ Jeweller and karigar'],
    ["Karigar's proof", 'None, or a paper signature', '✓ Thumbprint every handover'],
    ['Settlement', "Jeweller's own calculation", '✓ AI draft, approved by both'],
  ] as const
  const row = 'grid grid-cols-[repeat(3,minmax(0,1fr))]'
  return (
    <section id="different">
      <div className={cn(wrap, 'flex flex-col gap-8 py-[88px]')}>
        <SectionHead eyebrowText="Why KarigarKhata" title="Existing software serves the jeweller. We serve both." maxW={680} />
        <div className="overflow-hidden rounded-panel border border-line" role="table" aria-label="Existing jewellery software compared with KarigarKhata">
          <div className={cn(row, 'bg-canvas text-[14px] font-semibold text-muted')} role="row">
            <p className="px-5 py-[14px]" role="columnheader" />
            <p className="px-5 py-[14px]" role="columnheader">
              Existing jewellery software
            </p>
            <p className="px-5 py-[14px] text-primary" role="columnheader">
              KarigarKhata
            </p>
          </div>
          {rows.map(([label, existing, ours]) => (
            <div key={label} className={cn(row, 'border-t border-line text-[15px]')} role="row">
              <p className="px-5 py-4 font-semibold" role="rowheader">
                {label}
              </p>
              <p className="px-5 py-4 text-muted" role="cell">
                {existing}
              </p>
              <p className="px-5 py-4 font-semibold text-success" role="cell">
                {ours}
              </p>
            </div>
          ))}
        </div>
        <p className="text-[13px] text-muted">Compared with tools such as TallyPrime and Online Munim.</p>
      </div>
    </section>
  )
}

function Business() {
  return (
    <section id="business" className="bg-canvas">
      <div className={cn(wrap, 'flex flex-col gap-8 py-[88px]')}>
        <SectionHead eyebrowText="Business & impact" title="Jewellers subscribe. Karigars use it free." maxW={680} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
          {[
            ['₹4,000–6,500', 'One-time counter box per shop, reusing the scale they already own'],
            ['~62%', "of India's jewellery market is unorganised — our core customers"],
            ['Free', 'for karigars, with a verified work record that opens bigger work and loans'],
          ].map(([value, body]) => (
            <div key={value} className={card}>
              <p className="font-heading text-[34px] font-bold text-primary">{value}</p>
              <p className="text-muted">{body}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4 text-[15px]">
          {['Fewer gold disputes and losses', 'Karigars paid on time, treated fairly', 'Wedding orders delivered on time'].map(
            (t) => (
              <p key={t} className="flex gap-[10px]">
                <b className="text-success">✓</b>
                {t}
              </p>
            ),
          )}
        </div>
        <details className="border-y border-line-strong">
          <summary className="cursor-pointer list-none py-[18px] text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
            More details: hardware, languages, technology ＋
          </summary>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6 pb-6 text-[14px] leading-[1.6] text-muted">
            <p>
              <b className="text-ink">Hardware.</b> ESP32, MAX3232 scale reader, R307 fingerprint sensor, 58 mm thermal printer,
              OLED display. Works offline and syncs later.
            </p>
            <p>
              <b className="text-ink">Any phone, any language.</b> WhatsApp, SMS, voice call or printed slip. Weights always stay
              as digits.
            </p>
            <p>
              <b className="text-ink">Market.</b> Only 15–20% of manufacturing units are organised (World Gold Council).
              Subscription price to be tested in the field.
            </p>
          </div>
        </details>
      </div>
    </section>
  )
}

function FinalCta() {
  return (
    <section className="bg-ink text-on-dark">
      <div className={cn(wrap, 'flex flex-wrap items-center justify-between gap-6 py-20')}>
        <div className="flex flex-col gap-[10px]">
          <h2 className={cn(heading, 'text-[36px] font-bold')}>Bring fairness to every gram.</h2>
          <p className="text-[17px] text-on-dark-soft">Set up your shop in minutes.</p>
        </div>
        <Link to={paths.login} className={btnGold}>
          Get started
        </Link>
      </div>
      <div className={cn(wrap, 'flex flex-wrap justify-between gap-3 border-t border-ink-line pt-5 pb-6 text-[13px] text-ink-muted')}>
        <p>© 2026 KarigarKhata</p>
        <p>Made for India&apos;s jewellers and karigars</p>
      </div>
    </section>
  )
}
