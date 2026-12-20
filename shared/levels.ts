import { TOPICS, type Attempt, type Difficulty, type Question, type TopicId } from './types.ts'

/** You pass a level when your last WINDOW answers at it average at least PASS. */
export const WINDOW = 10
export const PASS = 0.8

export interface TopicLevel {
  topic: TopicId
  /** Level you are working at now (lowest level not yet passed; 3 once all are passed) */
  level: Difficulty
  /** Every level passed */
  mastered: boolean
  /** Recent answers at the working level (max WINDOW) and their average 0..1 */
  recent: number
  accuracy: number
  /** Plain-English progress line */
  progress: string
}

const NAMES: Record<Difficulty, string> = { 1: 'Beginner', 2: 'Intermediate', 3: 'Senior' }

export function topicLevels(questions: Question[], attempts: Attempt[]): TopicLevel[] {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const sorted = [...attempts].sort((a, b) => b.ts - a.ts)
  return TOPICS.map(({ id: topic }) => {
    const at = (d: Difficulty) =>
      sorted.filter((a) => {
        const q = byId.get(a.questionId)
        return q?.topic === topic && q.difficulty === d
      }).slice(0, WINDOW)
    const avg = (xs: Attempt[]) => (xs.length ? xs.reduce((n, a) => n + a.score, 0) / (xs.length * 2) : 0)
    const passed = (d: Difficulty) => {
      const xs = at(d)
      return xs.length >= WINDOW && avg(xs) >= PASS
    }
    let level: Difficulty = 1
    while (level < 3 && passed(level)) level = (level + 1) as Difficulty
    const mastered = level === 3 && passed(3)
    const xs = at(level)
    const accuracy = avg(xs)
    // Right answers still needed: assume future answers are fully right
    let need = 0
    if (!mastered) {
      const scores = xs.map((a) => a.score as number)
      while (need < 50) {
        const win = [...Array(need).fill(2), ...scores].slice(0, WINDOW)
        if (win.length >= WINDOW && win.reduce((n, s) => n + s, 0) / (win.length * 2) >= PASS) break
        need++
      }
    }
    const progress = mastered
      ? 'Senior level passed'
      : `${need} more right ${need === 1 ? 'answer' : 'answers'} at ${NAMES[level]} to ${level === 3 ? 'pass Senior' : `reach ${NAMES[(level + 1) as Difficulty]}`}`
    return { topic, level, mastered, recent: xs.length, accuracy, progress }
  })
}

/** Questions for a quiz: a chosen level, or (level 0 = Auto) each topic at your own level. */
export function atLevel(qs: Question[], level: 0 | Difficulty, levels: TopicLevel[], min = 5): Question[] {
  if (level) return qs.filter((q) => q.difficulty === level)
  const mine = new Map(levels.map((l) => [l.topic, l.level]))
  const auto = qs.filter((q) => q.difficulty === (mine.get(q.topic) ?? 1))
  return auto.length >= min ? auto : qs
}
