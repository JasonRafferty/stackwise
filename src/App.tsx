import { useEffect, useMemo, useState } from 'react'
import { BrainCircuit, ChevronDown, Play, Settings as Gear, Sparkles } from 'lucide-react'
import { DIFFICULTIES, TOPICS, type Question, type TopicId } from '../shared/types.ts'
import { dueQuestions, pickQuestions, topicStats } from '../shared/srs.ts'
import { allQuestions, canUseAI, generateQuestions, sync, updateSettings, useStore, type Settings } from './store.ts'
import { Quiz } from './Quiz.tsx'
import { Learn } from './Learn.tsx'
import { TopicIcon } from './icons.tsx'
import { SettingsScreen } from './Settings.tsx'

export type View =
  | { name: 'home' }
  /** pool = every question this quiz may draw from (any level), so "too easy/hard" can swap in others */
  | { name: 'quiz'; title: string; questions: Question[]; pool?: Question[] }
  | { name: 'learn'; question: Question }
  | { name: 'settings' }

export const atLevel = (qs: Question[], level: Settings['level']) => (level ? qs.filter((q) => q.difficulty === level) : qs)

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
      {view.name === 'quiz' && (
        <Quiz key={stack.length} title={view.title} questions={view.questions} pool={view.pool} back={back} done={home} learn={(q) => go({ name: 'learn', question: q })} />
      )}
      {view.name === 'learn' && <Learn question={view.question} back={back} />}
      {view.name === 'settings' && <SettingsScreen back={back} />}
    </div>
  )
}

function Home({ go }: { go: (v: View) => void }) {
  const s = useStore()
  const level = s.settings.level
  const questions = useMemo(() => allQuestions(s), [s])
  const due = useMemo(() => dueQuestions(questions, s.attempts), [questions, s.attempts])
  const stats = useMemo(() => topicStats(questions, s.attempts, TOPICS.map((t) => t.id)), [questions, s.attempts])
  const [topicsOpen, setTopicsOpen] = useState(() => localStorage.getItem('sw.topicsOpen') === '1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggleTopics = () => {
    localStorage.setItem('sw.topicsOpen', topicsOpen ? '0' : '1')
    setTopicsOpen(!topicsOpen)
  }

  const quiz = (title: string, pool: Question[]) => go({ name: 'quiz', title, pool, questions: pickQuestions(atLevel(pool, level), s.attempts, s.settings.quizLength) })

  const generate = async () => {
    setBusy(true)
    setError('')
    try {
      const weakest = [...stats].sort((a, b) => (a.attempts ? a.accuracy : 0.5) - (b.attempts ? b.accuracy : 0.5))[0].topic as TopicId
      const made = await generateQuestions(weakest, level || 2, 5)
      if (!made.length) throw new Error('No questions came back, try again')
      go({ name: 'quiz', title: 'New questions', questions: made })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="top">
        <div className="title">
          <h1>Stackwise</h1>
          {!s.online && (
            <div className="status" data-testid="status">
              <span className="dot off" />
              <span>Offline · multiple choice</span>
            </div>
          )}
        </div>
        <button className="round" aria-label="Settings" onClick={() => go({ name: 'settings' })}>
          <Gear size={20} strokeWidth={2.2} />
        </button>
      </header>

      <button className="tile wide grad hero" data-topic="arch" onClick={() => quiz('Quiz me', questions)}>
        <span className="ico">
          <Play size={22} strokeWidth={2.4} fill="currentColor" />
        </span>
        <span>
          <b>Quiz me</b>
          <small>{s.settings.quizLength} questions · {level ? DIFFICULTIES[level] : 'Mixed levels'}</small>
        </span>
      </button>

      <div className="seg level" role="radiogroup" aria-label="Level">
        {([1, 2, 3, 0] as const).map((d) => (
          <button key={d} role="radio" aria-checked={level === d} onClick={() => updateSettings({ level: d })}>
            {d ? DIFFICULTIES[d] : 'Mixed'}
          </button>
        ))}
      </div>

      <div className="grid" style={{ marginTop: 12 }}>
        <button className="tile small" disabled={!due.length} onClick={() => go({ name: 'quiz', title: 'Daily review', questions: due.slice(0, 20) })}>
          <span className="ico">
            <BrainCircuit size={20} strokeWidth={2.2} />
          </span>
          <span>
            <b>Daily review</b>
            <small>{due.length ? `${due.length} due` : 'All caught up'}</small>
          </span>
        </button>
        <button className="tile small" disabled={busy || !canUseAI()} onClick={generate}>
          <span className="ico">{busy ? <span className="spinner" /> : <Sparkles size={20} strokeWidth={2.2} />}</span>
          <span>
            <b>New questions</b>
            <small>{canUseAI() ? 'AI, aimed at weak spots' : 'Needs a connection'}</small>
          </span>
        </button>
      </div>
      {error && (
        <p className="small center" style={{ color: 'var(--bad)', marginTop: 8 }}>
          {error}
        </p>
      )}

      <button className="section-toggle" aria-expanded={topicsOpen} onClick={toggleTopics}>
        <span>Topics</span>
        <ChevronDown size={18} strokeWidth={2.4} className="chev" />
      </button>
      {topicsOpen && (
        <div className="topic-list">
          {TOPICS.map((t) => {
            const st = stats.find((x) => x.topic === t.id)!
            return (
              <button key={t.id} className="topic-row" data-topic={t.id} onClick={() => quiz(t.name, questions.filter((q) => q.topic === t.id))}>
                <span className="ico grad">
                  <TopicIcon topic={t.id} />
                </span>
                <span className="topic-copy">
                  <b>{t.name}</b>
                  <small>
                    {st.seen}/{st.total} seen{st.attempts ? ` · ${Math.round(st.accuracy * 100)}% accuracy` : ''}
                  </small>
                  <span className="track">
                    <span style={{ width: `${st.total ? (st.seen / st.total) * 100 : 0}%` }} />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}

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
                    <span className="stat-ico">
                      <TopicIcon topic={x.topic} size={16} />
                    </span>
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
