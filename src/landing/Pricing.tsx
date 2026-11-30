import { Link } from 'react-router-dom'

import { paths } from '../app/paths'
import { CheckGlyph } from '../components/icons'
import { cn } from '../lib/cn'
import { Reveal } from './motion'

/** Plans and prices as given by the product owner. */
type Plan = { name: string; price: string; karigars: string; staff: string; support: string; popular?: boolean }

const plans: Plan[] = [
  { name: 'Starter', price: '₹499', karigars: 'Up to 5 karigars', staff: '1 staff account', support: 'Email support' },
  { name: 'Growth', price: '₹999', karigars: 'Up to 20 karigars', staff: '3 staff accounts', support: 'Priority support', popular: true },
  { name: 'Premium', price: '₹1,999', karigars: 'Unlimited karigars', staff: 'Unlimited staff', support: 'Dedicated support' },
]

/** Feature rows; `from` is the first plan (0 = Starter) that includes it. */
const features: Array<{ label: string; from: 0 | 1 | 2 }> = [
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

const btn = 'inline-flex w-full items-center justify-center rounded-button px-6 py-3.5 text-[15px] font-semibold no-underline transition-colors duration-150'

export function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-20 bg-canvas py-24 lg:py-32">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-12 px-6 sm:px-10">
        <Reveal className="flex max-w-[760px] flex-col gap-4">
          <p className="text-[13px] font-bold tracking-[0.14em] text-gold uppercase">Pricing</p>
          <h2 className="font-heading text-[clamp(32px,4.2vw,54px)] leading-[1.05] font-bold tracking-[-0.02em]">
            Simple monthly plans for every shop.
          </h2>
        </Reveal>

        <Reveal>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] border border-gold-border bg-gold-tint px-6 py-4 text-[15px] text-gold-deep">
            <span>
              <b>One-time setup ₹5,000</b> (counter box + installation)
            </span>
            <span aria-hidden="true" className="text-gold">
              ·
            </span>
            <b>First month free</b>
            <span aria-hidden="true" className="text-gold">
              ·
            </span>
            <b>Always free for karigars</b>
          </p>
        </Reveal>

        <div className="grid items-stretch gap-6 lg:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.name} delay={0.08 * i} className={cn('flex', p.popular && 'lg:-my-3')}>
              <article
                aria-label={`${p.name} plan`}
                className={cn(
                  'relative flex w-full flex-col gap-7 rounded-[24px] border bg-surface p-8',
                  p.popular ? 'border-2 border-primary shadow-mock lg:py-11' : 'border-line',
                )}
              >
                {p.popular && (
                  <span className="absolute -top-3.5 left-8 rounded-full bg-primary px-3.5 py-1.5 text-[12px] font-bold tracking-[0.04em] text-gold-bright">
                    Most popular
                  </span>
                )}
                <div className="flex flex-col gap-3">
                  <h3 className="font-heading text-[22px] font-bold">{p.name}</h3>
                  <p className="flex items-baseline gap-1.5">
                    <span className="font-heading text-[48px] leading-none font-bold tracking-[-0.02em] tabular-nums">{p.price}</span>
                    <span className="text-[15px] text-muted">/month</span>
                  </p>
                  <p className="text-[15px] font-semibold text-primary">{p.karigars}</p>
                </div>

                <Link
                  to={paths.signUp}
                  className={cn(
                    btn,
                    p.popular
                      ? 'bg-primary text-on-dark hover:bg-primary-dark hover:text-on-dark'
                      : 'border-[1.5px] border-primary bg-surface py-[12.5px] text-primary hover:bg-primary-tint',
                  )}
                >
                  Sign up
                </Link>

                <ul className="flex flex-col gap-3 border-t border-line pt-6 text-[15px]">
                  {features.map((f) => {
                    const on = i >= f.from
                    return (
                      <li key={f.label} className={cn('flex items-start gap-3', !on && 'text-muted/70')}>
                        {on ? (
                          <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-success-tint text-success">
                            <CheckGlyph size={13} />
                          </span>
                        ) : (
                          <span aria-hidden="true" className="mt-px flex size-5 shrink-0 items-center justify-center text-muted/60">
                            —
                          </span>
                        )}
                        <span>
                          {!on && <span className="sr-only">Not included: </span>}
                          {f.label}
                        </span>
                      </li>
                    )
                  })}
                  {[p.staff, p.support].map((t) => (
                    <li key={t} className="flex items-start gap-3">
                      <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-success-tint text-success">
                        <CheckGlyph size={13} />
                      </span>
                      {t}
                    </li>
                  ))}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
