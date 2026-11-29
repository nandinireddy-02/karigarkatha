import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { Card } from '../../components/Card'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, ScreenBar, ScreenBody, Spacer } from '../../components/Screen'
import { StatusChip } from '../../components/StatusChip'
import { useAppStore } from '../../data/store'
import { grams } from '../../lib/format'

/** Connect counter box — pair the box and read the shop's existing scale. */
export function Screen13ConnectBox() {
  const navigate = useNavigate()
  const shop = useAppStore((s) => s.shop)
  const finishSetup = useAppStore((s) => s.finishSetup)

  return (
    <Screen>
      <ScreenBar>Connect counter box</ScreenBar>
      <ScreenBody>
        <Card>
          <p className="text-[12px] font-medium text-muted">Shop name</p>
          <p className="font-semibold">{shop.name ?? '[YOUR SHOP NAME]'}</p>
        </Card>

        <Card gap={10}>
          <div className="flex items-center justify-between">
            <p className="font-semibold">Counter box</p>
            {shop.box.status === 'connected' ? <StatusChip kind="connected" /> : <StatusChip kind="notFound" />}
          </div>
          <p className="text-[13px] text-muted">
            Found on {shop.box.foundOn} · ID {shop.box.id}
          </p>
        </Card>

        <Card gap={10}>
          <div className="flex items-center justify-between">
            <p className="font-semibold">Precision scale</p>
            {shop.scale.status === 'reading' ? <StatusChip kind="reading" /> : <StatusChip kind="notFound" />}
          </div>
          {shop.scale.port && <p className="text-[13px] text-muted">Data port ({shop.scale.port}) detected</p>}
          <p className="text-[26px] font-bold tabular-nums">{grams(0)}</p>
          <p className="text-[12px] text-muted">Place a test weight to check</p>
        </Card>

        <Card tone="warning">
          <p className="text-[13px] font-semibold text-gold-text">Scale has no data port?</p>
          <p className="text-[13px] text-gold-deep">
            Use manual entry: you type the weight, the karigar still confirms with thumb or OTP.
          </p>
        </Card>

        <Spacer />
        <PrimaryButton
          label="Finish setup"
          onClick={() => {
            finishSetup()
            navigate(paths.home)
          }}
        />
      </ScreenBody>
    </Screen>
  )
}
