/* Runs the master bot's search off the main thread; falls back to a shorter search here if workers are blocked. */
import BotWorker from './bot.worker?worker&inline'
import type { Table } from './table'
import { type Act, job, jobCards, runJob } from './search'

let w: Worker | null = null, broken = false, seq = 0
const wait = new Map<number, (a: Act | null) => void>()
const fail = () => { broken = true; w?.terminate(); w = null; for (const f of wait.values()) f(null); wait.clear() }
function worker() {
  if (w || broken) return w
  try {
    w = new BotWorker()
    w.onmessage = e => { const f = wait.get(e.data.id); wait.delete(e.data.id); f?.(e.data.act ?? null) }
    w.onerror = fail
  } catch { broken = true; w = null }
  return w
}
export async function think(t: Table, me: number, ms: number): Promise<Act> {
  const j = job(t, me, ms), k = worker()
  if (k) {
    const id = ++seq
    const act = await new Promise<Act | null>(res => {
      const timer = setTimeout(fail, ms + 6000)
      wait.set(id, a => { clearTimeout(timer); res(a) })
      k.postMessage({ id, job: j, cards: jobCards(j) })
    })
    if (act) return act
  }
  return runJob({ ...j, ms: Math.min(ms, 250) }).act
}
