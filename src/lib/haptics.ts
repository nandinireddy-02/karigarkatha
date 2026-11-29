/** Light haptic feedback where the browser supports it (Android Chrome); silent elsewhere. */
export function haptic(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
  } catch {
    // Some browsers throw when vibration is blocked — never let feedback break the flow.
  }
}
