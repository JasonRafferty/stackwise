import './env.ts'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { SEED } from '../shared/bank/index.ts'
import { DIAGRAMS } from '../shared/diagrams.ts'
import { cardStates } from '../shared/srs.ts'
import { topicLevels } from '../shared/levels.ts'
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

app.get('/api/health', async (c) => c.json({ ok: true, ai: await ai.aiReady() }))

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

/** One round trip for everything the app needs: takes unsent answers and removals, returns only what is new */
app.post('/api/sync', async (c) => {
  const b = await c.req.json<{ attempts?: Attempt[]; hide?: string[]; unhide?: string[]; after?: number; version?: string }>()
  db.addAttempts(b.attempts ?? [])
  b.hide?.forEach(db.hide)
  b.unhide?.forEach(db.unhide)
  const cursor = db.attemptsCursor()
  const after = b.after ?? 0
  const version = db.questionsVersion()
  return c.json({
    ai: await ai.aiReady(),
    // A cursor past the end means the database was restored from a backup: send everything again
    attempts: db.attempts(after > cursor ? 0 : after),
    cursor,
    hidden: db.hiddenIds(),
    version,
    questions: version === b.version ? undefined : db.aiQuestions(),
  })
})

/** "Networking & DNS: Intermediate, ..." so the AI pitches answers at your level */
const levelsText = () =>
  topicLevels(allQuestions(), db.attempts())
    .map((l) => `${l.topic}: ${['', 'Beginner', 'Intermediate', 'Senior'][l.level]}${l.mastered ? ' (mastered)' : ''}`)
    .join(', ')

const needAI = () => {
  if (!ai.aiEnabled()) throw new Error('AI is turned off on the server (AI_DISABLED=1)')
}

app.post('/api/grade', async (c) => {
  needAI()
  const { questionId, answer } = await c.req.json<{ questionId: string; answer: string }>()
  const q = findQuestion(questionId)
  if (!q) return c.json({ error: 'Unknown question' }, 404)
  return c.json(await ai.grade(q, answer ?? '', levelsText()))
})

app.post('/api/followup', async (c) => {
  needAI()
  const { questionId, followUp, answer } = await c.req.json<{ questionId: string; followUp: string; answer: string }>()
  const q = findQuestion(questionId)
  if (!q) return c.json({ error: 'Unknown question' }, 404)
  return c.json(await ai.followUp(q, followUp ?? '', answer ?? ''))
})

app.post('/api/generate', async (c) => {
  needAI()
  const { topic, difficulty, count = 5, kind } = await c.req.json<{ topic: TopicId; difficulty: Difficulty; count?: number; kind?: 'scenario' }>()
  const pool = allQuestions().filter((q) => q.topic === topic && q.kind === kind)
  const states = cardStates(db.attempts())
  const weak = pool
    .filter((q) => (states.get(q.id)?.box ?? 99) === 0)
    .slice(-15)
    .map((q) => q.q)
  const avoid = pool.filter((q) => q.difficulty === difficulty).map((q) => q.q).slice(-80)
  const made = await ai.generate({ topic, difficulty, count: Math.min(10, count), avoid, weak, kind, levels: levelsText() })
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

// Improvement notes for Claude to pick up next session
app.get('/api/improvements', (c) => c.json({ improvements: db.improvements() }))
app.post('/api/improvements', async (c) => {
  const { id, text } = await c.req.json<{ id: string; text: string }>()
  if (!id || !text?.trim()) return c.json({ error: 'Write something first' }, 400)
  db.addImprovement(id, text.trim().slice(0, 4000))
  return c.json({ ok: true })
})
app.post('/api/improvements/:id/:status{open|done}', (c) => {
  db.setImprovementStatus(c.req.param('id'), c.req.param('status') as 'open' | 'done')
  return c.json({ ok: true })
})
app.delete('/api/improvements/:id', (c) => {
  db.deleteImprovement(c.req.param('id'))
  return c.json({ ok: true })
})

// Built PWA
// Files that decide which app version runs must never be cached (by Cloudflare or the browser),
// or phones keep running the old version after a deploy
const NEVER_CACHE = /^\/(sw\.js|service-worker\.js|registerSW\.js|workbox-[^/]*\.js|manifest\.webmanifest|index\.html)?$/
app.use('/*', async (c, next) => {
  await next()
  if (NEVER_CACHE.test(c.req.path) || !c.req.path.includes('.')) c.res.headers.set('Cache-Control', 'no-cache, no-store, must-revalidate')
  else if (c.req.path.startsWith('/assets/') && c.res.status === 200) c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
})
// Open https://stackwise.jrapp.co.uk/api/update on a phone stuck on an old version: installs the new one, then
// opens it. Your data is untouched. It lives under /api because the installed app never answers those from its cache.
app.get('/api/update', (c) => {
  c.header('Cache-Control', 'no-store')
  return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Updating</title>
<body style="font:18px system-ui;text-align:center;padding:40vh 16px 0">Updating Stackwise…<script>
(async () => {
  try {
    const reg = await navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
    const ready = async () => { while (!reg.active || !reg.active.scriptURL.endsWith('/service-worker.js') || reg.active.state !== 'activated') await new Promise((r) => setTimeout(r, 100)) }
    await Promise.race([ready(), new Promise((r) => setTimeout(r, 15000))])
  } catch {}
  location.replace('/')
})()
</script>`)
})
// Installs from before the rename still check /sw.js for updates: hand them the new worker
app.get('/sw.js', serveStatic({ path: './dist/service-worker.js' }))
app.use('/*', serveStatic({ root: './dist' }))
// A missing file must be a 404, never the page: otherwise an old cached app thinks its old files still exist
app.get('/assets/*', (c) => c.text('Not found', 404))
app.get('*', serveStatic({ path: './dist/index.html' }))

const port = Number(process.env.PORT ?? 3700)
void ai.warm()
serve({ fetch: app.fetch, port }, () => console.log(`Stackwise on :${port} (AI ${ai.aiEnabled() ? 'on' : 'off'})`))
