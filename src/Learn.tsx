import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { DIAGRAMS } from '../shared/diagrams.ts'
import type { Explanation, Question } from '../shared/types.ts'
import { Mermaid } from './Mermaid.tsx'
import { cachedExplanation, canUseAI, fetchExplanation, reviseExplanation, useStore } from './store.ts'

const SUGGESTIONS = ['Make it simpler', 'Give me a different analogy', 'Draw a different diagram', 'Add a real example', 'Shorter please']

export function Learn({ question: q, back }: { question: Question; back: () => void }) {
  const { online } = useStore()
  const ai = canUseAI()
  /** Question whose latest note is already loaded */
  const loaded = useRef('')
  const [attempt, setAttempt] = useState(0)
  const [expl, setExpl] = useState<Explanation | null>(() => cachedExplanation(q.id))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [instruction, setInstruction] = useState('')
  const [revising, setRevising] = useState(false)
  const handmade = q.concept ? DIAGRAMS[q.concept] : undefined

  useEffect(() => {
    // Runs again when the AI becomes available, so opening this early still loads it
    if (!ai || loaded.current === q.id) return
    loaded.current = q.id
    setLoading(!expl)
    setError('')
    fetchExplanation(q.id)
      .then(setExpl)
      .catch((e) => !expl && setError((e as Error).message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id, ai, attempt])

  const revise = async (text: string) => {
    if (!text.trim() || !expl) return
    setRevising(true)
    setError('')
    try {
      setExpl(await reviseExplanation(q.id, text.trim(), expl))
      setInstruction('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRevising(false)
    }
  }

  const diagram = expl?.mermaid ?? handmade?.mermaid

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">Learn more</h1>
          <div className="status">{expl ? `Your note · saved ${new Date(expl.updatedAt).toLocaleDateString()}` : 'Explanation'}</div>
        </div>
      </header>

      <div className="card">
        <p className="question" style={{ fontSize: '1.15rem' }}>
          {q.q}
        </p>
        <div className="model">
          <h3>Short answer</h3>
          <p>{q.answer}</p>
        </div>
      </div>

      {diagram && (
        <div className="card">
          <p className="label" style={{ marginTop: 0 }}>
            {handmade && diagram === handmade.mermaid ? handmade.title : 'Diagram'}
          </p>
          <Mermaid code={diagram} />
        </div>
      )}

      <div className="card" data-testid="explanation">
        {loading ? (
          <div className="center" style={{ padding: 20 }}>
            <span className="spinner" style={{ display: 'inline-block' }} />
            <p className="muted small" style={{ marginTop: 10 }}>
              Writing a simple explanation…
            </p>
          </div>
        ) : expl ? (
          <div className="prose">
            <Markdown>{expl.markdown}</Markdown>
          </div>
        ) : (
          <div className="prose">
            <p>{q.explain}</p>
            {q.automation && <p><b>For automation:</b> {q.automation}</p>}
            <p className="muted small">{error || (online ? "ChatGPT isn't available right now, so there's no full explanation yet." : 'Connect to the internet for a full explanation. Once opened, it is saved for offline use.')}</p>
            {error && ai && (
              <button className="mini" onClick={() => ((loaded.current = ''), setAttempt((n) => n + 1))}>
                <RotateCcw size={14} /> Try again
              </button>
            )}
          </div>
        )}
      </div>

      {expl && canUseAI() && (
        <div className="card">
          <p className="label" style={{ marginTop: 0 }}>
            Not quite right? Tell it what to change
          </p>
          <div className="chips">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="mini" disabled={revising} onClick={() => revise(s)}>
                {s}
              </button>
            ))}
          </div>
          <textarea
            style={{ marginTop: 4, minHeight: 90 }}
            placeholder="e.g. explain it using a restaurant analogy, or add my own note: …"
            autoComplete="off"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            disabled={revising}
          />
          <button className="btn" onClick={() => revise(instruction)} disabled={revising || !instruction.trim()}>
            {revising ? <span className="spinner" /> : 'Update my note'}
          </button>
          {error && (
            <p className="small" style={{ color: 'var(--bad)', marginTop: 10 }}>
              {error}
            </p>
          )}
        </div>
      )}
    </>
  )
}
