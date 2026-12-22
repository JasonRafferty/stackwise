import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronsDown, ChevronsUp, Clock, Map as MapIcon, MessageCircleQuestion, PartyPopper, Siren, Sparkles, ThumbsDown, TrendingUp, X } from 'lucide-react'
import { DIFFICULTIES, TOPICS, type Difficulty, type Grade, type Question, type Score } from '../shared/types.ts'
import { pickQuestions } from '../shared/srs.ts'
import { allQuestions, canUseAI, gradeAnswer, gradeFollowUp, hideQuestion, recordAttempt, setActive, updateSettings, useStore } from './store.ts'
import { topicLevels } from '../shared/levels.ts'
import { GUIDES, type Guide } from '../shared/guides.ts'
import { TopicIcon } from './icons.tsx'

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1])
const VERDICT: Record<Score, string> = { 2: 'Spot on', 1: 'Partly there', 0: 'Not quite' }
const ICON: Record<Score, React.ReactNode> = { 2: <Check size={22} strokeWidth={3} />, 1: <span>~</span>, 0: <X size={22} strokeWidth={3} /> }

export function Quiz(props: {
  title: string
  questions: Question[]
  pool?: Question[]
  start?: { i: number; scores: Score[] }
  back: () => void
  done: () => void
  learn: (q: Question) => void
  guide: (g: Guide) => void
}) {
  const s = useStore()
  const [i, setI] = useState(props.start?.i ?? 0)
  const [scores, setScores] = useState<Score[]>(props.start?.scores ?? [])
  const [questions, setQuestions] = useState(props.questions)
  // Level-up moments: compare each topic's level before and after every answer
  const levels = useMemo(() => topicLevels(allQuestions(s), s.attempts), [s])
  const prevLevels = useRef(levels)
  const [levelUp, setLevelUp] = useState('')
  useEffect(() => {
    for (const l of levels) {
      const before = prevLevels.current.find((x) => x.topic === l.topic)
      if (!before) continue
      const topicName = TOPICS.find((t) => t.id === l.topic)!.name
      if (l.mastered && !before.mastered) setLevelUp(`${topicName}: Senior passed. Topic mastered!`)
      else if (l.level > before.level) setLevelUp(`${topicName}: you're now ${DIFFICULTIES[l.level]}`)
    }
    prevLevels.current = levels
  }, [levels])
  useEffect(() => {
    if (!levelUp) return
    navigator.vibrate?.([20, 60, 20, 60, 40])
    const t = setTimeout(() => setLevelUp(''), 3500)
    return () => clearTimeout(t)
  }, [levelUp])

  /** Score of the current question once answered (before Next), so resuming never asks it twice */
  const [answered, setAnswered] = useState<Score | null>(null)

  // Save progress on the phone so this quiz can be resumed from home, even after closing the app
  useEffect(() => {
    const done = answered !== null
    setActive({
      title: props.title,
      questionIds: questions.map((q) => q.id),
      poolIds: props.pool?.map((q) => q.id),
      i: done ? i + 1 : i,
      scores: done ? [...scores, answered] : scores,
    })
  }, [i, scores, answered, questions, props.title, props.pool])
  const [toast, setToast] = useState('')
  const q = questions[i]

  /** Too easy / too hard: save the new level and swap the rest of this quiz to it. */
  const shiftLevel = (dir: 1 | -1) => {
    const next = Math.min(3, Math.max(1, q.difficulty + dir)) as Difficulty
    updateSettings({ level: next })
    if (props.pool) {
      const used = new Set(questions.slice(0, i + 1).map((x) => x.id))
      const remaining = questions.length - i - 1
      const fresh = pickQuestions(props.pool.filter((x) => x.difficulty === next && !used.has(x.id)), s.attempts, remaining)
      if (fresh.length) setQuestions([...questions.slice(0, i + 1), ...fresh])
    }
    setToast(`Level set to ${DIFFICULTIES[next]}`)
    setTimeout(() => setToast(''), 1600)
  }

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
          <div className="summary-ico">{total / (scores.length * 2 || 1) >= 0.7 ? <PartyPopper size={30} /> : <TrendingUp size={30} />}</div>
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
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">{props.title}</h1>
          <div className="status">
            Question {i + 1} of {questions.length}
          </div>
        </div>
      </header>
      <div className="progress" data-topic={q.topic}>
        <span style={{ width: `${(i / questions.length) * 100}%` }} />
      </div>
      <Card
        key={q.id + i}
        q={q}
        learn={() => props.learn(q)}
        guide={props.guide}
        shiftLevel={shiftLevel}
        answered={setAnswered}
        next={(s) => {
          setAnswered(null)
          if (s !== null) setScores((x) => [...x, s])
          setI((n) => n + 1)
        }}
      />
      {toast && <div className="toast">{toast}</div>}
      {levelUp && (
        <div className="levelup" role="status" data-testid="levelup">
          <PartyPopper size={22} /> {levelUp}
        </div>
      )}
    </>
  )
}

