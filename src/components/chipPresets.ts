import { Check, CircleAlert, CloudOff, Flag, Sparkles, Users, type LucideIcon } from 'lucide-react'

export type ChipTone = 'success' | 'warning' | 'danger' | 'neutral' | 'onPrimary'

export type ChipPreset = { label: string; tone: ChipTone; icon?: LucideIcon; dot?: boolean; pulse?: boolean }

/** Ready-made chips used across the app. */
export const chipPresets = {
  connected: { label: 'Connected', tone: 'success' },
  boxOnline: { label: 'Box online', tone: 'success' },
  boxOffline: { label: 'Box offline · will sync', tone: 'warning', icon: CloudOff },
  reading: { label: 'Reading', tone: 'success' },
  notFound: { label: 'Not found', tone: 'danger', dot: true },
  onTime: { label: 'On time', tone: 'success' },
  dueSoon: { label: 'Due soon', tone: 'warning' },
  atRisk: { label: 'At risk', tone: 'danger', icon: CircleAlert },
  flagged: { label: 'Flagged', tone: 'danger', icon: Flag },
  returned: { label: 'Returned', tone: 'neutral', icon: Check },
  draftByAgent: { label: 'Draft by AI agent · needs approval', tone: 'warning', icon: Sparkles },
  shared: { label: 'Shared · he sees this too', tone: 'onPrimary', icon: Users },
} satisfies Record<string, ChipPreset>

export type ChipKind = keyof typeof chipPresets
