import { useMemo, useRef, useState } from 'react'
import { DIFFICULTIES, TOPICS, type Grade, type Question, type Score } from '../shared/types.ts'
import { canUseAI, gradeAnswer, hideQuestion, recordAttempt, updateSettings, useStore } from './store.ts'

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1])
const VERDICT: Record<Score, string> = { 2: 'Spot on', 1: 'Partly there', 0: 'Not quite' }
const ICON: Record<Score, string> = { 2: '✓', 1: '~', 0: '✕' }

export function Quiz(props: { title: string; questions: Question[]; back: () => void; done: () => void; learn: (q: Question) => void }) {
  const [i, setI] = useState(0)
  const [scores, setScores] = useState<Score[]>([])
  const q = props.questions[i]

  if (!q) {
    const total = scores.reduce<number>((n, s) => n + s, 0)
    return (
      <>
        <header className="top">
          <div className="title">
            <h1 className="sm">{props.title}</h1>
          </div>
        </header>
        <div className="card center" data-testid="summary">
          <div style={{ fontSize: '3rem' }}>{total / (scores.length * 2 || 1) >= 0.7 ? '🎉' : '💪'}</div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-.03em', marginTop: 8 }}>
            {scores.filter((s) => s === 2).length} / {scores.length} right
          </h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Anything you missed will come back in your daily review.
          </p>
        </div>
        <button className="btn" onClick={props.done}>
          Back to home
        </button>
      </>
    )
  }

  return (
    <>
      <header className="top">
        <button className="round" onClick={props.back} aria-label="Back">
          ←
        </button>
        <div className="title">
          <h1 className="sm">{props.title}</h1>
          <div className="status">
            Question {i + 1} of {props.questions.length}
          </div>
        </div>
      </header>
      <div className="progress" data-topic={q.topic}>
        <span style={{ width: `${(i / props.questions.length) * 100}%` }} />
      </div>
      <Card
        key={q.id + i}
        q={q}
        learn={() => props.learn(q)}
        next={(s) => {
          setScores((x) => [...x, s])
          setI((n) => n + 1)
        }}
      />
    </>
  )
}

function Card({ q, next, learn }: { q: Question; next: (s: Score) => void; learn: () => void }) {
  const s = useStore()
  const textMode = canUseAI() && !s.settings.mcWhenOnline
  const options = useMemo(() => shuffle(q.options.map((text, idx) => ({ text, correct: idx === 0 }))), [q])
  const topic = TOPICS.find((t) => t.id === q.topic)!

  const [answer, setAnswer] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [grade, setGrade] = useState<Grade | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const touch = useRef<number | null>(null)

  const pick = (idx: number) => {
    if (grade) return
    const score: Score = options[idx].correct ? 2 : 0
    setPicked(idx)
    setGrade({ score, feedback: score ? '' : 'The right answer is highlighted in green.', modelAnswer: q.answer })
    recordAttempt({ questionId: q.id, score, mode: 'mc' })
  }

  const submit = async () => {
    if (!answer.trim()) return
    setBusy(true)
    setError('')
    try {
      const g = await gradeAnswer(q.id, answer.trim())
      setGrade(g)
      recordAttempt({ questionId: q.id, score: g.score, mode: 'text', answer: answer.trim() })
    } catch (e) {
      setError(`${(e as Error).message}. You can switch to multiple choice instead.`)
    } finally {
      setBusy(false)
    }
  }

  const dontKnow = () => {
    setGrade({ score: 0, feedback: "No problem, that's how you learn it.", modelAnswer: q.answer })
    recordAttempt({ questionId: q.id, score: 0, mode: textMode ? 'text' : 'mc', answer: '' })
  }

  const thumbsDown = async () => {
    await hideQuestion(q.id)
    setToast("Removed. You won't see this question again.")
    setTimeout(() => next(grade?.score ?? 0), 900)
  }

  return (
    <div
      className="swipe-in"
      data-topic={q.topic}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (grade && touch.current != null && touch.current - e.changedTouches[0].clientX > 70) next(grade.score)
        touch.current = null
      }}
    >
      <div className="card">
        <div className="chips">
          <span className="chip">
            {topic.emoji} {topic.name}
          </span>
          <span className="chip">{DIFFICULTIES[q.difficulty]}</span>
          <span className="chip role" data-testid="role">
            {q.role}
          </span>
          {q.source === 'ai' && <span className="chip">✨ AI</span>}
        </div>
        <p className="question" data-testid="question">
          {q.q}
        </p>

        {textMode && !grade && (
          <>
            <textarea
              data-testid="answer"
              placeholder="Type your answer in your own words…"
              autoComplete="off"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={busy}
            />
            <button className="btn" onClick={submit} disabled={busy || !answer.trim()}>
              {busy ? <span className="spinner" /> : 'Check my answer'}
            </button>
          </>
        )}

        {!textMode && (
          <div className="options">
            {options.map((o, idx) => (
              <button
                key={idx}
                className={`option ${grade && o.correct ? 'correct' : ''} ${picked === idx && !o.correct ? 'wrong' : ''}`}
                disabled={!!grade}
                onClick={() => pick(idx)}
              >
                <span className="key">{'ABCD'[idx]}</span>
                <span>{o.text}</span>
              </button>
            ))}
          </div>
        )}

        {!grade && (
          <div className="row">
            <button className="btn ghost" onClick={dontKnow} disabled={busy}>
              I don't know
            </button>
            {canUseAI() && (
              <button className="btn ghost" onClick={() => updateSettings({ mcWhenOnline: !s.settings.mcWhenOnline })} disabled={busy}>
                {textMode ? 'Multiple choice' : 'Type answer'}
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="small" style={{ color: 'var(--bad)', marginTop: 10 }}>
            {error}
          </p>
        )}
      </div>

      {grade && (
        <div className="card" data-testid="result">
          <div className="verdict">
            <span className={`badge s${grade.score}`}>{ICON[grade.score]}</span>
            <b>{VERDICT[grade.score]}</b>
          </div>
          {grade.feedback && <p className="feedback">{grade.feedback}</p>}
          <div className="model">
            <h3>Model answer</h3>
            <p>{grade.modelAnswer}</p>
            {q.explain && (
              <p className="muted small" style={{ fontWeight: 600, marginTop: 6 }}>
                {q.explain}
              </p>
            )}
          </div>
          {q.automation && (
            <div className="angle">
              <h3>🎭 Automation angle</h3>
              {q.automation}
            </div>
          )}
          <div className="row">
            <button className="btn ghost" onClick={learn}>
              📖 Learn more
            </button>
            <button className="btn ghost" style={{ flex: '0 0 64px' }} onClick={thumbsDown} aria-label="Bad question, remove it">
              👎
            </button>
          </div>
          <button className="btn" onClick={() => next(grade.score)}>
            Next →
          </button>
          <p className="muted small center" style={{ marginTop: 8 }}>
            or swipe left
          </p>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
