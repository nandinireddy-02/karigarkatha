import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'

import { timing } from '../theme/tokens'
import { ScreenBar } from './Screen'

type StepHeaderProps = {
  /** e.g. "Issue gold". */
  flow: string
  step: number
  totalSteps: number
  /** Defaults to going back one page. */
  onBack?: () => void
  /** Thin progress bar under the bar. Off in the approved designs. */
  showProgress?: boolean
}

/** Multi-step header (approved design): "← Issue gold · 2 of 3" in the screen bar. */
export function StepHeader({ flow, step, totalSteps, onBack, showProgress = false }: StepHeaderProps) {
  const navigate = useNavigate()
  const fraction = Math.min(Math.max(step / totalSteps, 0), 1)
  return (
    <div>
      <ScreenBar onBack={onBack ?? (() => navigate(-1))}>
        {flow} · {step} of {totalSteps}
      </ScreenBar>
      {showProgress && (
        <div
          role="progressbar"
          aria-label={`${flow} progress`}
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={step}
          className="h-1 bg-line"
        >
          <motion.div
            className="h-full bg-primary"
            initial={false}
            animate={{ width: `${fraction * 100}%` }}
            transition={{ duration: timing.slow, ease: timing.easeEmphasized }}
          />
        </div>
      )}
    </div>
  )
}
