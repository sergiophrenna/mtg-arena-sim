import { type CardDef, registerCards } from './cards'
import { type Job, runJob } from './search'

self.onmessage = (e: MessageEvent<{ id: number; job: Job; cards: CardDef[] }>) => {
  const { id, job, cards } = e.data
  try { registerCards(cards); self.postMessage({ id, act: runJob(job).act }) }
  catch (x) { self.postMessage({ id, error: String(x) }) }
}
