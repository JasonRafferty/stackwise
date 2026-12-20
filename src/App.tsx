import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Question, Score } from '../shared/types.ts'
import type { Guide } from '../shared/guides.ts'
import { sync } from './store.ts'
import { Quiz } from './Quiz.tsx'
import { Learn } from './Learn.tsx'
import { Home } from './Home.tsx'
import { GuideScreen } from './Guide.tsx'
import { Improvements, SettingsScreen } from './Settings.tsx'

export type View =
  | { name: 'home' }
  /** pool = every question this quiz may draw from (any level), so "too easy/hard" can swap in others */
  | { name: 'quiz'; title: string; questions: Question[]; pool?: Question[]; start?: { i: number; scores: Score[] } }
  | { name: 'improvements' }
  | { name: 'learn'; question: Question }
  | { name: 'settings' }
  | { name: 'guide'; guide: Guide }


export function App() {
  const [stack, setStack] = useState<View[]>([{ name: 'home' }])

  // Ignore taps while a Back is still in flight, so the screen stack never gets out of step with history
  const nav = useRef({ backPending: false })
  const go = (v: View) => {
    if (nav.current.backPending) return
    history.pushState(null, '')
    setStack((s) => [...s, v])
  }
  const back = () => {
    if (nav.current.backPending) return
    nav.current.backPending = true
    history.back()
  }
  const home = () => {
    const depth = stack.length - 1
    if (depth > 0) history.go(-depth)
  }

  // Android back gesture / browser back pops a screen
  useEffect(() => {
    const onPop = () => {
      nav.current.backPending = false
      setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  // Remember scroll per screen: new screens start at the top, going back restores where you were
  const scrolls = useRef<number[]>([])
  const depth = stack.length
  useLayoutEffect(() => {
    void sync()
    scrollTo(0, scrolls.current[depth - 1] ?? 0)
    return () => {
      scrolls.current[depth - 1] = scrollY
    }
  }, [depth])

  // Every screen in the stack stays mounted (hidden) so going back keeps quiz progress and scroll position
  return (
    <>
      {stack.map((v, i) => (
        <div
          key={i}
          className="shell"
          hidden={i !== stack.length - 1}
          data-topic={v.name === 'learn' ? v.question.topic : v.name === 'guide' ? v.guide.topic : undefined}
        >
          {v.name === 'home' && <Home go={go} />}
          {v.name === 'quiz' && (
            <Quiz title={v.title} questions={v.questions} pool={v.pool} start={v.start} back={back} done={home} learn={(q) => go({ name: 'learn', question: q })} guide={(g) => go({ name: 'guide', guide: g })} />
          )}
          {v.name === 'learn' && <Learn question={v.question} back={back} />}
          {v.name === 'settings' && <SettingsScreen back={back} go={go} />}
          {v.name === 'improvements' && <Improvements back={back} />}
          {v.name === 'guide' && <GuideScreen guide={v.guide} back={back} go={go} />}
        </div>
      ))}
    </>
  )
}
