import { useEffect, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Lightbulb, RotateCcw, Trash2 } from 'lucide-react'
import type { View } from './App.tsx'
import { DIFFICULTIES } from '../shared/types.ts'
import { addImprovement, allQuestions, deleteImprovement, listImprovements, setImprovementStatus, updateSettings, useStore, type Improvement } from './store.ts'

export function SettingsScreen({ back, go }: { back: () => void; go: (v: View) => void }) {
  const s = useStore()
  const { level, mcWhenOnline, quizLength } = s.settings
  const aiCount = s.questions.length

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">Settings</h1>
        </div>
      </header>

      <p className="label">Level</p>
      <div className="seg" role="radiogroup" aria-label="Level">
        {([1, 2, 3, 0] as const).map((d) => (
          <button key={d} role="radio" aria-checked={level === d} onClick={() => updateSettings({ level: d })}>
            {d ? DIFFICULTIES[d] : 'Auto'}
          </button>
        ))}
      </div>
      <p className="hint">Auto uses your own level in each topic (see Stats). Too easy and Too hard on a question change the rest of that quiz only.</p>

      <p className="label">Answer style when online</p>
      <div className="seg" role="radiogroup" aria-label="Answer style">
        <button role="radio" aria-checked={!mcWhenOnline} onClick={() => updateSettings({ mcWhenOnline: false })}>
          Type it
        </button>
        <button role="radio" aria-checked={mcWhenOnline} onClick={() => updateSettings({ mcWhenOnline: true })}>
          Multiple choice
        </button>
      </div>
      <p className="hint">Typed answers are marked by AI. Offline always uses multiple choice.</p>

      <p className="label">Questions per quiz</p>
      <div className="seg" role="radiogroup" aria-label="Questions per quiz">
        {[5, 10, 20].map((n) => (
          <button key={n} role="radio" aria-checked={quizLength === n} onClick={() => updateSettings({ quizLength: n })}>
            {n}
          </button>
        ))}
      </div>

      <p className="label">Feedback</p>
      <button className="guide-row" onClick={() => go({ name: 'improvements' })} data-testid="open-improvements">
        <span className="stat-ico">
          <Lightbulb size={16} />
        </span>
        <span className="topic-copy">
          <b>Improvements</b>
          <small>Ideas and fixes for the app</small>
        </span>
        <ChevronRight size={18} className="muted" />
      </button>

      <p className="label">Status</p>
      <div className="card settings-list">
        <div>
          <span>Connection</span>
          <b>{s.online ? 'Online' : 'Offline'}</b>
        </div>
        <div>
          <span>AI (ChatGPT)</span>
          <b data-testid="ai-status">{s.online && s.aiReady ? 'Ready' : 'Unavailable'}</b>
        </div>
        <div>
          <span>Questions</span>
          <b>
            {allQuestions(s).length} ({aiCount} from AI)
          </b>
        </div>
        <div>
          <span>Answers given</span>
          <b>{s.attempts.length}</b>
        </div>
        <div>
          <span>Waiting to sync</span>
          <b>{s.pending.length}</b>
        </div>
      </div>
    </>
  )
}

/** Notes for Claude: saved on the server, picked up and built next session. */
export function Improvements({ back }: { back: () => void }) {
  const [items, setItems] = useState<Improvement[] | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Delete needs a second tap to confirm */
  const [confirming, setConfirming] = useState<string | null>(null)

  const load = () =>
    listImprovements()
      .then(setItems)
      .catch(() => setError('Could not load improvements. Are you online?'))
  useEffect(() => {
    void load()
  }, [])

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const open = items?.filter((x) => x.status === 'open') ?? []
  const done = items?.filter((x) => x.status === 'done') ?? []
  const row = (x: Improvement) => (
    <div className="card improvement" key={x.id} data-status={x.status} data-testid="improvement">
      <p>{x.text}</p>
      <div className="improvement-foot">
        <small className="muted">
          {x.status === 'done' ? `Done ${new Date(x.done ?? x.created).toLocaleDateString('en-GB')}` : `Added ${new Date(x.created).toLocaleDateString('en-GB')}`}
        </small>
        <span>
          <button className="mini" disabled={busy} onClick={() => run(() => setImprovementStatus(x.id, x.status === 'done' ? 'open' : 'done'))}>
            {x.status === 'done' ? <><RotateCcw size={14} /> Reopen</> : <><Check size={14} /> Done</>}
          </button>
          {confirming === x.id ? (
            <button className="mini danger" disabled={busy} onClick={() => run(() => deleteImprovement(x.id))} onBlur={() => setConfirming(null)} autoFocus>
              <Trash2 size={14} /> Tap to delete
            </button>
          ) : (
            <button className="mini" disabled={busy} aria-label="Delete" onClick={() => setConfirming(x.id)}>
              <Trash2 size={14} />
            </button>
          )}
        </span>
      </div>
    </div>
  )

  return (
    <>
      <header className="top">
        <button className="round" onClick={back} aria-label="Back">
          <ArrowLeft size={20} strokeWidth={2.4} />
        </button>
        <div className="title">
          <h1 className="sm">Improvements</h1>
        </div>
      </header>
      <p className="hint" style={{ marginTop: 0 }}>
        Write anything you want changed or added. Claude picks these up next time you ask it to work on Stackwise.
      </p>
      <textarea
        data-testid="improvement-text"
        placeholder="e.g. Make the scenario logs bigger"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={busy}
      />
      <button className="btn" disabled={busy || !text.trim()} onClick={() => run(async () => (await addImprovement(text.trim()), setText('')))}>
        {busy ? <span className="spinner" /> : 'Add improvement'}
      </button>
      {error && (
        <p className="small" style={{ color: 'var(--bad)', marginTop: 8 }}>
          {error}
        </p>
      )}
      {items && (
        <>
          <p className="label">Open · {open.length}</p>
          {open.length ? open.map(row) : <p className="muted small">Nothing open.</p>}
          {done.length > 0 && (
            <>
              <p className="label">Done · {done.length}</p>
              {done.map(row)}
            </>
          )}
        </>
      )}
    </>
  )
}
