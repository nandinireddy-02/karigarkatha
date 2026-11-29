import { Card } from '../../components/Card'
import { LedgerList, LedgerRow } from '../../components/LedgerRow'
import { SkeletonCard, Skeleton } from '../../components/Skeleton'
import { Timeline as TimelineList, TimelineEntry, TimelineReply, TimelineWarning } from '../../components/TimelineItem'
import { GallerySection } from '../Section'

export function Ledger() {
  // Suresh Das, newest first. Gold with him:
  // 32.400 (#A-118) + 0.050 correction = 32.450 → +50.000 (#A-121) = 82.450
  // → −48.200 piece −0.900 scrap −0.900 wastage allowed = 32.450.
  return (
    <GallerySection name="LedgerRow" usedIn="Gold account">
      <LedgerList label="Suresh Das gold account">
        <LedgerRow title="Wastage allowed · #A-121" meta="28 Nov · auto check · job closed · #00384" value="−0.900" valueTone="success" />
        <LedgerRow title="Scrap in · #A-121" meta="28 Nov · thumb · #00383" value="−0.900" valueTone="success" />
        <LedgerRow title="Piece in · #A-121" meta="28 Nov · thumb · #00382" value="−48.200" valueTone="success" />
        <LedgerRow title="Gold out · #A-121" meta="28 Nov · thumb · #00381" value="+50.000" />
        <LedgerRow title="Correction · #A-118" meta="New entry, both sides saw it · #00377" value="+0.050" highlight />
        <LedgerRow title="Gold out · #A-118" meta="18 Nov · thumb · #00375" value="+32.400" />
      </LedgerList>
      <p className="text-[12px] text-muted">Entries are never edited. Each one is hash-linked to the one before it.</p>
    </GallerySection>
  )
}

export function Timeline() {
  // As in the approved order timeline for #A-118.
  return (
    <GallerySection name="Timeline" usedIn="Order detail">
      <TimelineList>
        <TimelineEntry meta="18 Nov · 11:05">
          <b>Gold issued</b> · thumb confirmed
        </TimelineEntry>
        <TimelineEntry meta="27 Nov · 09:00 · AI agent">
          <b>Reminder sent</b> on WhatsApp (Bengali)
        </TimelineEntry>
        <TimelineReply
          meta="27 Nov · 19:40 · Suresh · voice note 0:06"
          quote="Need 2 more days, stone setting left"
          footnote="Translated from Bengali"
        />
        <TimelineEntry meta="27 Nov · 19:41 · AI agent">
          <b>Expected date → 2 Dec</b>
        </TimelineEntry>
        <TimelineWarning>Wedding is on 2 Dec — no buffer</TimelineWarning>
      </TimelineList>
    </GallerySection>
  )
}

export function Loading() {
  return (
    <GallerySection name="Skeleton" usedIn="every loading state">
      <SkeletonCard />
      <SkeletonCard avatar={false} />
      <Card>
        <div className="flex flex-col gap-2.5" role="status" aria-label="Loading">
          <Skeleton className="h-3.5 w-44" />
          <Skeleton className="h-2.5" />
          <Skeleton className="h-2.5 w-56" />
        </div>
      </Card>
    </GallerySection>
  )
}
