import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Attempt, Explanation, Question } from '../shared/types.ts'

const path = process.env.DB_PATH ?? './data/stackwise.db'
mkdirSync(dirname(path), { recursive: true })
const db = new DatabaseSync(path)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS ai_questions (id TEXT PRIMARY KEY, json TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS hidden (question_id TEXT PRIMARY KEY, ts INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY, question_id TEXT NOT NULL, ts INTEGER NOT NULL,
    score INTEGER NOT NULL, mode TEXT NOT NULL, answer TEXT
  );
  CREATE TABLE IF NOT EXISTS explanations (
    question_id TEXT PRIMARY KEY, markdown TEXT NOT NULL, mermaid TEXT, updated INTEGER NOT NULL
  );
`)

export function aiQuestions(): Question[] {
  return db
    .prepare('SELECT json FROM ai_questions ORDER BY created')
    .all()
    .map((r) => JSON.parse(String(r.json)) as Question)
}

export function saveAiQuestion(q: Question) {
  db.prepare('INSERT OR REPLACE INTO ai_questions (id, json, created) VALUES (?, ?, ?)').run(q.id, JSON.stringify(q), Date.now())
}

export function hiddenIds(): string[] {
  return db.prepare('SELECT question_id FROM hidden').all().map((r) => String(r.question_id))
}

export function hide(id: string) {
  db.prepare('INSERT OR IGNORE INTO hidden (question_id, ts) VALUES (?, ?)').run(id, Date.now())
}

export function unhide(id: string) {
  db.prepare('DELETE FROM hidden WHERE question_id = ?').run(id)
}

/** Changes whenever AI questions are added, so phones only download them when there is something new */
export function questionsVersion(): string {
  const r = db.prepare('SELECT COUNT(*) AS n, MAX(created) AS last FROM ai_questions').get()!
  return `${r.n}-${r.last ?? 0}`
}

/** Position of the newest saved answer. Answers are never deleted, so this only goes up. */
export const attemptsCursor = () => Number(db.prepare('SELECT MAX(rowid) AS c FROM attempts').get()!.c ?? 0)

/** All answers, or only those saved after a cursor */
export function attempts(after = 0): Attempt[] {
  return db
    .prepare('SELECT id, question_id, ts, score, mode, answer FROM attempts WHERE rowid > ? ORDER BY ts')
    .all(after)
    .map((r) => ({
      id: String(r.id),
      questionId: String(r.question_id),
      ts: Number(r.ts),
      score: Number(r.score) as Attempt['score'],
      mode: r.mode as Attempt['mode'],
      answer: r.answer == null ? undefined : String(r.answer),
    }))
}

export function addAttempts(list: Attempt[]) {
  const stmt = db.prepare('INSERT OR IGNORE INTO attempts (id, question_id, ts, score, mode, answer) VALUES (?, ?, ?, ?, ?, ?)')
  for (const a of list) stmt.run(a.id, a.questionId, a.ts, a.score, a.mode, a.answer ?? null)
}

export function getExplanation(id: string): Explanation | undefined {
  const r = db.prepare('SELECT * FROM explanations WHERE question_id = ?').get(id)
  if (!r) return undefined
  return {
    questionId: id,
    markdown: String(r.markdown),
    mermaid: r.mermaid == null ? undefined : String(r.mermaid),
    updatedAt: Number(r.updated),
  }
}

export function saveExplanation(e: Explanation) {
  db.prepare('INSERT OR REPLACE INTO explanations (question_id, markdown, mermaid, updated) VALUES (?, ?, ?, ?)').run(
    e.questionId,
    e.markdown,
    e.mermaid ?? null,
    e.updatedAt,
  )
}

db.exec(`CREATE TABLE IF NOT EXISTS improvements (
  id TEXT PRIMARY KEY, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created INTEGER NOT NULL, done INTEGER
)`)

export interface Improvement {
  id: string
  text: string
  status: 'open' | 'done'
  created: number
  done?: number
}

export function improvements(): Improvement[] {
  return db
    .prepare('SELECT * FROM improvements ORDER BY created DESC')
    .all()
    .map((r) => ({
      id: String(r.id),
      text: String(r.text),
      status: r.status === 'done' ? 'done' : 'open',
      created: Number(r.created),
      done: r.done == null ? undefined : Number(r.done),
    }))
}

export function addImprovement(id: string, text: string) {
  db.prepare('INSERT OR IGNORE INTO improvements (id, text, created) VALUES (?, ?, ?)').run(id, text, Date.now())
}

export function setImprovementStatus(id: string, status: 'open' | 'done') {
  db.prepare('UPDATE improvements SET status = ?, done = ? WHERE id = ?').run(status, status === 'done' ? Date.now() : null, id)
}

export function deleteImprovement(id: string) {
  db.prepare('DELETE FROM improvements WHERE id = ?').run(id)
}
