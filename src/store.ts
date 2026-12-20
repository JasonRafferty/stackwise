import { useSyncExternalStore } from 'react'
import { SEED } from '../shared/bank/index.ts'
import type { Attempt, Explanation, Grade, Question, Score } from '../shared/types.ts'

const K = { questions: 'sw.questions', hidden: 'sw.hidden', attempts: 'sw.attempts', pending: 'sw.pending', settings: 'sw.settings', active: 'sw.active' }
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
  aiReady: false,
  active: load<ActiveQuiz | null>(K.active, null),
}
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export const useStore = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )

/** Seed bank (always bundled, works offline) + AI questions cached from the server, minus hidden ones. */
export function allQuestions(s = state): Question[] {
  const hidden = new Set(s.hidden)
  const map = new Map<string, Question>()
  for (const q of [...SEED, ...s.questions]) map.set(q.id, q)
  return [...map.values()].filter((q) => !hidden.has(q.id))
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

let syncing = false
export async function sync() {
  if (syncing || !navigator.onLine) return
  syncing = true
  try {
    const health = await api<{ ai: boolean }>('/health')
    set({ online: true, aiReady: health.ai })

    if (state.pending.length) {
      const ids = new Set(state.pending)
      await api('/attempts', { method: 'POST', body: JSON.stringify({ attempts: state.attempts.filter((a) => ids.has(a.id)) }) })
      const pending = state.pending.filter((id) => !ids.has(id))
      save(K.pending, pending)
      set({ pending })
    }

    const [{ attempts }, { questions, hidden }] = await Promise.all([
      api<{ attempts: Attempt[] }>('/attempts'),
      api<{ questions: Question[]; hidden: string[] }>('/questions'),
    ])
    const merged = new Map(state.attempts.map((a) => [a.id, a]))
    attempts.forEach((a) => merged.set(a.id, a))
    const all = [...merged.values()].sort((a, b) => a.ts - b.ts)
    const aiQs = questions.filter((q) => q.source === 'ai')
    save(K.attempts, all)
    save(K.questions, aiQs)
    save(K.hidden, hidden)
    set({ attempts: all, questions: aiQs, hidden })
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

export async function hideQuestion(id: string) {
  const hidden = [...new Set([...state.hidden, id])]
  save(K.hidden, hidden)
  set({ hidden })
  await api(`/questions/${encodeURIComponent(id)}/hide`, { method: 'POST' }).catch(() => {})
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
window.addEventListener('offline', () => set({ online: false }))
