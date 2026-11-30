import { NavLink } from 'react-router-dom'

import { cn } from '../lib/cn'
import { appNavItems, type NavItem } from './navItems'

type BottomNavProps = {
  items?: NavItem[]
  /** Controlled mode (gallery / previews): buttons instead of router links. */
  activeIndex?: number
  onSelect?: (index: number) => void
}

/**
 * Approved design: hairline on top, labels spread evenly, 12px muted;
 * the active tab is bold green. Each label has a ≥48px invisible tap area.
 */
export function BottomNav({ items = appNavItems, activeIndex, onSelect }: BottomNavProps) {
  const label = (active: boolean) =>
    cn(
      'relative text-[12px] after:absolute after:-inset-x-4 after:-inset-y-3.5',
      active ? 'font-bold text-primary' : 'text-muted',
    )

  return (
    <nav aria-label="Main" className="flex justify-around border-t border-line pt-[10px]">
      {items.map((item, i) =>
        activeIndex === undefined ? (
          <NavLink key={item.to} to={item.to} end={item.to === '/app'} className={({ isActive }) => label(isActive)}>
            {item.label}
          </NavLink>
        ) : (
          <button
            key={item.to}
            type="button"
            aria-current={i === activeIndex ? 'page' : undefined}
            onClick={() => onSelect?.(i)}
            className={label(i === activeIndex)}
          >
            {item.label}
          </button>
        ),
      )}
    </nav>
  )
}
