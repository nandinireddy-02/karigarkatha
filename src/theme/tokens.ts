/**
 * Typed access to the design tokens for JavaScript (inline styles, SVG,
 * framer-motion). The values themselves live once, in theme.css — these are
 * references to the same CSS variables, never copies of the hex codes.
 */

const v = (name: string) => `var(--color-${name})`

export const color = {
  primary: v('primary'),
  primaryDark: v('primary-dark'),
  primaryTint: v('primary-tint'),
  gold: v('gold'),
  goldBright: v('gold-bright'),
  goldTint: v('gold-tint'),
  goldBorder: v('gold-border'),
  goldText: v('gold-text'),
  ink: v('ink'),
  muted: v('muted'),
  line: v('line'),
  ground: v('ground'),
  surface: v('surface'),
  success: v('success'),
  successTint: v('success-tint'),
  successBorder: v('success-border'),
  danger: v('danger'),
  dangerTint: v('danger-tint'),
  dangerBorder: v('danger-border'),
  liveGreen: v('live-green'),
  onDark: v('on-dark'),
} as const

/** Motion: subtle is premium (DESIGN.md "Motion"). Seconds, for framer-motion. */
export const timing = {
  fast: 0.16,
  medium: 0.25,
  page: 0.28,
  slow: 0.6,
  /** A scale reading must hold this long (ms) before it counts as stable. */
  stableAfterMs: 1000,
  easeStandard: [0.215, 0.61, 0.355, 1] as const,
  easeEmphasized: [0.2, 0, 0, 1] as const,
}

/** Token names for the gallery's swatch board (hex is read from the live CSS). */
export const swatches: ReadonlyArray<readonly [name: string, cssVar: string]> = [
  ['primary', 'primary'],
  ['primaryDark', 'primary-dark'],
  ['primaryTint', 'primary-tint'],
  ['gold', 'gold'],
  ['goldBright', 'gold-bright'],
  ['goldTint', 'gold-tint'],
  ['goldBorder', 'gold-border'],
  ['goldText', 'gold-text'],
  ['ink', 'ink'],
  ['muted', 'muted'],
  ['line', 'line'],
  ['ground', 'ground'],
  ['surface', 'surface'],
  ['success', 'success'],
  ['successTint', 'success-tint'],
  ['danger', 'danger'],
  ['dangerTint', 'danger-tint'],
  ['dangerBorder', 'danger-border'],
  ['liveGreen', 'live-green'],
]
