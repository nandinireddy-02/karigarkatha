import { create } from 'zustand'

export type KarigarCallStatus = 'Ringing' | 'In Progress' | 'Completed'

export interface KarigarCallRecord {
  id: string
  karigarId: string
  karigarName: string
  extension: string
  startedAt: string
  context: string
  callerTranscript: string
  aiReply: string
  turns: number
  creditsUsed: number
  status: KarigarCallStatus
}

const STORAGE_KEY = 'karigarkatha_voice_call_history_v1'

const SEED_CALLS: KarigarCallRecord[] = [
  {
    id: 'seed-call-1',
    karigarId: 'suresh',
    karigarName: 'Suresh Das',
    extension: '1002',
    startedAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    context: 'Gold balance: 32.450 g • 1 open job • Language: Bengali',
    callerTranscript: 'Namaste, necklace polishing is almost done, I will bring it tomorrow morning.',
    aiReply: 'Thank you Suresh ji. I have noted that the necklace will be ready tomorrow morning.',
    turns: 2,
    creditsUsed: 1,
    status: 'Completed',
  },
  {
    id: 'seed-call-2',
    karigarId: 'anil',
    karigarName: 'Anil P.',
    extension: '1002',
    startedAt: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString(),
    context: 'Gold balance: 0.500 g • 1 flag • Channel: Voice call',
    callerTranscript: 'Yes, 0.500 grams extra wastage was due to solder rework on the bangle.',
    aiReply: 'Understood Anil ji. We have logged your explanation for the month-end settlement review.',
    turns: 2,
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
}

export const useCallHistoryStore = create<CallHistoryStore>((set) => ({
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
