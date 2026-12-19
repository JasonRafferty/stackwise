import { useEffect, useRef, useState } from 'react'

let ready: Promise<typeof import('mermaid').default> | null = null
const getMermaid = () =>
  (ready ??= import('mermaid').then((m) => {
    m.default.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'strict',
      fontFamily: 'Manrope, system-ui, sans-serif',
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
  }))

let n = 0
export function Mermaid({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    setError(false)
    getMermaid()
      .then((m) => m.render(`mmd-${++n}`, code))
      .then(({ svg }) => {
        if (!cancelled && ref.current) ref.current.innerHTML = svg
      })
      .catch(() => !cancelled && setError(true))
    return () => {
      cancelled = true
    }
  }, [code])
  if (error) return <p className="muted small">This diagram couldn't be drawn. Ask for a new diagram below.</p>
  return <div className="diagram" ref={ref} data-testid="diagram" />
}
