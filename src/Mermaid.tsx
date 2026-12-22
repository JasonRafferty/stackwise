import { useEffect, useRef, useState } from 'react'

let ready: Promise<typeof import('mermaid').default> | null = null
/** Loaded the first time a diagram is shown, then kept for offline use */
const getMermaid = () => {
  ready ??= import('mermaid').then((m) => {
    m.default.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'strict',
      fontFamily: 'Manrope, system-ui, sans-serif',
      sequence: { useMaxWidth: false, mirrorActors: false, actorFontSize: 14, messageFontSize: 14, noteFontSize: 13 },
      themeVariables: {
        primaryColor: '#f3f5f8',
        primaryBorderColor: '#121826',
        primaryTextColor: '#121826',
        lineColor: '#6b7385',
        actorBkg: '#f3f5f8',
        actorBorder: '#121826',
        noteBkgColor: '#fef3c7',
        fontSize: '14px',
      },
    })
    return m.default
  })
  // Failed (e.g. offline)? Try again next time
  ready.catch(() => (ready = null))
  return ready
}

let n = 0
export function Mermaid({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    setError(false)
    getMermaid()
      .then((m) => {
        // Sequence diagrams print quotes literally, so strip them there
        const src = code.trimStart().startsWith('sequenceDiagram') ? code.replace(/"/g, '') : code
        return m.render(`mmd-${++n}`, src)
      })
      .then(({ svg }) => {
        if (!cancelled && ref.current) ref.current.innerHTML = svg
      })
      .catch(() => !cancelled && setError(true))
    return () => {
      cancelled = true
    }
  }, [code])
  if (error) return <p className="muted small">This diagram couldn't be drawn.{navigator.onLine ? '' : ' Diagrams need a connection the first time, then they work offline.'}</p>
  return <div className="diagram" ref={ref} data-testid="diagram" />
}
