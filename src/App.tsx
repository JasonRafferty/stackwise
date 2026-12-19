import { useEffect, useMemo, useState } from 'react'
import { DIFFICULTIES, TOPICS, type Difficulty, type Question, type TopicId } from '../shared/types.ts'
import { dueQuestions, pickQuestions, topicStats } from '../shared/srs.ts'
import { allQuestions, canUseAI, generateQuestions, sync, useStore } from './store.ts'
import { Quiz } from './Quiz.tsx'
import { Learn } from './Learn.tsx'

export type View =
  | { name: 'home' }
  | { name: 'pick' }
  | { name: 'quiz'; title: string; questions: Question[] }
  | { name: 'learn'; question: Question }

export function App() {
  const [stack, setStack] = useState<View[]>([{ name: 'home' }])
  const view = stack[stack.length - 1]

  const go = (v: View) => {
    history.pushState(null, '')
    setStack((s) => [...s, v])
  }
  const back = () => history.back()
  const home = () => {
    const depth = stack.length - 1
    if (depth > 0) history.go(-depth)
  }

  // Android back gesture / browser back pops a screen
  useEffect(() => {
    const onPop = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    void sync()
    scrollTo(0, 0)
  }, [view])

  return (
    <div className="shell" data-topic={view.name === 'learn' ? view.question.topic : undefined}>
      {view.name === 'home' && <Home go={go} />}
      {view.name === 'pick' && <Pick go={go} back={back} />}
      {view.name === 'quiz' && <Quiz key={stack.length} title={view.title} questions={view.questions} back={back} done={home} learn={(q) => go({ name: 'learn', question: q })} />}
      {view.name === 'learn' && <Learn question={view.question} back={back} />}
    </div>
  )
}

function Status() {
  const s = useStore()
  const label = !s.online ? 'Offline · multiple choice' : s.aiReady ? 'Online · AI marking on' : 'Online · AI unavailable'
  return (
    <div className="status" data-testid="status">
      <span className={`dot ${s.online && s.aiReady ? 'ok' : 'off'}`} />
      <span>{label}</span>
    </div>
  )
}

function Home({ go }: { go: (v: View) => void }) {
  const s = useStore()
  const questions = useMemo(() => allQuestions(s), [s])
  const due = useMemo(() => dueQuestions(questions, s.attempts), [questions, s.attempts])
  const stats = useMemo(() => topicStats(questions, s.attempts, TOPICS.map((t) => t.id)), [questions, s.attempts])
  const answeredToday = s.attempts.filter((a) => a.ts > new Date().setHours(0, 0, 0, 0)).length

  return (
    <>
      <header className="top">
        <div className="title">
          <h1>Stackwise</h1>
          <Status />
        </div>
      </header>

      <div className="grid">
        <button
          className="tile wide grad hero"
          data-topic="arch"
          disabled={!due.length}
          onClick={() => go({ name: 'quiz', title: 'Daily review', questions: due.slice(0, 20) })}
        >
          <span className="count">{due.length} due</span>
          <span className="emoji">🧠</span>
          <span>
            <b>Daily review</b>
            <small>{due.length ? 'Questions you need to see again, right on time' : `All caught up · ${answeredToday} answered today`}</small>
          </span>
        </button>
        <button className="tile dark" onClick={() => go({ name: 'quiz', title: 'Quick 10', questions: pickQuestions(questions, s.attempts, 10) })}>
          <span className="emoji">⚡</span>
          <span>
            <b>Quick 10</b>
            <small>Mixed topics</small>
          </span>
        </button>
        <button className="tile" onClick={() => go({ name: 'pick' })}>
          <span className="emoji">🎯</span>
          <span>
            <b>Choose</b>
            <small>Topic + difficulty</small>
          </span>
        </button>
      </div>

      <p className="label">Topics</p>
      <div className="grid">
        {TOPICS.map((t) => {
          const st = stats.find((x) => x.topic === t.id)!
          return (
            <button
              key={t.id}
              className="tile grad"
              data-topic={t.id}
              onClick={() =>
                go({ name: 'quiz', title: t.name, questions: pickQuestions(questions.filter((q) => q.topic === t.id), s.attempts, 10) })
              }
            >
              <span className="count">
                {st.seen}/{st.total}
              </span>
              <span className="emoji">{t.emoji}</span>
              <span>
                <b>{t.name}</b>
                <small>{st.attempts ? `${Math.round(st.accuracy * 100)}% accuracy` : 'Not started'}</small>
              </span>
              <span className="bar">
                <span style={{ width: `${st.total ? (st.seen / st.total) * 100 : 0}%` }} />
              </span>
            </button>
          )
        })}
      </div>

      <p className="label">Weak spots</p>
      <div className="card">
        {stats.some((x) => x.attempts) ? (
          <div className="stats">
            {[...stats]
              .filter((x) => x.attempts)
              .sort((a, b) => a.accuracy - b.accuracy)
              .map((x) => {
                const t = TOPICS.find((t) => t.id === x.topic)!
                return (
                  <div className="stat-row" key={x.topic} data-topic={x.topic}>
                    <span>{t.emoji}</span>
                    <span>{t.name}</span>
                    <em>{Math.round(x.accuracy * 100)}%</em>
                    <span />
                    <span className="track">
                      <span style={{ width: `${Math.max(4, x.accuracy * 100)}%` }} />
                    </span>
                  </div>
                )
              })}
          </div>
        ) : (
          <p className="muted small">Answer a few questions and your weakest topics will show up here.</p>
        )}
      </div>
    </>
  )
}

