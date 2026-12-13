import { create } from 'zustand'

const TOKEN_KEY = 'karigarkhata_vault_jwt'
const EXP_KEY = 'karigarkhata_vault_exp'

type AuthState = {
  token: string | null
  expiresAt: number
  unlocked: boolean
  usingDefaultPin: boolean
  setUsingDefaultPin: (v: boolean) => void
  unlockWithPin: (pin: string) => Promise<void>
  lockVault: () => void
  checkStatus: () => Promise<void>
}

function loadStoredToken(): { token: string | null; expiresAt: number; unlocked: boolean } {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY)
    const exp = Number(sessionStorage.getItem(EXP_KEY) || '0')
    if (token && exp > Date.now()) {
      return { token, expiresAt: exp, unlocked: true }
    }
  } catch {
    // ignore storage errors
  }
  return { token: null, expiresAt: 0, unlocked: false }
}

const initial = loadStoredToken()

export const useAuthStore = create<AuthState>((set) => ({
  token: initial.token,
  expiresAt: initial.expiresAt,
  unlocked: initial.unlocked,
  usingDefaultPin: true,
  setUsingDefaultPin: (v) => set({ usingDefaultPin: v }),

  checkStatus: async () => {
    try {
      const res = await fetch('/api/auth/status')
      if (res.ok) {
        const data = (await res.json()) as { using_default_pin?: boolean }
        set({ usingDefaultPin: Boolean(data.using_default_pin) })
      }
    } catch {
      // ignore offline check
    }
  },

  unlockWithPin: async (pin: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.detail || `Unlock failed (${res.status})`)
    }
    const token = String(data.access_token || '')
    const expiresInSec = Number(data.expires_in || 43200)
    const expiresAt = Date.now() + expiresInSec * 1000
    try {
      sessionStorage.setItem(TOKEN_KEY, token)
      sessionStorage.setItem(EXP_KEY, String(expiresAt))
    } catch {
      // ignore
    }
    set({ token, expiresAt, unlocked: true })
  },

  lockVault: () => {
    try {
      sessionStorage.removeItem(TOKEN_KEY)
      sessionStorage.removeItem(EXP_KEY)
    } catch {
      // ignore
    }
    set({ token: null, expiresAt: 0, unlocked: false })
  },
}))

let _interceptorInstalled = false

export function installAuthFetchInterceptor(): void {
  if (_interceptorInstalled || typeof window === 'undefined') return
  _interceptorInstalled = true
  const nativeFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const isApi = urlStr.startsWith('/api/')
    const isPublicAuth = urlStr.startsWith('/api/auth/login') || urlStr.startsWith('/api/auth/status')
    const isSignedMedia = urlStr.startsWith('/api/security/media/')

    let nextInit = init
    if (isApi && !isPublicAuth && !isSignedMedia) {
      const token = useAuthStore.getState().token
      if (token) {
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
        if (!headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`)
        }
        nextInit = { ...init, headers }
      }
    }

    const resp = await nativeFetch(input, nextInit)
    if (resp.status === 401 && isApi && !isPublicAuth) {
      useAuthStore.getState().lockVault()
    }
    return resp
  }
}
