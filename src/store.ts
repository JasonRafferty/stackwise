import { createContext, useContext, useRef, useSyncExternalStore } from 'react'
import { SEED } from '../shared/bank/index.ts'
import type { Attempt, Explanation, Grade, Question, Score } from '../shared/types.ts'

const K = { questions: 'sw.questions', hidden: 'sw.hidden', attempts: 'sw.attempts', pending: 'sw.pending', settings: 'sw.settings', active: 'sw.active', removals: 'sw.removals', sync: 'sw.sync', ai: 'sw.ai' }
const load = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}
const save = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))

export interface Settings {
  mcWhenOnline: boolean
  /** 0 = mixed, 1-3 = difficulty */
  level: 0 | 1 | 2 | 3
  quizLength: number
}

/** A quiz in progress, saved on the phone so it can be resumed (even after closing the app). */
export interface ActiveQuiz {
  title: string
  questionIds: string[]
  poolIds?: string[]
  i: number
  scores: Score[]
}

interface State {
  questions: Question[]
  hidden: string[]
  attempts: Attempt[]
  pending: string[]
  settings: Settings
  online: boolean
  aiReady: boolean
  active: ActiveQuiz | null
}

let state: State = {
  questions: load<Question[]>(K.questions, []),
  hidden: load<string[]>(K.hidden, []),
  attempts: load<Attempt[]>(K.attempts, []),
  pending: load<string[]>(K.pending, []),
  settings: { mcWhenOnline: false, level: 0, quizLength: 10, ...load<Partial<Settings>>(K.settings, {}) },
  online: navigator.onLine,
  // Start from last time's answer so the first question opens in the right style straight away
  aiReady: load<boolean>(K.ai, false),
  active: load<ActiveQuiz | null>(K.active, null),
}
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  if ((Object.keys(patch) as (keyof State)[]).every((k) => Object.is(state[k], patch[k]))) return
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))

/** False for screens kept in the background: they ignore changes until you come back to them */
export const ScreenActive = createContext(true)
export function useStore() {
  const active = useContext(ScreenActive)
  const last = useRef(state)
  const s = useSyncExternalStore(subscribe, () => (active ? state : last.current))
  last.current = s
  return s
}

/** Seed bank (always bundled, works offline) + AI questions cached from the server, minus hidden ones. */
let bank: { questions: Question[]; hidden: string[]; all: Question[] } | null = null
export function allQuestions(s = state): Question[] {
  if (bank?.questions === s.questions && bank.hidden === s.hidden) return bank.all
  const hidden = new Set(s.hidden)
  const map = new Map<string, Question>()
  for (const q of [...SEED, ...s.questions]) map.set(q.id, q)
  bank = { questions: s.questions, hidden: s.hidden, all: [...map.values()].filter((q) => !hidden.has(q.id)) }
  return bank.all
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}

/** Free-text marking + AI need the server; MC works anywhere. */
export const canUseAI = () => state.online && state.aiReady

export function recordAttempt(a: Omit<Attempt, 'id' | 'ts'>) {
  const attempt: Attempt = { ...a, id: crypto.randomUUID(), ts: Date.now() }
  const attempts = [...state.attempts, attempt]
  const pending = [...state.pending, attempt.id]
  save(K.attempts, attempts)
  save(K.pending, pending)
  set({ attempts, pending })
  void sync()
}

/** Removed (true) or put back (false) on this phone, not yet confirmed by the server */
let removals = load<Record<string, boolean>>(K.removals, {})
/** What this phone already has, so the server only sends what is new */
let have = load<{ cursor: number; version?: string }>(K.sync, { cursor: 0 })

interface SyncReply {
  ai: boolean
  attempts: Attempt[]
  cursor: number
  hidden: string[]
  version: string
  questions?: Question[]
}