function Pick({ go, back }: { go: (v: View) => void; back: () => void }) {
  const s = useStore()
  const [topic, setTopic] = useState<TopicId | 'all'>('all')
  const [diff, setDiff] = useState<Difficulty | 0>(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const questions = useMemo(() => allQuestions(s), [s])
  const pool = questions.filter((q) => (topic === 'all' || q.topic === topic) && (!diff || q.difficulty === diff))

  const generate = async () => {
    setBusy(true)
    setError('')
    try {
      const t = topic === 'all' ? weakest() : topic
      const made = await generateQuestions(t, diff || 2, 5)
      if (!made.length) throw new Error('No questions came back, try again')
      go({ name: 'quiz', title: 'Fresh AI questions', questions: made })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const weakest = (): TopicId => {
    const st = topicStats(questions, s.attempts, TOPICS.map((t) => t.id))
    return [...st].sort((a, b) => (a.attempts ? a.accuracy : 0.5) - (b.attempts ? b.accuracy : 0.5))[0].topic
  }

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          ←
        </button>
        <div className="title">
          <h1 className="sm">Choose a quiz</h1>
        </div>
      </header>

      <p className="label">Topic</p>
      <div className="grid">
        {[{ id: 'all' as const, name: 'Everything', emoji: '🌍' }, ...TOPICS].map((t) => (
          <button
            key={t.id}
            className={`tile ${topic === t.id ? 'grad' : ''}`}
            style={{ minHeight: 84 }}
            data-topic={t.id === 'all' ? 'arch' : t.id}
            aria-pressed={topic === t.id}
            onClick={() => setTopic(t.id)}
          >
            <span>
              <b>
                {t.emoji} {t.name}
              </b>
            </span>
          </button>
        ))}
      </div>

      <p className="label">Difficulty</p>
      <div className="seg" role="radiogroup">
        {([0, 1, 2, 3] as const).map((d) => (
          <button key={d} role="radio" aria-checked={diff === d} onClick={() => setDiff(d)}>
            {d ? DIFFICULTIES[d] : 'Mixed'}
          </button>
        ))}
      </div>

      <button className="btn" style={{ marginTop: 24 }} disabled={!pool.length} onClick={() => go({ name: 'quiz', title: 'Your quiz', questions: pickQuestions(pool, s.attempts, 10) })}>
        Start · {Math.min(10, pool.length)} of {pool.length} questions
      </button>
      <button className="btn grad" data-topic="arch" disabled={busy || !canUseAI()} onClick={generate}>
        {busy ? <span className="spinner" /> : '✨ Generate 5 new questions with AI'}
      </button>
      <p className="muted small center" style={{ marginTop: 10 }}>
        {canUseAI()
          ? topic === 'all'
            ? 'AI targets your weakest topic and avoids questions you already have.'
            : 'AI avoids questions you already have and leans on what you got wrong.'
          : 'AI generation needs a connection.'}
      </p>
      {error && <p className="small center" style={{ color: 'var(--bad)', marginTop: 8 }}>{error}</p>}
    </>
  )
}
