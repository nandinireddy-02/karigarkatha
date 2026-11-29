import { LogoGlyph } from './icons'

/** Green rounded tile with the gold mark — 36 (header) or 56 (login). */
export function Logo({ size = 36 }: { size?: 36 | 56 }) {
  const big = size === 56
  return (
    <span
      className={
        big
          ? 'flex size-14 shrink-0 items-center justify-center rounded-[16px] bg-primary text-gold-bright'
          : 'flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-gold-bright'
      }
    >
      <LogoGlyph size={big ? 28 : 20} />
    </span>
  )
}
