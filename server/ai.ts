import type { Difficulty, Grade, Question, Score, TopicId } from '../shared/types.ts'
import { DIFFICULTIES, TOPICS } from '../shared/types.ts'

export const aiEnabled = () => Boolean(process.env.OPENAI_API_KEY)

const LEARNER = `The learner is an automation engineer (Playwright / test automation) learning adjacent roles:
system architecture, networking & DNS, development, DevOps & CI/CD, infrastructure and software automation.
Use plain, simple British English. Be encouraging but honest.`

async function chatJSON<T>(system: string, user: string): Promise<T> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${system}\n\n${LEARNER}\n\nReply with a single JSON object only.` },
        { role: 'user', content: user },
      ],
    }),
  })
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { choices: { message: { content: string } }[] }
  return JSON.parse(data.choices[0].message.content) as T
}

export async function grade(q: Question, answer: string): Promise<Grade> {
  const r = await chatJSON<{ score: number; feedback: string; modelAnswer: string }>(
    `You mark short free-text quiz answers. Score 0 (wrong or blank), 1 (partly right / missing a key point)
or 2 (right - wording does not need to match, the idea does). "feedback": 1-2 short sentences saying what was
right and what was missed. "modelAnswer": a short, simple model answer (max 2 sentences).`,
    JSON.stringify({ question: q.q, referenceAnswer: q.answer, learnerAnswer: answer }),
  )
  const score = (Math.max(0, Math.min(2, Math.round(Number(r.score) || 0))) as Score)
  return { score, feedback: String(r.feedback ?? ''), modelAnswer: String(r.modelAnswer || q.answer) }
}

export async function generate(opts: {
  topic: TopicId
  difficulty: Difficulty
  count: number
  avoid: string[]
  weak: string[]
}): Promise<Question[]> {
  const topic = TOPICS.find((t) => t.id === opts.topic)!.name
  const r = await chatJSON<{ questions: Array<Omit<Question, 'id' | 'topic' | 'difficulty' | 'source'> & { confidence?: number }> }>(
    `You write quiz questions. Return {"questions":[...]} with exactly ${opts.count} items, each:
{"role": job role this belongs to (e.g. "SRE", "Network Engineer", "Backend Developer", "Platform Engineer",
"Solutions Architect", "QA Automation"), "q": the question (one sentence, answerable in 1-2 sentences),
"answer": short simple model answer, "options": 4 multiple-choice options where options[0] is CORRECT and the
other 3 are plausible but clearly wrong, "explain": 1-2 sentences on why, "automation": optional 1 sentence on how
this matters to a Playwright/test automation engineer, "confidence": 0-1 how sure you are the facts are correct}.
Only use well-established facts. Do not repeat or rephrase any question in "avoid".
Lean towards the concepts in "weakSpots" (questions the learner got wrong) without copying them.`,
    JSON.stringify({ topic, difficulty: DIFFICULTIES[opts.difficulty], avoid: opts.avoid, weakSpots: opts.weak }),
  )
  return (r.questions ?? [])
    .filter((x) => (x.confidence ?? 1) >= 0.7 && x.q && x.answer && Array.isArray(x.options) && x.options.length === 4)
    .map((x) => ({
      id: `ai-${opts.topic}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      topic: opts.topic,
      difficulty: opts.difficulty,
      role: String(x.role || 'Engineer'),
      q: String(x.q),
      answer: String(x.answer),
      options: x.options.map(String) as Question['options'],
      explain: String(x.explain ?? ''),
      automation: x.automation ? String(x.automation) : undefined,
      source: 'ai' as const,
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
    JSON.stringify({ question: q.q, answer: q.answer, why: q.explain, existingDiagram: baseDiagram ?? null }),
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
