import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Question, Score } from '../shared/types.ts'
import type { Guide } from '../shared/guides.ts'
import { ScreenActive, sync } from './store.ts'
import { Quiz } from './Quiz.tsx'
import { Learn } from './Learn.tsx'
import { Home } from './Home.tsx'
import { TopicsScreen } from './Topics.tsx'
import { GuideScreen } from './Guide.tsx'
import { Improvements, SettingsScreen } from './Settings.tsx'

export type View =
  | { name: 'home' }
  /** pool = every question this quiz may draw from (any level), so "too easy/hard" can swap in others */
  | { name: 'quiz'; title: string; questions: Question[]; pool?: Question[]; start?: { i: number; scores: Score[] } }
  | { name: 'improvements' }
  | { name: 'topics' }
  | { name: 'learn'; question: Question }
  | { name: 'settings' }
  | { name: 'guide'; guide: Guide }


export function App() {
  const [stack, setStack] = useState<View[]>([{ name: 'home' }])

  // How many screens are open above home. Each history entry stores its own, so going back several at once
  // (Back to home) closes the right number of screens.
  const open = useRef(0)
  // Ignore taps while a Back is still in flight, so the screen stack never gets out of step with history
  const backPending = useRef(false)
  // Remember scroll per screen: new screens start at the top, going back restores where you were
  const scrolls = useRef<number[]>([])
  const go = (v: View) => {
    if (backPending.current) return
    scrolls.current[open.current] = scrollY
    open.current++
    scrolls.current[open.current] = 0
    history.pushState({ open: open.current }, '')
    setStack((s) => [...s, v])
  }
  const goBack = (screens: number) => {
    if (backPending.current || screens < 1) return
    backPending.current = true
    history.go(-screens)
  }
  const back = () => goBack(1)
  const home = () => goBack(open.current)

  // Android back gesture / browser back
  useEffect(() => {
    history.scrollRestoration = 'manual'
    history.replaceState({ open: 0 }, '')
    const onPop = (e: PopStateEvent) => {
      backPending.current = false
      open.current = Math.min(open.current, e.state?.open ?? 0)
      const left = open.current + 1
      setStack((s) => (s.length > left ? s.slice(0, left) : s))
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  const depth = stack.length
  const shownDepth = useRef(depth)
  useLayoutEffect(() => {
    scrollTo({ top: scrolls.current[depth - 1] ?? 0, behavior: 'instant' })
    // New screens slide in from the right, going back slides in from the left
    const from = shownDepth.current
    shownDepth.current = depth
    if (from === depth || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    document.querySelector('.shell:not([hidden])')?.animate(
      [{ opacity: 0, transform: `translateX(${depth > from ? 32 : -32}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    )
  }, [depth])
  useEffect(() => void sync(), [depth])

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
          <ScreenActive.Provider value={i === stack.length - 1}>
          {v.name === 'home' && <Home go={go} />}
          {v.name === 'quiz' && (
            <Quiz title={v.title} questions={v.questions} pool={v.pool} start={v.start} back={back} done={home} learn={(q) => go({ name: 'learn', question: q })} guide={(g) => go({ name: 'guide', guide: g })} />
          )}
          {v.name === 'topics' && <TopicsScreen back={back} go={go} />}
          {v.name === 'learn' && <Learn question={v.question} back={back} />}
          {v.name === 'settings' && <SettingsScreen back={back} go={go} />}
          {v.name === 'improvements' && <Improvements back={back} />}
          {v.name === 'guide' && <GuideScreen guide={v.guide} back={back} go={go} />}
          </ScreenActive.Provider>
        </div>
      ))}
    </>
  )
}
