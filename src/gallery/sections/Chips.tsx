import { chipPresets, type ChipKind } from '../../components/chipPresets'
import { StatusChip } from '../../components/StatusChip'
import { GallerySection, StateLabel } from '../Section'

const lightKinds = (Object.keys(chipPresets) as ChipKind[]).filter((k) => k !== 'shared')

export function Chips() {
  return (
    <GallerySection name="StatusChip" usedIn="Home, Orders, Karigars, Connect counter box">
      <div className="flex flex-wrap gap-2">
        {lightKinds.map((k) => (
          <StatusChip key={k} kind={k} />
        ))}
        <StatusChip tone="warning" label="Due in 2 days" />
      </div>
      <StateLabel>On the green hero and balance cards</StateLabel>
      <div className="flex flex-wrap gap-2 rounded-panel bg-primary p-4">
        <StatusChip kind="shared" />
        <StatusChip tone="onPrimary" label="4 karigars" />
      </div>
    </GallerySection>
  )
}
