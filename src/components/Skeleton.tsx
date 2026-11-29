import { cn } from '../lib/cn'
import { Card } from './Card'

type SkeletonProps = {
  /** Tailwind width class, e.g. "w-36" (default full width). */
  className?: string
  circle?: boolean
  /** For skeletons on the green hero / dark panels. */
  onDark?: boolean
}

/** Loading placeholder with a soft shimmer (DESIGN.md: skeleton shimmer, never spinners alone). */
export function Skeleton({ className, circle = false, onDark = false }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative block h-3 overflow-hidden',
        onDark ? 'bg-on-dark-line' : 'bg-ground',
        circle ? 'rounded-full' : 'rounded-md',
        className,
      )}
    >
      <span
        className={cn(
          'absolute inset-0 animate-shimmer bg-linear-to-r from-transparent to-transparent motion-reduce:hidden',
          onDark ? 'via-on-dark-line' : 'via-surface/70',
        )}
      />
    </span>
  )
}

/** Card-shaped skeleton: avatar + two lines + trailing value. */
export function SkeletonCard({ avatar = true }: { avatar?: boolean }) {
  return (
    <Card>
      <div className="flex items-center gap-3" role="status" aria-label="Loading">
        {avatar && <Skeleton circle className="size-9 shrink-0" />}
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-[13px] w-36" />
          <Skeleton className="h-2.5 w-24" />
        </div>
        <Skeleton className="h-3.5 w-16" />
      </div>
    </Card>
  )
}
