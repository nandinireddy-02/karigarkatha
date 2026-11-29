/** Icons drawn exactly as in the approved screen designs (24×24 stroke icons). */
import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }

function Svg({ size = 24, strokeWidth = 2, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

/** KarigarKhata mark (box with lid). */
export function LogoGlyph(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h16v12H4z" />
      <path d="M8 7V5h8v2M4 12h16" />
    </Svg>
  )
}

export function FingerprintGlyph(p: IconProps) {
  return (
    <Svg strokeWidth={1.6} {...p}>
      <path d="M12 3a7 7 0 0 0-7 7v3M19 10a7 7 0 0 0-3-5.7M9 21c1-2 1.5-4 1.5-7a1.5 1.5 0 0 1 3 0c0 3-.5 6-2 8M6.5 18c.8-1.5 1-3 1-5a4.5 4.5 0 0 1 9 0c0 1.5-.1 3-.5 4.5" />
    </Svg>
  )
}

export function CheckGlyph(p: IconProps) {
  return (
    <Svg strokeWidth={2.5} {...p}>
      <path d="M5 12l5 5 9-10" />
    </Svg>
  )
}

export function NotebookGlyph(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 4h12l4 4v12H4z" />
      <path d="M8 12h8M8 16h5" />
    </Svg>
  )
}

export function WarningGlyph(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    </Svg>
  )
}

export function ClockGlyph(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  )
}
