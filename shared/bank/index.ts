import type { Difficulty, Question, TopicId } from '../types.ts'
import arch from './arch.ts'
import net from './net.ts'
import dev from './dev.ts'
import devops from './devops.ts'
import infra from './infra.ts'
import auto from './auto.ts'
import scenarios from './scenarios.ts'
import WHY from './why.ts'

/**
 * Compact row: [difficulty, role, question, model answer, [correct, wrong, wrong, wrong], why, automation?, concept?]
 * IDs are `${topic}-${index}` - only ever APPEND rows so progress history stays attached.
 */
export type Row = [Difficulty, string, string, string, [string, string, string, string], string, string?, string?]

const build = (topic: TopicId, rows: Row[]): Question[] =>
  rows.map(([difficulty, role, q, answer, options, explain, automation, concept], i) => ({
    id: `${topic}-${i + 1}`,
    topic,
    difficulty,
    role,
    q,
    answer,
    options,
    explain,
    automation: automation || undefined,
    concept: concept || undefined,
    source: 'seed',
    whyWrong: WHY[`${topic}-${i + 1}`],
  }))

export const SEED: Question[] = [
  ...build('arch', arch),
  ...build('net', net),
  ...build('dev', dev),
  ...build('devops', devops),
  ...build('infra', infra),
  ...build('auto', auto),
]

/** Troubleshooting scenarios, mixed topics. Kept out of normal quizzes. */
export const SCENARIOS: Question[] = scenarios.map(([topic, difficulty, role, q, log, answer, options, explain, automation, concept], i) => ({
  id: `scn-${i + 1}`,
  kind: 'scenario' as const,
  topic,
  difficulty,
  role,
  q,
  log,
  answer,
  options,
  explain,
  automation: automation || undefined,
  concept: concept || undefined,
  source: 'seed' as const,
  whyWrong: WHY[`scn-${i + 1}`],
}))

SEED.push(...SCENARIOS)