/** The guide that covers this question's concept, if there is one */
const guideFor = (q: Question) => (q.concept ? GUIDES.find((g) => g.diagrams.includes(q.concept!) || g.concepts?.includes(q.concept!)) : undefined)

function Card({ q, next, learn, guide, shiftLevel, answered }: { q: Question; next: (s: Score | null) => void; learn: () => void; guide: (g: Guide) => void; shiftLevel: (dir: 1 | -1) => void; answered: (s: Score) => void }) {
  const s = useStore()
  const [forceMC, setForceMC] = useState(false)
  const textMode = canUseAI() && !s.settings.mcWhenOnline && !forceMC
  const options = useMemo(() => shuffle(q.options.map((text, idx) => ({ text, correct: idx === 0, why: idx ? q.whyWrong?.[idx - 1] : undefined }))), [q])
  const related = guideFor(q)
  const [slow, setSlow] = useState(false)
  const cancelled = useRef(false)
  const [fu, setFu] = useState('')
  const [fuGrade, setFuGrade] = useState<Grade | null>(null)
  const [fuBusy, setFuBusy] = useState(false)
  const buzz = (score: Score) => navigator.vibrate?.(score ? 15 : [30, 50, 30])
  const topic = TOPICS.find((t) => t.id === q.topic)!

  const [answer, setAnswer] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [grade, setGrade] = useState<Grade | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const touch = useRef<number | null>(null)

  const [unsure, setUnsure] = useState(false)

  const pick = (idx: number) => {
    if (grade) return
    // A right answer you flagged as a guess only counts half, so it comes back for review sooner
    const score: Score = options[idx].correct ? (unsure ? 1 : 2) : 0
    setPicked(idx)
    const feedback = score === 1 ? 'Right, but you were guessing, so it counts as half and comes back sooner.' : score ? '' : 'The right answer is highlighted in green.'
    setGrade({ score, feedback, modelAnswer: q.answer })
    recordAttempt({ questionId: q.id, score, mode: 'mc' })
    answered(score)
    buzz(score)
  }

  const submit = async () => {
    if (!answer.trim()) return
    setBusy(true)
    setError('')
    setSlow(false)
    cancelled.current = false
    const timer = setTimeout(() => setSlow(true), 10_000)
    try {
      const g = await gradeAnswer(q.id, answer.trim())
      if (cancelled.current) return
      setGrade(g)
      recordAttempt({ questionId: q.id, score: g.score, mode: 'text', answer: answer.trim() })
      answered(g.score)
      buzz(g.score)
    } catch (e) {
      if (!cancelled.current) setError(`${(e as Error).message}. You can switch to multiple choice instead.`)
    } finally {
      clearTimeout(timer)
      setSlow(false)
      setBusy(false)
    }
  }

  /** ChatGPT is slow: answer this one as multiple choice instead (the late mark is ignored) */
  const useMC = () => {
    cancelled.current = true
    setBusy(false)
    setSlow(false)
    setForceMC(true)
  }

  const submitFollowUp = async () => {
    if (!fu.trim() || !grade?.followUp) return
    setFuBusy(true)
    try {
      setFuGrade(await gradeFollowUp(q.id, grade.followUp, fu.trim()))
    } catch (e) {
      setFuGrade({ score: 0, feedback: (e as Error).message, modelAnswer: '' })
    } finally {
      setFuBusy(false)
    }
  }

  const dontKnow = () => {
    setGrade({ score: 0, feedback: "No problem, that's how you learn it.", modelAnswer: q.answer })
    recordAttempt({ questionId: q.id, score: 0, mode: textMode ? 'text' : 'mc', answer: '' })
    answered(0)
  }

  const thumbsDown = async () => {
    await hideQuestion(q.id)
    setToast("Removed. You won't see this question again.")
    setTimeout(() => next(grade?.score ?? null), 900)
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
          <span className="chip with-ico">
            <TopicIcon topic={q.topic} size={13} /> {topic.name}
          </span>
          <span className="chip">{DIFFICULTIES[q.difficulty]}</span>
          <span className="chip role" data-testid="role">
            {q.role}
          </span>
          {q.source === 'ai' && (
            <span className="chip with-ico">
              <Sparkles size={13} /> AI
            </span>
          )}
        </div>
        {q.kind === 'scenario' && (
          <p className="scenario-label">
            <Siren size={14} strokeWidth={2.4} /> Scenario · what's wrong, and how would you fix it?
          </p>
        )}
        <p className={`question ${q.kind === 'scenario' ? 'scenario' : ''}`} data-testid="question">
          {q.q}
        </p>
        {q.log && <pre className="log" data-testid="log">{q.log}</pre>}
        <div className="level-row">
          <button className="mini" disabled={q.difficulty === 1} onClick={() => shiftLevel(-1)}>
            <ChevronsDown size={15} strokeWidth={2.4} /> Too hard
          </button>
          <button className="mini" disabled={q.difficulty === 3} onClick={() => shiftLevel(1)}>
            <ChevronsUp size={15} strokeWidth={2.4} /> Too easy
          </button>
        </div>

        {textMode && !grade && (
          <>
            <textarea
              data-testid="answer"
              placeholder={q.kind === 'scenario' ? 'What is the likely cause, and what would you do?' : 'Type your answer in your own words…'}
              autoComplete="off"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={busy}
            />
            <button className="btn" onClick={submit} disabled={busy || !answer.trim()}>
              {busy ? <span className="spinner" /> : 'Check my answer'}
            </button>
            {slow && (
              <div className="slow" data-testid="slow">
                <Clock size={16} /> ChatGPT is being slow.
                <button className="mini" onClick={useMC}>
                  Use multiple choice
                </button>
              </div>
            )}
          </>
        )}

        {!textMode && !grade && (
          <button className={`unsure ${unsure ? 'on' : ''}`} aria-pressed={unsure} onClick={() => setUnsure(!unsure)} data-testid="unsure">
            <span className="box">{unsure && <Check size={13} strokeWidth={3} />}</span>
            Not sure, I'm guessing
          </button>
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
                <span>
                  {o.text}
                  {grade && o.why && (
                    <small className="why" data-testid="why-wrong">
                      {o.why}
                    </small>
                  )}
                </span>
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
            <b>{grade.score === 1 && picked !== null ? 'Right guess' : VERDICT[grade.score]}</b>
          </div>
          {grade.feedback && <p className="feedback">{grade.feedback}</p>}
          {answer.trim() && textMode && (
            <div className="yours" data-testid="your-answer">
              <h3>Your answer</h3>
              <p>{answer.trim()}</p>
            </div>
          )}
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
              <h3>Automation angle</h3>
              {q.automation}
            </div>
          )}
          {grade.followUp && (
            <div className="followup" data-testid="followup">
              <h3>
                <MessageCircleQuestion size={15} /> Follow-up
              </h3>
              <p>{grade.followUp}</p>
              {!fuGrade ? (
                <>
                  <textarea placeholder="Your answer (optional)" autoComplete="off" value={fu} onChange={(e) => setFu(e.target.value)} disabled={fuBusy} />
                  <button className="btn ghost" disabled={fuBusy || !fu.trim()} onClick={submitFollowUp}>
                    {fuBusy ? <span className="spinner" /> : 'Answer follow-up'}
                  </button>
                </>
              ) : (
                <>
                  <p className="feedback">
                    <b>{VERDICT[fuGrade.score]}.</b> {fuGrade.feedback}
                  </p>
                  {fuGrade.modelAnswer && <p className="muted small">{fuGrade.modelAnswer}</p>}
                </>
              )}
            </div>
          )}
          {related && (
            <button className="guide-link" onClick={() => guide(related)} data-testid="guide-link">
              <MapIcon size={16} /> Guide: {related.title}
            </button>
          )}
          <div className="row">
            <button className="btn ghost" onClick={learn}>
              <BookOpen size={18} strokeWidth={2.4} /> Learn more
            </button>
            <button className="btn ghost" style={{ flex: '0 0 64px' }} onClick={thumbsDown} aria-label="Bad question, remove it">
              <ThumbsDown size={18} strokeWidth={2.4} />
            </button>
          </div>
          <button className="btn" onClick={() => next(grade.score)}>
            Next <ArrowRight size={18} strokeWidth={2.6} />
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
