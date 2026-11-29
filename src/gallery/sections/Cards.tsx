import { useState } from 'react'

import { AlertCard } from '../../components/AlertCard'
import { KarigarCard } from '../../components/KarigarCard'
import { OrderCard } from '../../components/OrderCard'
import { dueInLabel, grams, percent } from '../../lib/format'
import { a121, karigars } from '../demoData'
import { GallerySection, StateLabel } from '../Section'

export function KarigarCards() {
  const [selected, setSelected] = useState(0)
  return (
    <GallerySection name="KarigarCard" usedIn="Issue gold, Receive piece, Karigars">
      <StateLabel>Tap to select · try it</StateLabel>
      {karigars.map((k, i) => (
        <KarigarCard
          key={k.name}
          name={k.name}
          subtitle={`Balance ${grams(k.balance)} · ${k.subtitle}`}
          flagCount={k.flags}
          selected={i === selected}
          onClick={() => setSelected(i)}
        />
      ))}
    </GallerySection>
  )
}

export function OrderCards() {
  const noop = () => {}
  return (
    <GallerySection name="OrderCard" usedIn="Orders, Receive piece">
      <StateLabel>At risk · tinted red</StateLabel>
      <OrderCard
        title="#A-118 Necklace"
        aside="At risk"
        asideTone="danger"
        subtitle="Suresh Das · due 30 Nov · wedding 2 Dec"
        danger
        onClick={noop}
      />
      <StateLabel>On time · due soon · returned</StateLabel>
      <OrderCard title="#A-121 Bridal necklace" aside="On time" asideTone="success" subtitle="Suresh Das · due 10 Dec" onClick={noop} />
      <OrderCard
        title="#A-115 Earrings"
        aside={dueInLabel(new Date(2026, 11, 1), new Date(2026, 10, 28))}
        asideTone="gold"
        subtitle="Ramesh M. · due 1 Dec"
        onClick={noop}
      />
      <OrderCard title="#A-109 Bangles (pair)" aside="Returned" asideTone="muted" subtitle="Anil P. · check flagged" onClick={noop} />
      <StateLabel>Open job to receive · selected</StateLabel>
      <OrderCard
        title={`${a121.orderNo} ${a121.item}`}
        aside={a121.purity}
        subtitle={`Given ${grams(a121.given)} · wastage ${percent(a121.wastagePct)} · due 10 Dec`}
        selected
        onClick={noop}
      />
    </GallerySection>
  )
}

export function AlertCards() {
  const noop = () => {}
  return (
    <GallerySection name="AlertCard" usedIn="Home · Needs attention">
      <AlertCard
        severity="danger"
        title="Wedding order at risk"
        cause="Necklace #A-118 · due in 2 days · karigar asked for 2 more"
        onClick={noop}
      />
      <AlertCard severity="warning" title="Extra loss flagged" cause="Bangles #A-109 · 0.500 g over limit" onClick={noop} />
      <AlertCard severity="neutral" title="3 settlements to approve" cause="November drafts ready" onClick={noop} />
    </GallerySection>
  )
}
