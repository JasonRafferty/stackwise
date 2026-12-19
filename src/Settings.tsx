import { ArrowLeft } from 'lucide-react'
import { DIFFICULTIES } from '../shared/types.ts'
import { allQuestions, updateSettings, useStore } from './store.ts'

export function SettingsScreen({ back }: { back: () => void }) {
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
            {d ? DIFFICULTIES[d] : 'Mixed'}
          </button>
        ))}
      </div>
      <p className="hint">You can also tap Too easy or Too hard on any question.</p>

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