async function syncOnce() {
  const sentAnswers = new Set(state.pending)
  const sentRemovals = { ...removals }
  const ids = Object.keys(sentRemovals)
  const r = await api<SyncReply>('/sync', {
    method: 'POST',
    body: JSON.stringify({
      attempts: sentAnswers.size ? state.attempts.filter((a) => sentAnswers.has(a.id)) : [],
      hide: ids.filter((id) => sentRemovals[id]),
      unhide: ids.filter((id) => !sentRemovals[id]),
      after: have.cursor,
      version: have.version,
    }),
  })
  const patch: Partial<State> = { online: true, aiReady: r.ai }
  save(K.ai, r.ai)

  if (sentAnswers.size) {
    patch.pending = state.pending.filter((id) => !sentAnswers.has(id))
    save(K.pending, patch.pending)
  }
  const known = new Set(state.attempts.map((a) => a.id))
  const fresh = r.attempts.filter((a) => !known.has(a.id))
  if (fresh.length) {
    patch.attempts = [...state.attempts, ...fresh].sort((a, b) => a.ts - b.ts)
    save(K.attempts, patch.attempts)
  }

  // Anything removed or put back while this was in flight still wins over the server's list
  removals = Object.fromEntries(Object.entries(removals).filter(([id, v]) => sentRemovals[id] !== v))
  save(K.removals, removals)
  const hidden = new Set(r.hidden)
  for (const [id, gone] of Object.entries(removals)) gone ? hidden.add(id) : hidden.delete(id)
  if (hidden.size !== state.hidden.length || state.hidden.some((id) => !hidden.has(id))) {
    patch.hidden = [...hidden]
    save(K.hidden, patch.hidden)
  }

  if (r.questions) {
    const all = new Map(state.questions.map((q) => [q.id, q]))
    r.questions.forEach((q) => all.set(q.id, q))
    patch.questions = [...all.values()]
    save(K.questions, patch.questions)
  }
  have = { cursor: r.cursor, version: r.version }
  save(K.sync, have)
  set(patch)
}

let syncing = false
let again = false
export async function sync() {
  if (!navigator.onLine) return
  if (syncing) {
    again = true
    return
  }
  syncing = true
  try {
    do {
      again = false
      await syncOnce()
    } while (again)
  } catch {
    set({ online: navigator.onLine, aiReady: false })
  } finally {
    syncing = false
  }
}

export function setActive(active: ActiveQuiz | null) {
  if (active && active.i >= active.questionIds.length) active = null
  active ? save(K.active, active) : localStorage.removeItem(K.active)
  set({ active })
}

export interface Improvement {
  id: string
  text: string
  status: 'open' | 'done'
  created: number
  done?: number
}
export const listImprovements = () => api<{ improvements: Improvement[] }>('/improvements').then((r) => r.improvements)
export const addImprovement = (text: string) =>
  api('/improvements', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), text }) })
export const setImprovementStatus = (id: string, status: 'open' | 'done') =>
  api(`/improvements/${encodeURIComponent(id)}/${status}`, { method: 'POST' })
export const deleteImprovement = (id: string) => api(`/improvements/${encodeURIComponent(id)}`, { method: 'DELETE' })

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch }
  save(K.settings, settings)
  set({ settings })
}

/** Remove a question, or put it back. Works offline: the server is told on the next sync. */
export function setHidden(id: string, gone: boolean) {
  removals = { ...removals, [id]: gone }
  save(K.removals, removals)
  const hidden = state.hidden.filter((x) => x !== id)
  if (gone) hidden.push(id)
  save(K.hidden, hidden)
  set({ hidden })
  void sync()
}

export const gradeAnswer = (questionId: string, answer: string) =>
  api<Grade>('/grade', { method: 'POST', body: JSON.stringify({ questionId, answer }) })

export const gradeFollowUp = (questionId: string, followUp: string, answer: string) =>
  api<Grade>('/followup', { method: 'POST', body: JSON.stringify({ questionId, followUp, answer }) })

export async function generateQuestions(topic: string, difficulty: number, count = 5, kind?: 'scenario') {
  const { questions } = await api<{ questions: Question[] }>('/generate', {
    method: 'POST',
    body: JSON.stringify({ topic, difficulty, count, kind }),
  })
  const aiQs = [...state.questions, ...questions]
  save(K.questions, aiQs)
  set({ questions: aiQs })
  return questions
}

const explKey = (id: string) => `sw.expl.${id}`
export const cachedExplanation = (id: string) => load<Explanation | null>(explKey(id), null)

export async function fetchExplanation(id: string) {
  const e = await api<Explanation>(`/explain/${encodeURIComponent(id)}`)
  save(explKey(id), e)
  return e
}

export async function reviseExplanation(id: string, instruction: string, current: Explanation) {
  const e = await api<Explanation>(`/explain/${encodeURIComponent(id)}/revise`, {
    method: 'POST',
    body: JSON.stringify({ instruction, current }),
  })
  save(explKey(id), e)
  return e
}

window.addEventListener('online', () => void sync())
// Reopening the app from the background picks up anything new
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void sync())
window.addEventListener('offline', () => set({ online: false }))
