import type { Difficulty, Grade, Question, Score, TopicId } from '../shared/types.ts'
import { DIFFICULTIES, TOPICS } from '../shared/types.ts'

import { spawn } from 'node:child_process'
import * as codex from './codex.ts'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** AI runs through the Codex CLI signed in with your ChatGPT account (`codex login`). AI_DISABLED=1 turns it off. */
export const aiEnabled = () => process.env.AI_DISABLED !== '1'
export const warm = () => aiEnabled() && codex.warm()

/** Is Codex signed in to ChatGPT? Checked at most once a minute; after the first time the last result is returned straight away while it re-checks. */
let loginCache = { at: 0, ok: false }
let checking: Promise<boolean> | null = null
export async function aiReady(): Promise<boolean> {
  if (!aiEnabled()) return false
  if (Date.now() - loginCache.at < 60_000) return loginCache.ok
  checking ??= checkLogin().finally(() => (checking = null))
  return loginCache.at ? loginCache.ok : checking
}

async function checkLogin(): Promise<boolean> {
  const ok = await new Promise<boolean>((resolve) => {
    const p = spawn(process.env.CODEX_BIN || 'codex', ['login', 'status'], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (out += d))
    p.on('error', () => resolve(false))
    p.on('close', (code) => resolve(code === 0 && /logged in/i.test(out) && !/not logged in/i.test(out)))
  })
  loginCache = { at: Date.now(), ok }
  return ok
}

const parseJSON = <T,>(text: string): T => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as T

/** Fast path: the warm app-server. Falls back to a one-off `codex exec` if that fails. */
async function codexJSON<T>(prompt: string): Promise<T> {
  try {
    return parseJSON<T>(await codex.ask(prompt))
  } catch (e) {
    console.warn('codex app-server failed, falling back to exec:', (e as Error).message)
    return codexExecJSON<T>(prompt)
  }
}

