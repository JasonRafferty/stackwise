import './env.ts'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { SEED } from '../shared/bank/index.ts'
import { DIAGRAMS } from '../shared/diagrams.ts'
import { cardStates } from '../shared/srs.ts'
import type { Attempt, Difficulty, Question, TopicId } from '../shared/types.ts'
import * as db from './db.ts'
import * as ai from './ai.ts'

const allQuestions = (): Question[] => {
  const hidden = new Set(db.hiddenIds())
  return [...SEED, ...db.aiQuestions()].filter((q) => !hidden.has(q.id))
}
const findQuestion = (id: string) => [...SEED, ...db.aiQuestions()].find((q) => q.id === id)

const app = new Hono()

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: err.message }, 500)
})

app.get('/api/health', (c) => c.json({ ok: true, ai: ai.aiEnabled() }))

app.get('/api/questions', (c) => c.json({ questions: allQuestions(), hidden: db.hiddenIds() }))

app.post('/api/questions/:id/hide', (c) => {
  db.hide(c.req.param('id'))
  return c.json({ ok: true })
})

app.get('/api/attempts', (c) => c.json({ attempts: db.attempts() }))

app.post('/api/attempts', async (c) => {
  const { attempts } = await c.req.json<{ attempts: Attempt[] }>()
  db.addAttempts(attempts ?? [])
  return c.json({ ok: true })
})

const needAI = () => {
  if (!ai.aiEnabled()) throw new Error('AI is not configured (OPENAI_API_KEY missing on the server)')
}

app.post('/api/grade', async (c) => {
  needAI()
  const { questionId, answer } = await c.req.json<{ questionId: string; answer: string }>()
  const q = findQuestion(questionId)
  if (!q) return c.json({ error: 'Unknown question' }, 404)
  return c.json(await ai.grade(q, answer ?? ''))
})

app.post('/api/generate', async (c) => {
  needAI()
  const { topic, difficulty, count = 5 } = await c.req.json<{ topic: TopicId; difficulty: Difficulty; count?: number }>()
  const pool = allQuestions().filter((q) => q.topic === topic)
  const states = cardStates(db.attempts())
  const weak = pool
    .filter((q) => (states.get(q.id)?.box ?? 99) === 0)
    .slice(-15)
    .map((q) => q.q)
  const avoid = pool.filter((q) => q.difficulty === difficulty).map((q) => q.q).slice(-80)
  const made = await ai.generate({ topic, difficulty, count: Math.min(10, count), avoid, weak })
  made.forEach(db.saveAiQuestion)
  return c.json({ questions: made })
})

app.get('/api/explain/:id', async (c) => {
  const id = c.req.param('id')
  const saved = db.getExplanation(id)
  if (saved) return c.json(saved)
  needAI()
  const q = findQuestion(id)
  if (!q) return c.json({ error: 'Unknown question' }, 404)
  const base = q.concept ? DIAGRAMS[q.concept]?.mermaid : undefined
  const r = await ai.explain(q, base)
  const e = { questionId: id, markdown: r.markdown, mermaid: base ?? (r.mermaid || undefined), updatedAt: Date.now() }
  db.saveExplanation(e)
  return c.json(e)
})

app.post('/api/explain/:id/revise', async (c) => {
  needAI()
  const id = c.req.param('id')
  const { instruction, current } = await c.req.json<{ instruction: string; current: { markdown: string; mermaid?: string } }>()
  const q = findQuestion(id)
  if (!q) return c.json({ error: 'Unknown question' }, 404)
  const r = await ai.revise(q, db.getExplanation(id) ?? current, instruction)
  const e = { questionId: id, markdown: r.markdown, mermaid: r.mermaid || undefined, updatedAt: Date.now() }
  db.saveExplanation(e)
  return c.json(e)
})

// Built PWA
app.use('/*', serveStatic({ root: './dist' }))
app.get('*', serveStatic({ path: './dist/index.html' }))

const port = Number(process.env.PORT ?? 3700)
serve({ fetch: app.fetch, port }, () => console.log(`Stackwise on :${port} (AI ${ai.aiEnabled() ? 'on' : 'off'})`))
