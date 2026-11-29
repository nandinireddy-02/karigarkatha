import { useState } from 'react'

import { BottomNav } from '../../components/BottomNav'
import { Card } from '../../components/Card'
import { PrimaryButton } from '../../components/PrimaryButton'
import { StepHeader } from '../../components/StepHeader'
import { GallerySection, StateLabel } from '../Section'

export function StepHeaders() {
  const [step, setStep] = useState(1)
  return (
    <GallerySection name="StepHeader" usedIn="Issue gold, Receive piece">
      <StateLabel>With the optional progress bar · try it</StateLabel>
      <Card padding="none">
        <StepHeader
          flow="Issue gold"
          step={step}
          totalSteps={3}
          showProgress
          onBack={() => setStep((s) => Math.max(1, s - 1))}
        />
      </Card>
      <PrimaryButton label={step < 3 ? 'Next' : 'Start again'} onClick={() => setStep((s) => (s < 3 ? s + 1 : 1))} />
      <StateLabel>As in the approved designs (no progress bar)</StateLabel>
      <Card padding="none">
        <StepHeader flow="Receive piece" step={3} totalSteps={3} onBack={() => {}} />
      </Card>
    </GallerySection>
  )
}

export function BottomNavDemo() {
  const [index, setIndex] = useState(0)
  return (
    <GallerySection name="BottomNav" usedIn="the app shell">
      <StateLabel>Tap a tab · try it</StateLabel>
      <div className="overflow-hidden rounded-card border border-line">
        <BottomNav activeIndex={index} onSelect={setIndex} />
      </div>
    </GallerySection>
  )
}