/** Runs `codex exec` read-only in an empty temp folder and returns its final message. */
async function codexExecJSON<T>(prompt: string): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'stackwise-'))
  const out = join(dir, 'last.txt')
  try {
    const args = ['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-o', out]
    if (process.env.CODEX_MODEL) args.push('-m', process.env.CODEX_MODEL)
    args.push('-c', `model_reasoning_effort=${process.env.CODEX_EFFORT || 'low'}`)
    args.push('-')
    await new Promise<void>((resolve, reject) => {
      const p = spawn(process.env.CODEX_BIN || 'codex', args, { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'] })
      let err = ''
      p.stderr.on('data', (d) => (err += d))
      const timer = setTimeout(() => p.kill(), 120_000)
      p.on('error', reject)
      p.on('close', (code) => {
        clearTimeout(timer)
        code === 0 ? resolve() : reject(new Error(`Codex failed (${code}): ${err.slice(-300)}`))
      })
      p.stdin.end(prompt)
    })
    return parseJSON<T>(await readFile(out, 'utf8'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const LEARNER = `The learner is an automation engineer (Playwright / test automation) learning adjacent roles:
system architecture, networking & DNS, development, DevOps & CI/CD, infrastructure and software automation.
Use plain, simple British English. Be encouraging but honest.`

/** True when the correct option (index 0) is so much longer than the wrong ones that it gives itself away */
export function answerStandsOut(options: string[]) {
  const [right, ...wrong] = options.map((o) => o.length)
  return right > Math.max(...wrong) * 1.4
}

function chatJSON<T>(system: string, user: string): Promise<T> {
  return codexJSON<T>(
    `${system}\n\n${LEARNER}\n\nDo not run any commands or read files. Reply with ONLY a single JSON object, no code fences.\n\nINPUT:\n${user}`,
  )
}

export async function grade(q: Question, answer: string, levels = ''): Promise<Grade> {
  const r = await chatJSON<{ score: number; feedback: string; modelAnswer: string; followUp?: string }>(
    q.kind === 'scenario'
      ? `You mark a troubleshooting answer to a real-life incident scenario. Score 2 if they found the likely root
cause (and ideally a sensible fix or next check), 1 if they are on the right track or only gave a generic step
("check the logs"), 0 if wrong or blank. Exact wording does not matter. "feedback": 1-2 short sentences on what
they got and what clue they missed (point at the evidence). "modelAnswer": root cause + fix in max 2 sentences.
"followUp": ONE short follow-up question an incident reviewer would ask next (e.g. how to prevent it, how to
confirm the fix, what to monitor).
The learner's current level per topic: ${levels || 'unknown'}.`
      : `You mark short free-text quiz answers. Score 0 (wrong or blank), 1 (partly right / missing a key point)
or 2 (right - wording does not need to match, the idea does). "feedback": 1-2 short sentences saying what was
right and what was missed. "modelAnswer": a short, simple model answer (max 2 sentences).
The learner's current level per topic: ${levels || 'unknown'}.`,
    JSON.stringify({ question: q.q, evidence: q.log, referenceAnswer: q.answer, learnerAnswer: answer }),
  )
  const score = (Math.max(0, Math.min(2, Math.round(Number(r.score) || 0))) as Score)
  return {
    score,
    feedback: String(r.feedback ?? ''),
    modelAnswer: String(r.modelAnswer || q.answer),
    followUp: q.kind === 'scenario' && r.followUp ? String(r.followUp) : undefined,
  }
}

/** Marks the answer to a scenario's follow-up question (practice only, not recorded). */
export async function followUp(q: Question, followUp: string, answer: string): Promise<Grade> {
  const r = await chatJSON<{ score: number; feedback: string; modelAnswer: string }>(
    `You are running a friendly incident review. Mark the learner's answer to your follow-up question about the
scenario: score 0-2, "feedback" 1-2 short sentences, "modelAnswer" a good answer in max 2 sentences.`,
    JSON.stringify({ scenario: q.q, evidence: q.log, rootCause: q.answer, followUp, learnerAnswer: answer }),
  )
  const score = (Math.max(0, Math.min(2, Math.round(Number(r.score) || 0))) as Score)
  return { score, feedback: String(r.feedback ?? ''), modelAnswer: String(r.modelAnswer ?? '') }
}

export async function generate(opts: {
  topic: TopicId
  difficulty: Difficulty
  count: number
  avoid: string[]
  weak: string[]
  kind?: 'scenario'
  levels?: string
}): Promise<Question[]> {
  const topic = TOPICS.find((t) => t.id === opts.topic)!.name
  const scenario = opts.kind === 'scenario'
  const r = await chatJSON<{ questions: Array<Omit<Question, 'id' | 'topic' | 'difficulty' | 'source'> & { confidence?: number }> }>(
    (scenario
      ? `You write realistic troubleshooting scenarios (things going wrong at work) for the learner to diagnose.
Each item's "q" is the situation in 1-3 sentences (what they see, what changed), and add "log": a short, realistic
error message, log excerpt, command output or config snippet (use \n for new lines) holding the key clue. "answer"
is the root cause and fix in max 2 sentences; "options"[0] is the right diagnosis, the other 3 plausible wrong ones.
These scenario rules override the one-sentence question rule below.
`
      : '') +
    `You write quiz questions. Return {"questions":[...]} with exactly ${opts.count} items, each:
{"role": job role this belongs to (e.g. "SRE", "Network Engineer", "Backend Developer", "Platform Engineer",
"Solutions Architect", "QA Automation"), "q": the question (one sentence, answerable in 1-2 sentences),
"answer": short simple model answer, "options": 4 multiple-choice options where options[0] is CORRECT and the
other 3 are wrong but believable to someone who half-knows the topic (common misconceptions, a neighbouring concept,
the reverse of the right answer). All 4 must be the same length (within a few words), the same grammatical shape and
the same level of detail, so the right one cannot be spotted by being longer, more specific or more technical. No joke
or obviously silly options, no "all/none of the above", no "they are the same". "whyWrong": 3 short sentences, one per wrong option (options[1..3]) saying
why it is wrong, "explain": 1-2 sentences on why, "automation": optional 1 sentence on how
this matters to a Playwright/test automation engineer, "confidence": 0-1 how sure you are the facts are correct}.
Only use well-established facts. Do not repeat or rephrase any question in "avoid".
Lean towards the concepts in "weakSpots" (questions the learner got wrong) without copying them.`,
    JSON.stringify({ topic, difficulty: DIFFICULTIES[opts.difficulty], learnerLevels: opts.levels, avoid: opts.avoid, weakSpots: opts.weak }),
  )
  return (r.questions ?? [])
    .filter((x) => (x.confidence ?? 1) >= 0.7 && x.q && x.answer && Array.isArray(x.options) && x.options.length === 4 && !answerStandsOut(x.options.map(String)))
    .map((x) => ({
      id: `ai-${opts.topic}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      topic: opts.topic,
      difficulty: opts.difficulty,
      role: String(x.role || 'Engineer'),
      q: String(x.q),
      answer: String(x.answer),
      options: x.options.map(String) as Question['options'],
      explain: String(x.explain ?? ''),
      whyWrong: Array.isArray(x.whyWrong) && x.whyWrong.length === 3 ? x.whyWrong.map(String) : undefined,
      automation: x.automation ? String(x.automation) : undefined,
      source: 'ai' as const,
      ...(scenario ? { kind: 'scenario' as const, log: x.log ? String(x.log) : undefined } : {}),
    }))
}

const EXPLAIN_RULES = `"markdown": a simple explanation for a beginner (150-300 words), using short paragraphs, a few
bullet points and one real-world analogy. Use ## headings sparingly. If relevant, end with a "### For automation"
section relating it to Playwright/test work.
"mermaid": ONE Mermaid diagram (flowchart TD/LR or sequenceDiagram) that makes the concept click. Keep node labels
short, wrap labels in double quotes, avoid parentheses outside quotes, no styling/classDef. Empty string if a
diagram genuinely would not help.`

export async function explain(q: Question, baseDiagram?: string) {
  return chatJSON<{ markdown: string; mermaid: string }>(
    `You teach one concept behind a quiz question. Return {"markdown","mermaid"}.\n${EXPLAIN_RULES}`,
    JSON.stringify({ question: q.q, evidence: q.log, answer: q.answer, why: q.explain, existingDiagram: baseDiagram ?? null }),
  )
}

export async function revise(q: Question, current: { markdown: string; mermaid?: string }, instruction: string) {
  return chatJSON<{ markdown: string; mermaid: string }>(
    `You are editing the learner's personal study note for a quiz question. Apply their instruction exactly
(they may want it simpler, shorter, a different analogy, a different diagram, extra detail, their own wording...).
Keep everything they did not ask to change. Return {"markdown","mermaid"}.\n${EXPLAIN_RULES}`,
    JSON.stringify({ question: q.q, answer: q.answer, currentNote: current, instruction }),
  )
}
