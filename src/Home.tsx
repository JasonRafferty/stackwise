import { useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { BrainCircuit, ChevronRight, Flame, Play, RefreshCw, RotateCcw, Settings as Gear, Siren, Sparkles, Target, Trophy, Wand2 } from 'lucide-react'
import { DIFFICULTIES, TOPICS, type Difficulty, type Question, type TopicId } from '../shared/types.ts'
import { dueQuestions, pickQuestions, topicStats } from '../shared/srs.ts'
import { analytics, roleReadiness, weekly } from '../shared/analytics.ts'
import { GUIDES } from '../shared/guides.ts'
import { ScreenActive, allQuestions, canUseAI, generateQuestions, sync, updateSettings, useStore } from './store.ts'
import { SEED } from '../shared/bank/index.ts'
import { atLevel, topicLevels } from '../shared/levels.ts'
import { TopicIcon } from './icons.tsx'
import type { View } from './App.tsx'

const PAGES = ['Quiz', 'Learn', 'Stats'] as const

/** One-line names so topic tiles fit the Quiz page without scrolling */
const SHORT: Record<TopicId, string> = { arch: 'Architecture', net: 'Networking', dev: 'Development', devops: 'DevOps', infra: 'Infrastructure', auto: 'Automation' }

/** Re-render once a minute and when the app is reopened, so "due" counts and "today" stay right */
function useMinute() {
  const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const t = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return Math.floor(Date.now() / 60_000)
}

/** Three pages you swipe between (native scroll-snap, so it feels like a phone app). */
export function Home({ go }: { go: (v: View) => void }) {
  const s = useStore()
  const active = useContext(ScreenActive)
  const pager = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(() => Number(sessionStorage.getItem('sw.page') ?? 0))

  useEffect(() => {
    const el = pager.current
    if (el) el.scrollTo({ left: page * el.clientWidth, behavior: 'instant' as ScrollBehavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onScroll = () => {
    const el = pager.current
    if (!el?.clientWidth) return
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
    // Keep the last height while another screen is open, or your scroll position is lost on the way back
    const fit = () => {
      if (current.offsetHeight) el.style.height = `${current.offsetHeight}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(current)
    return () => ro.disconnect()
  }, [page])

  // The Quiz page fills the screen below the tabs, so it only scrolls on very small phones
  useEffect(() => {
    const fit = () => {
      const el = pager.current
      if (!el?.clientWidth) return
      // leave room for the shell's bottom padding (safe area) so the document is exactly one screen
      const below = parseFloat(getComputedStyle(el.parentElement!).paddingBottom) || 0
      el.style.setProperty('--fit', `${window.innerHeight - el.getBoundingClientRect().top - window.scrollY - below}px`)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [active, s.online])

  // Less bottom padding on the Quiz page so its tiles get the room
  useEffect(() => {
    document.body.classList.toggle('quiz-home', page === 0)
    window.dispatchEvent(new Event('resize'))
    return () => document.body.classList.remove('quiz-home')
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
        <RefreshButton />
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
        <section className="page quiz-fit" aria-label="Quiz">
          <QuizPage go={go} visible={active && page === 0} />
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

/** Sends unsaved answers, picks up a new app version if one was deployed, then reloads */
function RefreshButton() {
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    setBusy(true)
    try {
      await sync()
      const reg = await navigator.serviceWorker?.getRegistration()
      if (reg) {
        // A new version installs and takes over on its own (autoUpdate); give it a moment
        const swapped = new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }))
        await reg.update().catch(() => {})
        if (reg.installing || reg.waiting) await Promise.race([swapped, new Promise((r) => setTimeout(r, 3000))])
      }
    } finally {
      location.reload()
    }
  }
  return (
    <button className={`round ${busy ? 'spinning' : ''}`} aria-label="Refresh" onClick={refresh} disabled={busy} data-testid="refresh">
      <RefreshCw size={20} strokeWidth={2.2} />
    </button>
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
  const minute = useMinute()
  const a = useMemo(() => analytics(questions, s.attempts), [questions, s.attempts, minute])
  const levels = useMemo(() => topicLevels(questions, s.attempts), [questions, s.attempts])
  const week = useMemo(() => weekly(questions, s.attempts, TOPICS.map((t) => t.id)), [questions, s.attempts, minute])
  const roles = useMemo(() => roleReadiness(questions, s.attempts), [questions, s.attempts])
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
                const pool = questions.filter((q) => q.topic === weakest.key && !q.kind)
                go({ name: 'quiz', title: `Practise ${name(weakest.key)}`, pool, questions: pickQuestions(atLevel(pool, s.settings.level, levels), s.attempts, s.settings.quizLength) })
              }}
            >
              <small>Needs work · tap to practise</small>
              <b>{name(weakest.key)}</b>
              <small>{pct(weakest.accuracy)}</small>
            </button>
          )}
        </div>
      )}

      <p className="label">This week</p>
      <div className="card week" data-testid="weekly">
        <p>
          <b>{week.answered}</b> answered{week.answered > 0 && <> at <b>{pct(week.accuracy)}</b></>}
          {week.change !== null && week.answered > 0 && (
            <span className={week.change >= 0 ? 'up' : 'down'}>
              {' '}
              ({week.change >= 0 ? '+' : ''}
              {week.change} pts vs last week)
            </span>
          )}
        </p>
        {week.best && (
          <p>
            Most improved: <b>{name(week.best.topic)}</b> <span className="up">+{week.best.change} pts</span>
          </p>
        )}
        <button
          className="mini"
          onClick={() => {
            const pool = questions.filter((q) => q.topic === week.next && !q.kind)
            go({ name: 'quiz', title: `Practise ${name(week.next)}`, pool, questions: pickQuestions(atLevel(pool, s.settings.level, levels), s.attempts, s.settings.quizLength) })
          }}
        >
          <TopicIcon topic={week.next} size={14} /> Try {name(week.next)} next
        </button>
      </div>

      <p className="label">Your level</p>
      <div className="card stats" data-testid="levels">
        {levels.map((l) => (
          <div className="stat-row level-row-stat" key={l.topic} data-topic={l.topic}>
            <span className="stat-ico">
              <TopicIcon topic={l.topic} size={16} />
            </span>
            <span>{name(l.topic)}</span>
            <em className="lvl">{l.mastered ? 'Mastered' : DIFFICULTIES[l.level]}</em>
            <span />
            <span className="track">
              <span style={{ width: `${l.mastered ? 100 : Math.max(4, (Math.min(l.recent, 10) / 10) * Math.min(1, l.accuracy / 0.8) * 100)}%` }} />
            </span>
            <span />
            <small className="muted">{l.progress}</small>
          </div>
        ))}
      </div>
      <p className="hint">You pass a level by scoring 80% or more over your last 10 answers at it. Auto quizzes use these levels.</p>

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

      <p className="label">Role readiness</p>
      <div className="card stats" data-testid="roles">
        {roles.map((r) => (
          <div className="stat-row no-ico level-row-stat" key={r.role}>
            <span>{r.role}</span>
            <em className="lvl">{pct(r.readiness)}</em>
            <span className="track">
              <span style={{ width: `${Math.max(2, r.readiness * 100)}%` }} />
            </span>
            <small className="muted">
              {r.seen} of {r.questions} questions seen
            </small>
          </div>
        ))}
      </div>
      <p className="hint">How well you know each role's questions. Unseen questions count as 0, and questions you keep getting right count fully.</p>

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

function QuizPage({ go, visible }: { go: (v: View) => void; visible: boolean }) {
  const s = useStore()
  const minute = useMinute()
  const level = s.settings.level
  const everything = useMemo(() => allQuestions(s), [s])
  const questions = useMemo(() => everything.filter((q) => !q.kind), [everything])
  const scenarios = useMemo(() => everything.filter((q) => q.kind === 'scenario'), [everything])
  const levels = useMemo(() => topicLevels(everything, s.attempts), [everything, s.attempts])
  const due = useMemo(() => dueQuestions(everything, s.attempts), [everything, s.attempts, minute])
  const stats = useMemo(() => topicStats(questions, s.attempts, TOPICS.map((t) => t.id)), [questions, s.attempts])
  const [busyScn, setBusyScn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const quiz = (title: string, pool: Question[], n = s.settings.quizLength) =>
    go({ name: 'quiz', title, pool, questions: pickQuestions(atLevel(pool, level, levels), s.attempts, n) })

  const resume = () => {
    const a = s.active!
    const byId = new Map([...SEED, ...s.questions].map((q) => [q.id, q]))
    const ids = (xs: string[]) => xs.map((id) => byId.get(id)).filter((q): q is Question => !!q)
    // Scores line up with the answered questions, so skip both if a question no longer exists
    const answered = a.questionIds.slice(0, a.i).map((id, n) => ({ id, score: a.scores[n] })).filter((x) => byId.has(x.id))
    go({ name: 'quiz', title: a.title, questions: ids(a.questionIds), pool: a.poolIds && ids(a.poolIds), start: { i: answered.length, scores: answered.map((x) => x.score) } })
  }

  // AI questions open straight away only if you waited here; otherwise they wait on their tile
  const watching = useRef(visible)
  useEffect(() => {
    watching.current = visible
  }, [visible])
  type Kind = 'New scenarios' | 'New questions'
  const [ready, setReady] = useState<Partial<Record<Kind, Question[]>>>({})
  const open = (title: Kind, made: Question[]) => {
    setReady((r) => ({ ...r, [title]: undefined }))
    go({ name: 'quiz', title, questions: made })
  }
  const arrived = (title: Kind, made: Question[]) => (watching.current ? open(title, made) : setReady((r) => ({ ...r, [title]: made })))

  /** AI scenario aimed at a random topic, at your level for it */
  const newScenario = async () => {
    setBusyScn(true)
    setError('')
    try {
      const t = TOPICS[Math.floor(Math.random() * TOPICS.length)].id
      const made = await generateQuestions(t, level || levels.find((l) => l.topic === t)!.level, 3, 'scenario')
      if (!made.length) throw new Error('No scenarios came back, try again')
      arrived('New scenarios', made)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyScn(false)
    }
  }

  const generate = async () => {
    setBusy(true)
    setError('')
    try {
      const weakest = [...stats].sort((a, b) => (a.attempts ? a.accuracy : 0.5) - (b.attempts ? b.accuracy : 0.5))[0].topic as TopicId
      const made = await generateQuestions(weakest, level || levels.find((l) => l.topic === weakest)!.level, 5)
      if (!made.length) throw new Error('No questions came back, try again')
      arrived('New questions', made)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>

      {s.active && (
        <button className="resume" onClick={resume} data-testid="resume">
          <RotateCcw size={18} strokeWidth={2.4} />
          <span>
            <b>Resume {s.active.title}</b>
            <small>
              Question {s.active.i + 1} of {s.active.questionIds.length}
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
      )}

      <button className="tile wide grad hero compact" data-topic="arch" onClick={() => quiz('Quiz me', questions)}>
        <span className="ico">
          <Play size={22} strokeWidth={2.4} fill="currentColor" />
        </span>
        <span>
          <b>Quiz me</b>
          <small>{s.settings.quizLength} questions · {level ? DIFFICULTIES[level] : 'At your level'}</small>
        </span>
      </button>

      <div className="seg level" role="radiogroup" aria-label="Level">
        {([1, 2, 3, 0] as const).map((d) => (
          <button key={d} role="radio" aria-checked={level === d} onClick={() => updateSettings({ level: d })}>
            {d ? DIFFICULTIES[d] : 'Auto'}
          </button>
        ))}
      </div>

      <div className="grid actions">
        <button className="tile small grad" data-topic="infra" onClick={() => quiz('Scenarios', scenarios, 5)}>
          <span className="ico">
            <Siren size={20} strokeWidth={2.2} />
          </span>
          <span>
            <b>Scenarios</b>
            <small>Real incidents to fix</small>
          </span>
        </button>
        <button className="tile small" disabled={!ready['New scenarios'] && (busyScn || !canUseAI())} onClick={() => (ready['New scenarios'] ? open('New scenarios', ready['New scenarios']) : newScenario())}>
          <span className="ico">{busyScn ? <span className="spinner" /> : <Wand2 size={20} strokeWidth={2.2} />}</span>
          <span>
            <b>New scenarios</b>
            <small>{ready['New scenarios'] ? 'Ready, tap to start' : busyScn ? 'Writing them…' : canUseAI() ? 'AI, mixed topics' : 'Needs a connection'}</small>
          </span>
        </button>
      </div>

      <div className="grid actions">
        <button className="tile small" disabled={!due.length} onClick={() => go({ name: 'quiz', title: 'Daily review', questions: due.slice(0, 20) })}>
          <span className="ico">
            <BrainCircuit size={20} strokeWidth={2.2} />
          </span>
          <span>
            <b>Daily review</b>
            <small>{due.length ? `${due.length} due` : 'All caught up'}</small>
          </span>
        </button>
        <button className="tile small" disabled={!ready['New questions'] && (busy || !canUseAI())} onClick={() => (ready['New questions'] ? open('New questions', ready['New questions']) : generate())}>
          <span className="ico">{busy ? <span className="spinner" /> : <Sparkles size={20} strokeWidth={2.2} />}</span>
          <span>
            <b>New questions</b>
            <small>{ready['New questions'] ? 'Ready, tap to start' : busy ? 'Writing them…' : canUseAI() ? 'AI, aimed at weak spots' : 'Needs a connection'}</small>
          </span>
        </button>
      </div>
      {error && (
        <p className="small center" style={{ color: 'var(--bad)', marginTop: 8 }}>
          {error}
        </p>
      )}

      <p className="label topics-label">Topics</p>
      <div className="topic-grid">
        {TOPICS.map((t) => {
          const st = stats.find((x) => x.topic === t.id)!
          return (
            <button key={t.id} className="tile grad topic-tile" data-topic={t.id} aria-label={t.name} onClick={() => quiz(t.name, questions.filter((q) => q.topic === t.id))}>
              <span className="topic-head">
                <span className="ico">
                  <TopicIcon topic={t.id} />
                </span>
                <small>
                  {st.seen}/{st.total}
                </small>
              </span>
              <b>{SHORT[t.id]}</b>
              <span className="track">
                <span style={{ width: `${st.total ? (st.seen / st.total) * 100 : 0}%` }} />
              </span>
            </button>
          )
        })}
      </div>

    </>
  )
}
