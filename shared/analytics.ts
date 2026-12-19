import { cardStates } from './srs.ts'
import type { Attempt, Difficulty, Question, TopicId } from './types.ts'

const DAY = 86_400_000
const dayKey = (ts: number) => new Date(ts).toLocaleDateString('en-CA') // YYYY-MM-DD local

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
  const days = new Set(known.map((a) => dayKey(a.ts)))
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
      count: known.filter((a) => dayKey(a.ts) === day).length,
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
