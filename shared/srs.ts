import type { Attempt, Question, TopicId } from './types.ts'

const DAY = 86_400_000
/** Days until a card is due again, by Leitner box */
const INTERVALS = [0, 1, 3, 7, 16, 35]

export interface CardState {
  box: number
  last: number
  due: number
  seen: number
}

/** Replays attempts in time order to get each question's spaced-repetition state. */
const cache = new WeakMap<Attempt[], Map<string, CardState>>()
export function cardStates(attempts: Attempt[]): Map<string, CardState> {
  const done = cache.get(attempts)
  if (done) return done
  const map = new Map<string, CardState>()
  for (const a of [...attempts].sort((x, y) => x.ts - y.ts)) {
    const s = map.get(a.questionId) ?? { box: 0, last: 0, due: 0, seen: 0 }
    if (a.score === 2) s.box = Math.min(s.box + 1, INTERVALS.length - 1)
    else if (a.score === 1) s.box = Math.max(1, s.box - 1)
    else s.box = 0
    s.last = a.ts
    s.seen++
    // Wrong answers come back after 10 minutes; others by interval
    s.due = a.ts + (s.box === 0 ? 10 * 60_000 : INTERVALS[s.box] * DAY)
    map.set(a.questionId, s)
  }
  cache.set(attempts, map)
  return map
}

export function dueQuestions(questions: Question[], attempts: Attempt[], now = Date.now()): Question[] {
  const states = cardStates(attempts)
  return questions
    .filter((q) => {
      const s = states.get(q.id)
      return s && s.due <= now
    })
    .sort((a, b) => states.get(a.id)!.due - states.get(b.id)!.due)
}

export interface TopicStat {
  topic: TopicId
  attempts: number
  /** 0..1 average score over the latest 40 attempts */
  accuracy: number
  seen: number
  total: number
}

export function topicStats(questions: Question[], attempts: Attempt[], topics: readonly TopicId[]): TopicStat[] {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const states = cardStates(attempts)
  return topics.map((topic) => {
    const recent = attempts
      .filter((a) => byId.get(a.questionId)?.topic === topic)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 40)
    const inTopic = questions.filter((q) => q.topic === topic)
    return {
      topic,
      attempts: recent.length,
      accuracy: recent.length ? recent.reduce((n, a) => n + a.score, 0) / (recent.length * 2) : 0,
      seen: inTopic.filter((q) => states.has(q.id)).length,
      total: inTopic.length,
    }
  })
}

/** Prefer unseen questions, then the weakest boxes; shuffled within that ordering. */
export function pickQuestions(pool: Question[], attempts: Attempt[], n: number): Question[] {
  const states = cardStates(attempts)
  return pool
    .map((q) => ({ q, rank: (states.get(q.id)?.box ?? -1) + Math.random() * 0.9 }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, n)
    .map((x) => x.q)
}
