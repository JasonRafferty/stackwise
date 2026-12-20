import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'

/**
 * One long-running `codex app-server` (signed in with your ChatGPT account), reused for every AI call.
 * Starting a fresh `codex exec` costs ~5s each time; a warm server answers in ~3s.
 * Each call gets its own ephemeral thread with short instructions instead of Codex's coding prompt.
 */
const BASE = `You are the AI behind Stackwise, a study app. You only ever reply with the JSON the user asks for.
You never run commands, read files or use tools.`

type Pending = { res: (v: unknown) => void; rej: (e: Error) => void }
type Listener = (m: { method: string; params?: any }) => void

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<void> | null = null
let nextId = 0
const pending = new Map<number, Pending>()
const listeners = new Set<Listener>()

function start(): Promise<void> {
  if (ready) return ready
  const p = spawn(process.env.CODEX_BIN || 'codex', ['app-server'], { stdio: ['pipe', 'pipe', 'pipe'] })
  proc = p
  p.stderr.on('data', () => {})
  createInterface({ input: p.stdout }).on('line', (line) => {
    let m: any
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    if (m.id != null && pending.has(m.id)) {
      const w = pending.get(m.id)!
      pending.delete(m.id)
      m.error ? w.rej(new Error(m.error.message ?? JSON.stringify(m.error))) : w.res(m.result)
    } else if (m.method) listeners.forEach((f) => f(m))
  })
  const reset = () => {
    if (proc !== p) return
    proc = null
    ready = null
    pending.forEach((w) => w.rej(new Error('Codex stopped')))
    pending.clear()
  }
  p.on('exit', reset)
  p.on('error', reset)
  ready = rpc('initialize', { clientInfo: { name: 'stackwise', title: 'Stackwise', version: '1' }, capabilities: null }).then(() => {
    p.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n')
  })
  ready.catch(() => {
    p.kill()
    reset()
  })
  return ready
}

function rpc<T = any>(method: string, params: unknown): Promise<T> {
  return new Promise((res, rej) => {
    if (!proc) return rej(new Error('Codex not running'))
    const id = ++nextId
    pending.set(id, { res: res as (v: unknown) => void, rej })
    proc.stdin.write(JSON.stringify({ id, method, params }) + '\n')
  })
}

/** Ask once and return the final agent message text. */
export async function ask(prompt: string, timeoutMs = 90_000): Promise<string> {
  await start()
  const { thread } = await rpc<{ thread: { id: string } }>('thread/start', {
    ephemeral: true,
    sandbox: 'read-only',
    approvalPolicy: 'never',
    cwd: tmpdir(),
    baseInstructions: BASE,
    ...(process.env.CODEX_MODEL ? { model: process.env.CODEX_MODEL } : {}),
  })
  let listener: Listener | undefined
  let timer: NodeJS.Timeout | undefined
  try {
    const done = new Promise<string>((res, rej) => {
      let last = ''
      listener = (m) => {
        if (m.params?.threadId !== thread.id) return
        if (m.method === 'item/completed' && m.params.item?.type === 'agentMessage') last = m.params.item.text ?? ''
        if (m.method === 'turn/completed') {
          const err = m.params.turn?.error
          err ? rej(new Error(err.message ?? 'Codex turn failed')) : res(last)
        }
      }
      listeners.add(listener)
      timer = setTimeout(() => rej(new Error('ChatGPT took too long')), timeoutMs)
    })
    await rpc('turn/start', { threadId: thread.id, input: [{ type: 'text', text: prompt }], effort: process.env.CODEX_EFFORT || 'low' })
    return await done
  } finally {
    if (listener) listeners.delete(listener)
    clearTimeout(timer)
  }
}

/** Warm the server up at boot so the first answer is fast too. */
export const warm = () => start().catch(() => {})
