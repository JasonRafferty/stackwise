import { useEffect, useMemo, useRef, useState } from 'react'
import { BrainCircuit, ChevronDown, ChevronRight, Flame, Play, Settings as Gear, Sparkles, Target, Trophy } from 'lucide-react'
import { DIFFICULTIES, TOPICS, type Difficulty, type Question, type TopicId } from '../shared/types.ts'
import { dueQuestions, pickQuestions, topicStats } from '../shared/srs.ts'
import { analytics } from '../shared/analytics.ts'
import { GUIDES } from '../shared/guides.ts'
import { allQuestions, canUseAI, generateQuestions, updateSettings, useStore } from './store.ts'
import { TopicIcon } from './icons.tsx'
import { atLevel, type View } from './App.tsx'

const PAGES = ['Quiz', 'Learn', 'Stats'] as const

/** Three pages you swipe between (native scroll-snap, so it feels like a phone app). */
export function Home({ go }: { go: (v: View) => void }) {
  const s = useStore()
  const pager = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(() => Number(sessionStorage.getItem('sw.page') ?? 0))

  useEffect(() => {
    const el = pager.current
    if (el) el.scrollTo({ left: page * el.clientWidth, behavior: 'instant' as ScrollBehavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onScroll = () => {
    const el = pager.current
    if (!el) return
    const p = Math.round(el.scrollLeft / el.clientWidth)
    if (p !== page) {
      setPage(p)
      sessionStorage.setItem('sw.page', String(p))
    }
  }
  // The pager is as tall as the page you're on (not the longest page)
  useEffect(() => {
    const el = pager.current
    const current = el?.children[page] as HTMLElement | undefined
    if (!el || !current) return
    const fit = () => (el.style.height = `${current.offsetHeight}px`)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(current)
    return () => ro.disconnect()
  }, [page])

  const jump = (p: number) => pager.current?.scrollTo({ left: p * pager.current.clientWidth, behavior: 'smooth' })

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
      <div className="seg tabs" role="tablist">
        {PAGES.map((p, i) => (
          <button key={p} role="tab" aria-selected={page === i} aria-checked={page === i} onClick={() => jump(i)}>
            {p}
          </button>
        ))}
      </div>
      <div className="pager" ref={pager} onScroll={onScroll}>
        <section className="page" aria-label="Quiz">
          <QuizPage go={go} />
        </section>
        <section className="page" aria-label="Learn">
          <LearnPage go={go} />
        </section>
        <section className="page" aria-label="Stats">
          <StatsPage go={go} />
        </section>
      </div>
    </>
  )
}

function LearnPage({ go }: { go: (v: View) => void }) {
  return (
    <>
      {TOPICS.map((t) => (
        <div key={t.id} data-topic={t.id}>
          <p className="label topic-label">
            <span className="ico grad xs">
              <TopicIcon topic={t.id} size={14} />
            </span>
            {t.name}
          </p>
          <div className="guide-list">
            {GUIDES.filter((g) => g.topic === t.id).map((g) => (
              <button key={g.id} className="guide-row" onClick={() => go({ name: 'guide', guide: g })}>
                <span className="topic-copy">
                  <b>{g.title}</b>
                  <small>{g.summary}</small>
                </span>
                <ChevronRight size={18} className="muted" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

function StatsPage({ go }: { go: (v: View) => void }) {
  const s = useStore()
  const questions = useMemo(() => allQuestions(s), [s])
  const a = useMemo(() => analytics(questions, s.attempts), [questions, s.attempts])
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const topics = [...a.topics].sort((x, y) => y.accuracy - x.accuracy)
  const strongest = topics.filter((t) => t.attempts >= 3 && t.accuracy > 0)[0]
  const weakest = topics.filter((t) => t.attempts >= 3).at(-1)
  const maxDay = Math.max(1, ...a.daily.map((d) => d.count))
  const name = (id: string) => TOPICS.find((t) => t.id === id)?.name ?? id

  if (!a.answered)
    return (
      <div className="card center">
        <p className="muted">Answer some questions and your analytics will build up here: accuracy, streaks, strengths and weak spots.</p>
      </div>
    )

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <Target size={18} />
          <b data-testid="kpi-accuracy">{pct(a.accuracy)}</b>
          <small>Accuracy</small>
        </div>
        <div className="kpi">
          <Flame size={18} />
          <b>{a.streak}</b>
          <small>Day streak</small>
        </div>
        <div className="kpi">
          <Trophy size={18} />
          <b>{a.mastered}</b>
          <small>Mastered</small>
        </div>
      </div>
      <p className="muted small center" style={{ marginTop: 10 }}>
        {a.answered} answered · {a.last7} this week · best streak {a.bestStreak} {a.bestStreak === 1 ? 'day' : 'days'}
      </p>

      {(strongest || weakest) && (
        <div className="grid" style={{ marginTop: 14 }}>
          {strongest && (
            <div className="tile grad small-stat" data-topic={strongest.key}>
              <small>Strongest</small>
              <b>{name(strongest.key)}</b>
              <small>{pct(strongest.accuracy)}</small>
            </div>
          )}
          {weakest && weakest !== strongest && (
            <button
              className="tile grad small-stat"
              data-topic={weakest.key}
              onClick={() => {
                const pool = questions.filter((q) => q.topic === weakest.key)
                go({ name: 'quiz', title: `Practise ${name(weakest.key)}`, pool, questions: pickQuestions(atLevel(pool, s.settings.level), s.attempts, s.settings.quizLength) })
              }}
            >
              <small>Needs work · tap to practise</small>
              <b>{name(weakest.key)}</b>
              <small>{pct(weakest.accuracy)}</small>
            </button>
          )}
        </div>
      )}

      <p className="label">Last 14 days</p>
      <div className="card">
        <div className="bars" aria-label="Answers per day">
          {a.daily.map((d) => (
            <div key={d.day} className="bar-col" title={`${d.day}: ${d.count}`}>
              <span className="bar-fill" style={{ height: `${(d.count / maxDay) * 100}%` }} />
              <small>{d.label}</small>
            </div>
          ))}
        </div>
      </div>

      <p className="label">By topic</p>
      <div className="card stats">
        {TOPICS.map((t) => {
          const g = a.topics.find((x) => x.key === t.id)
          return (
            <div className="stat-row" key={t.id} data-topic={t.id}>
              <span className="stat-ico">
                <TopicIcon topic={t.id} size={16} />
              </span>
              <span>{t.name}</span>
              <em>{g ? `${pct(g.accuracy)} · ${g.attempts}` : '-'}</em>
              <span />
              <span className="track">
                <span style={{ width: `${g ? Math.max(4, g.accuracy * 100) : 0}%` }} />
              </span>
            </div>
          )
        })}
      </div>

      <p className="label">By level</p>
      <div className="card stats">
        {([1, 2, 3] as Difficulty[]).map((d) => {
          const g = a.difficulties.find((x) => x.key === String(d))
          return (
            <div className="stat-row no-ico" key={d}>
              <span>{DIFFICULTIES[d]}</span>
              <em>{g ? `${pct(g.accuracy)} · ${g.attempts}` : '-'}</em>
              <span className="track">
                <span style={{ width: `${g ? Math.max(4, g.accuracy * 100) : 0}%` }} />
              </span>
            </div>
          )
        })}
      </div>

      {a.roles.length > 0 && (
        <>
          <p className="label">By role</p>
          <div className="card stats">
            {a.roles.map((g) => (
              <div className="stat-row no-ico" key={g.key}>
                <span>{g.key}</span>
                <em>
                  {pct(g.accuracy)} · {g.attempts}
                </em>
                <span className="track">
                  <span style={{ width: `${Math.max(4, g.accuracy * 100)}%` }} />
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {a.mostMissed.length > 0 && (
        <>
          <p className="label">Most missed</p>
          <div className="guide-list">
            {a.mostMissed.map(({ question, misses }) => (
              <button key={question.id} className="guide-row" data-topic={question.topic} onClick={() => go({ name: 'learn', question })}>
                <span className="topic-copy">
                  <b>{question.q}</b>
                  <small>
                    Missed {misses}× · tap to learn it
                  </small>
                </span>
                <ChevronRight size={18} className="muted" />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

function QuizPage({ go }: { go: (v: View) => void }) {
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

    </>
  )
}
