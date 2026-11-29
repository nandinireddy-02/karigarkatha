import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { GallerySection, StateLabel } from '../Section'

export function Buttons() {
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!loading) return
    const t = window.setTimeout(() => setLoading(false), 1600)
    return () => window.clearTimeout(t)
  }, [loading])

  return (
    <GallerySection name="PrimaryButton · SecondaryButton" usedIn="every screen">
      <StateLabel>Default · press and hold for the pressed state</StateLabel>
      <PrimaryButton label="Send to counter box" />
      <SecondaryButton label="Enter weight manually" />

      <StateLabel>With icon</StateLabel>
      <div className="grid grid-cols-2 gap-card-gap">
        <PrimaryButton label="Issue gold" icon={ArrowUpRight} />
        <SecondaryButton label="Receive piece" icon={ArrowDownLeft} />
      </div>

      <StateLabel>Loading · try it</StateLabel>
      <PrimaryButton label="Save karigar" loadingLabel="Saving…" loading={loading} onClick={() => setLoading(true)} />
      <SecondaryButton
        label="Raise a question"
        loadingLabel="Sending…"
        loading={loading}
        onClick={() => setLoading(true)}
      />

      <StateLabel>Disabled</StateLabel>
      <PrimaryButton label="Next" disabled />
      <SecondaryButton label="Add a note" disabled />
    </GallerySection>
  )
}
