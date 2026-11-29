import { RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { AnimatedCheck } from '../../components/AnimatedCheck'
import { Card } from '../../components/Card'
import { SecondaryButton } from '../../components/SecondaryButton'
import { SummaryRows } from '../../components/SummaryRows'
import { ThumbPanel, type ThumbState } from '../../components/ThumbPanel'
import { grams } from '../../lib/format'
import { a121 } from '../demoData'
import { DemoPills, GallerySection, StateLabel } from '../Section'

const stateOptions: ReadonlyArray<{ value: ThumbState; label: string }> = [
  { value: 'waiting', label: 'Waiting' },
  { value: 'scanning', label: 'Scanning' },
  { value: 'matched', label: 'Matched' },
  { value: 'failed', label: 'Failed' },
]

export function Thumb() {
  const [state, setState] = useState<ThumbState>('waiting')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function run(succeed: boolean) {
    window.clearTimeout(timer.current)
    setState('scanning')
    timer.current = window.setTimeout(() => setState(succeed ? 'matched' : 'failed'), 1500)
  }

  return (
    <GallerySection name="ThumbPanel" usedIn="Weigh & confirm, Scrap & thumb, Add karigar">
      <StateLabel>Pick a state, or run a sequence · try it</StateLabel>
      <DemoPills
        options={stateOptions}
        value={state}
        onChange={(s) => {
          window.clearTimeout(timer.current)
          setState(s)
        }}
      />
      <ThumbPanel
        state={state}
        karigarName="Suresh"
        messages={{ matched: 'Confirmed at 10:42 · slip printing' }}
        onRetry={() => run(true)}
        onUseOtp={() => {}}
      />
      <div className="grid grid-cols-2 gap-card-gap">
        <SecondaryButton label="Scan → match" onClick={() => run(true)} />
        <SecondaryButton label="Scan → fail" onClick={() => run(false)} />
      </div>

      <StateLabel>With handover details</StateLabel>
      <ThumbPanel
        state="waiting"
        karigarName="Suresh"
        titles={{ waiting: 'Suresh, confirm with your thumb' }}
        messages={{ waiting: 'You are returning:' }}
        details={
          <Card>
            <SummaryRows
              rows={[
                { label: 'Piece', value: grams(a121.piece) },
                { label: 'Scrap', value: grams(a121.scrap) },
              ]}
              total={{ label: 'Total returned', value: grams(a121.piece + a121.scrap) }}
            />
          </Card>
        }
      />
    </GallerySection>
  )
}

export function Check() {
  const [play, setPlay] = useState(0)
  return (
    <GallerySection name="AnimatedCheck" usedIn="Gold issued, Order closed cleanly">
      <Card padding="lg">
        <div className="flex flex-col items-center text-center">
          <AnimatedCheck key={play} size={72} label="Gold issued" />
          <h3 className="mt-4 type-title-20 text-ink">Gold issued</h3>
          <p className="mt-1 type-body text-muted tabular-nums">
            {grams(a121.given)} · {a121.orderNo} · {a121.purity}
          </p>
          <div className="mt-4">
            <SecondaryButton label="Replay" icon={RotateCcw} expand={false} onClick={() => setPlay((p) => p + 1)} />
          </div>
        </div>
      </Card>
    </GallerySection>
  )
}
