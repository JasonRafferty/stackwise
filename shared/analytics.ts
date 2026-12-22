import { cardStates } from './srs.ts'
import type { Attempt, Difficulty, Question, TopicId } from './types.ts'

const DAY = 86_400_000
/** YYYY-MM-DD, local time (built by hand: toLocaleDateString is slow over thousands of answers) */
const dayKey = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface Group {
  key: string
  attempts: number
  accuracy: number
}

export interface Analytics {
  answered: number
  accuracy: number
  streak: number
  bestStreak: number
  last7: number
  mastered: number
  daily: { day: string; label: string; count: number }[]
  topics: (Group & { key: TopicId })[]
  difficulties: (Group & { key: `${Difficulty}` })[]
  roles: Group[]
  mostMissed: { question: Question; misses: number }[]
}

function group(attempts: Attempt[], keyOf: (a: Attempt) => string | undefined): Group[] {
  const m = new Map<string, { n: number; s: number }>()
  for (const a of attempts) {
    const k = keyOf(a)
    if (!k) continue
    const g = m.get(k) ?? { n: 0, s: 0 }
    g.n++
    g.s += a.score
    m.set(k, g)
  }
  return [...m].map(([key, g]) => ({ key, attempts: g.n, accuracy: g.s / (g.n * 2) }))
}

export function analytics(questions: Question[], attempts: Attempt[], now = Date.now()): Analytics {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const known = attempts.filter((a) => byId.has(a.questionId))

  // Streaks: consecutive days with at least one answer
  const perDay = new Map<string, number>()
  for (const a of known) perDay.set(dayKey(a.ts), (perDay.get(dayKey(a.ts)) ?? 0) + 1)
  const days = new Set(perDay.keys())
  // Today counts if answered; otherwise the streak is still alive from yesterday
  let streak = 0
  let t = days.has(dayKey(now)) ? now : now - DAY
  while (days.has(dayKey(t))) {
    streak++
    t -= DAY
  }
  let bestStreak = 0
  let run = 0
  let prev = ''
  for (const d of [...days].sort()) {
    const expected = prev ? dayKey(new Date(prev + 'T12:00').getTime() + DAY) : ''
    run = d === expected ? run + 1 : 1
    bestStreak = Math.max(bestStreak, run)
    prev = d
  }

  const daily = Array.from({ length: 14 }, (_, i) => {
    const t = now - (13 - i) * DAY
    const day = dayKey(t)
    return {
      day,
      label: new Date(t).toLocaleDateString('en-GB', { weekday: 'narrow' }),
      count: perDay.get(day) ?? 0,
    }
  })

  const misses = new Map<string, number>()
  known.filter((a) => a.score === 0).forEach((a) => misses.set(a.questionId, (misses.get(a.questionId) ?? 0) + 1))

  const states = cardStates(known)

  return {
    answered: known.length,
    accuracy: known.length ? known.reduce((n, a) => n + a.score, 0) / (known.length * 2) : 0,
    streak,
    bestStreak: Math.max(bestStreak, streak),
    last7: known.filter((a) => a.ts > now - 7 * DAY).length,
    mastered: [...states.values()].filter((s) => s.box >= 3).length,
    daily,
    topics: group(known, (a) => byId.get(a.questionId)?.topic) as Analytics['topics'],
    difficulties: group(known, (a) => String(byId.get(a.questionId)?.difficulty)) as Analytics['difficulties'],
    roles: group(known, (a) => byId.get(a.questionId)?.role).sort((a, b) => b.attempts - a.attempts).slice(0, 6),
    mostMissed: [...misses]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, n]) => ({ question: byId.get(id)!, misses: n })),
  }
}

export interface Weekly {
  answered: number
  accuracy: number
  /** accuracy change vs the 7 days before, in points (null if no answers last week) */
  change: number | null
  /** topic that improved most (needs answers in both weeks) */
  best?: { topic: TopicId; change: number }
  /** topic to try next: least practised this week, ties broken by lowest accuracy */
  next: TopicId
}

export function weekly(questions: Question[], attempts: Attempt[], topics: readonly TopicId[], now = Date.now()): Weekly {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const thisWeek = attempts.filter((a) => a.ts > now - 7 * DAY)
  const lastWeek = attempts.filter((a) => a.ts <= now - 7 * DAY && a.ts > now - 14 * DAY)
  const acc = (xs: Attempt[]) => (xs.length ? xs.reduce((n, a) => n + a.score, 0) / (xs.length * 2) : 0)
  const inTopic = (xs: Attempt[], t: TopicId) => xs.filter((a) => byId.get(a.questionId)?.topic === t)
  let best: Weekly['best']
  for (const t of topics) {
    const a = inTopic(thisWeek, t)
    const b = inTopic(lastWeek, t)
    if (a.length >= 3 && b.length >= 3) {
      const change = Math.round((acc(a) - acc(b)) * 100)
      if (change > 0 && (!best || change > best.change)) best = { topic: t, change }
    }
  }
  const next = [...topics].sort((x, y) => inTopic(thisWeek, x).length - inTopic(thisWeek, y).length || acc(inTopic(attempts, x)) - acc(inTopic(attempts, y)))[0]
  return {
    answered: thisWeek.length,
    accuracy: acc(thisWeek),
    change: lastWeek.length ? Math.round((acc(thisWeek) - acc(lastWeek)) * 100) : null,
    best,
    next,
  }
}

export interface RoleReadiness {
  role: string
  /** 0..1: how well you know this role's questions (unseen counts as 0) */
  readiness: number
  questions: number
  seen: number
}

/** Strength of a card: unseen 0, recently wrong 0.1, then up to 1 once it's in box 3+ */
const STRENGTH = [0.1, 0.4, 0.6, 1, 1, 1]

export function roleReadiness(questions: Question[], attempts: Attempt[], minQuestions = 12): RoleReadiness[] {
  const states = cardStates(attempts)
  const roles = new Map<string, Question[]>()
  for (const q of questions) roles.set(q.role, [...(roles.get(q.role) ?? []), q])
  return [...roles]
    .filter(([, qs]) => qs.length >= minQuestions)
    .map(([role, qs]) => {
      const strengths = qs.map((q) => {
        const st = states.get(q.id)
        return st ? STRENGTH[Math.min(st.box, 5)] : 0
      })
      return {
        role,
        readiness: strengths.reduce((a, b) => a + b, 0) / qs.length,
        questions: qs.length,
        seen: qs.filter((q) => states.has(q.id)).length,
      }
    })
    .sort((a, b) => b.readiness - a.readiness || b.questions - a.questions)
}
