import { create } from 'zustand'

export type KarigarCallStatus = 'Ringing' | 'In Progress' | 'Completed'

export interface ConversationTurn {
  role: 'caller' | 'ai'
  text: string
  timestamp: string
}

export interface KarigarCallRecord {
  id: string
  callId?: string
  karigarId: string
  karigarName: string
  extension: string
  startedAt: string
  context: string
  callerTranscript: string
  aiReply: string
  turns: number
  conversationTurns?: ConversationTurn[]
  confirmedDeadline?: string
  audioUrl?: string
  language?: string
  creditsUsed: number
  status: KarigarCallStatus
}

const STORAGE_KEY = 'karigarkatha_voice_call_history_v1'

const SEED_CALLS: KarigarCallRecord[] = [
  {
    id: 'seed-call-1',
    callId: 'seed-call-1',
    karigarId: 'suresh',
    karigarName: 'Suresh Das',
    extension: '1002',
    startedAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    context: 'Gold balance: 32.450 g • 1 open job • Language: Bengali',
    callerTranscript: 'Namaste, necklace polishing is almost done, I will bring it tomorrow morning.',
    aiReply: 'Thank you Suresh ji. I have noted that the necklace will be ready tomorrow morning.',
    turns: 2,
    conversationTurns: [
      {
        role: 'ai',
        text: 'Hello Suresh! Welcome to KarigarKhata. How can I help you today?',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
      },
      {
        role: 'caller',
        text: 'Namaste, necklace polishing is almost done, I will bring it tomorrow morning.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 3 + 5000).toISOString(),
      },
      {
        role: 'ai',
        text: 'Thank you Suresh ji. I have noted that the necklace will be ready tomorrow morning.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 3 + 7000).toISOString(),
      },
    ],
    creditsUsed: 1,
    status: 'Completed',
  },
  {
    id: 'seed-call-2',
    callId: 'seed-call-2',
    karigarId: 'anil',
    karigarName: 'Anil P.',
    extension: '1002',
    startedAt: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString(),
    context: 'Gold balance: 0.500 g • 1 flag • Channel: Voice call',
    callerTranscript: 'Yes, 0.500 grams extra wastage was due to solder rework on the bangle.',
    aiReply: 'Understood Anil ji. We have logged your explanation for the month-end settlement review.',
    turns: 2,
    conversationTurns: [
      {
        role: 'ai',
        text: 'Hello Anil! Welcome to KarigarKhata. How can I help you today?',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString(),
      },
      {
        role: 'caller',
        text: 'Yes, 0.500 grams extra wastage was due to solder rework on the bangle.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 22 + 5000).toISOString(),
      },
      {
        role: 'ai',
        text: 'Understood Anil ji. We have logged your explanation for the month-end settlement review.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 22 + 7000).toISOString(),
      },
    ],
    creditsUsed: 1,
    status: 'Completed',
  },
]

function loadCalls(): KarigarCallRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as KarigarCallRecord[]
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_CALLS))
  } catch {
    // ignore storage errors
  }
  return SEED_CALLS
}

function persistCalls(calls: KarigarCallRecord[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(calls))
  } catch {
    // ignore storage errors
  }
}

interface CallHistoryStore {
  calls: KarigarCallRecord[]
  addCall: (record: KarigarCallRecord) => void
  updateCall: (id: string, patch: Partial<KarigarCallRecord>) => void
  syncFromBackend: (karigars: Array<{ id: string; name: string }>) => Promise<void>
}

export const useCallHistoryStore = create<CallHistoryStore>((set, get) => ({
  calls: loadCalls(),
  addCall: (record) =>
    set((state) => {
      const next = [record, ...state.calls]
      persistCalls(next)
      return { calls: next }
    }),
  updateCall: (id, patch) =>
    set((state) => {
      const next = state.calls.map((c) => (c.id === id ? { ...c, ...patch } : c))
      persistCalls(next)
      return { calls: next }
    }),
  syncFromBackend: async (karigars) => {
    try {
      const res = await fetch('/api/karigar-voice/call-logs')
      if (!res.ok) return
      const data = (await res.json()) as {
        calls?: Array<{
          call_id: string
          contact_name: string
          extension: string
          context: string
          started_at: string
          turns: ConversationTurn[]
          turns_completed: number
          lyzr_calls_made: number
          confirmed_deadline?: string
          audio_url?: string
          language?: string
          status: KarigarCallStatus
        }>
      }
      const remote = data.calls ?? []
      if (remote.length === 0) return

      const current = [...get().calls]
      const byCallId = new Map<string, number>()
      current.forEach((c, idx) => {
        if (c.callId) byCallId.set(c.callId, idx)
        byCallId.set(c.id, idx)
      })

      for (const r of remote) {
        const matchedKarigar = karigars.find(
          (k) => k.name.toLowerCase() === (r.contact_name || '').trim().toLowerCase(),
        )
        const callerTurns = (r.turns || []).filter((t) => t.role === 'caller')
        const aiTurns = (r.turns || []).filter((t) => t.role === 'ai')
        const mapped: KarigarCallRecord = {
          id: r.call_id,
          callId: r.call_id,
          karigarId: matchedKarigar?.id ?? '',
          karigarName: r.contact_name || 'Local Caller',
          extension: r.extension || '1002',
          startedAt: r.started_at,
          context: r.context || '',
          callerTranscript: callerTurns.map((t) => t.text).join(' | '),
          aiReply: aiTurns.length > 0 ? aiTurns[aiTurns.length - 1].text : '',
          turns: r.turns_completed || callerTurns.length,
          conversationTurns: r.turns || [],
          confirmedDeadline: r.confirmed_deadline || '',
          audioUrl: r.audio_url || '',
          language: r.language || '',
          creditsUsed: r.lyzr_calls_made || 0,
          status: r.status || 'Completed',
        }
        const existingIdx = byCallId.get(r.call_id)
        if (existingIdx !== undefined) {
          current[existingIdx] = {
            ...current[existingIdx],
            ...mapped,
            karigarId: current[existingIdx].karigarId || mapped.karigarId,
            confirmedDeadline: mapped.confirmedDeadline || current[existingIdx].confirmedDeadline || '',
            audioUrl: mapped.audioUrl || current[existingIdx].audioUrl || '',
            language: mapped.language || current[existingIdx].language || '',
          }
        } else {
          current.unshift(mapped)
        }
      }
      current.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
      persistCalls(current)
      set({ calls: current })
    } catch {
      // ignore transient network errors
    }
  },
}))

export function formatCallTimestamp(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return iso
  }
}
