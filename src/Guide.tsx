import { useMemo } from 'react'
import Markdown from 'react-markdown'
import { ArrowLeft, Play } from 'lucide-react'
import { DIAGRAMS } from '../shared/diagrams.ts'
import type { Guide } from '../shared/guides.ts'
import { TOPICS } from '../shared/types.ts'
import { pickQuestions } from '../shared/srs.ts'
import { Mermaid } from './Mermaid.tsx'
import { allQuestions, useStore } from './store.ts'
import { TopicIcon } from './icons.tsx'
import type { View } from './App.tsx'

export function GuideScreen({ guide, back, go }: { guide: Guide; back: () => void; go: (v: View) => void }) {
  const s = useStore()
  const topic = TOPICS.find((t) => t.id === guide.topic)!
  // First section ("The short version"), then the diagrams, then the rest
  const [intro, rest] = useMemo(() => {
    const i = guide.body.indexOf('\n## ', 1)
    return i === -1 ? [guide.body, ''] : [guide.body.slice(0, i), guide.body.slice(i + 1)]
  }, [guide])

  const related = useMemo(() => {
    const qs = allQuestions(s).filter((q) => q.topic === guide.topic && !q.kind)
    const exact = qs.filter((q) => q.concept && guide.concepts.includes(q.concept))
    return exact.length >= 3 ? exact : qs
  }, [s, guide])

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">{guide.title}</h1>
          <div className="status">
            <TopicIcon topic={guide.topic} size={14} /> {topic.name}
          </div>
        </div>
      </header>

      <div className="card prose" data-testid="guide">
        <Markdown>{intro}</Markdown>
      </div>
      {guide.diagrams.map((d) =>
        DIAGRAMS[d] ? (
          <div className="card" key={d}>
            <p className="label" style={{ marginTop: 0 }}>
              {DIAGRAMS[d].title}
            </p>
            <Mermaid code={DIAGRAMS[d].mermaid} />
          </div>
        ) : null,
      )}
      {rest && (
        <div className="card prose">
          <Markdown>{rest}</Markdown>
        </div>
      )}
      <button
        className="btn grad"
        onClick={() => go({ name: 'quiz', title: guide.title, pool: related, questions: pickQuestions(related, s.attempts, 5) })}
      >
        <Play size={18} fill="currentColor" /> Quiz me on this
      </button>
    </>
  )
}
