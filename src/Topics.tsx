import { useMemo } from 'react'
import { ArrowLeft, BrainCircuit, ChevronRight } from 'lucide-react'
import { TOPICS } from '../shared/types.ts'
import { atLevel, topicLevels } from '../shared/levels.ts'
import { dueQuestions, pickQuestions, topicStats } from '../shared/srs.ts'
import { allQuestions, useStore } from './store.ts'
import { useMinute } from './Home.tsx'
import { TopicIcon } from './icons.tsx'
import type { View } from './App.tsx'

/** Daily review, then every topic to practise */
export function TopicsScreen({ back, go }: { back: () => void; go: (v: View) => void }) {
  const s = useStore()
  const minute = useMinute()
  const everything = allQuestions(s)
  const questions = useMemo(() => everything.filter((q) => !q.kind), [everything])
  const levels = useMemo(() => topicLevels(everything, s.attempts), [everything, s.attempts])
  const stats = useMemo(() => topicStats(questions, s.attempts, TOPICS.map((t) => t.id)), [questions, s.attempts])
  const due = useMemo(() => dueQuestions(everything, s.attempts), [everything, s.attempts, minute])

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">Topics</h1>
        </div>
      </header>

      <button className="guide-row review-row" disabled={!due.length} onClick={() => go({ name: 'quiz', title: 'Daily review', questions: due.slice(0, 20) })}>
        <span className="ico">
          <BrainCircuit size={20} strokeWidth={2.2} />
        </span>
        <span className="topic-copy">
          <b>Daily review</b>
          <small>{due.length ? `${due.length} due from questions you've seen` : 'All caught up'}</small>
        </span>
        {due.length > 0 && <ChevronRight size={18} className="muted" />}
      </button>

      <div className="grid topic-grid">
        {stats.map((st) => {
          const { id, name } = TOPICS.find((t) => t.id === st.topic)!
          return (
            <button
              key={id}
              className="tile grad topic-tile"
              data-topic={id}
              onClick={() => {
                const pool = questions.filter((q) => q.topic === id)
                go({ name: 'quiz', title: name, pool, questions: pickQuestions(atLevel(pool, s.settings.level, levels), s.attempts, s.settings.quizLength) })
              }}
            >
              <span className="ico">
                <TopicIcon topic={id} size={22} />
              </span>
              <span>
                <b>{name}</b>
                <small>
                  {st.seen} of {st.total} seen
                </small>
                <span className="track">
                  <span style={{ width: `${st.total ? (st.seen / st.total) * 100 : 0}%` }} />
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
