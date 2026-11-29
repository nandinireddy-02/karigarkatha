import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

/** Back to the previous screen, or to `fallback` when the screen was opened directly. */
export function useBack(fallback: string) {
  const navigate = useNavigate()
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, fallback])
}
