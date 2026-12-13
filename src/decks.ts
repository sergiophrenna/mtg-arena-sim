/* Saved decks: one document per deck in the viewer's private db space; localStorage outside claude.ai. */
import { findCard, type CardDef, type Color, COLORS } from './cards'
import type { Fmt } from './table'

export interface Deck { id: string; name: string; fmt: Fmt; cmds: string[]; cards: { name: string; n: number }[]; updated: number; starter?: boolean; v?: number; w?: number; l?: number; art?: Record<string, string> }
type Snap = { exists?: boolean; data: () => unknown }
type DB = { collection: (p: string) => { get: () => Promise<{ docs: Snap[] }> }; doc: (p: string) => { set: (d: unknown) => Promise<void>; delete: () => Promise<void> } }
const LS = 'wizbattler-decks-v1'
let db: DB | null = null, uid: string | null = null, ready: Promise<void> | null = null

function init() {
  if (ready) return ready
  ready = (async () => {
    try {
      const timeout = new Promise<null>(r => setTimeout(() => r(null), 10000))
      const d = await Promise.race([window.claude?.use('db') as Promise<DB | null>, timeout])
      const u = await Promise.race([window.claude?.use('user') as Promise<{ id: () => Promise<string> } | null>, timeout])
      if (d && u) { db = d; uid = await u.id() }
    } catch { db = null }
  })()
  return ready
}
const lsGet = (): Deck[] => { try { return JSON.parse(localStorage.getItem(LS) || '[]') } catch { return [] } }
const lsSet = (d: Deck[]) => { try { localStorage.setItem(LS, JSON.stringify(d)) } catch { /* storage off */ } }

export async function listDecks(): Promise<{ decks: Deck[]; where: 'cloud' | 'browser' }> {
  await init()
  if (db && uid) {
    try {
      const snap = await db.collection(`data/users/${uid}`).get()
      return { decks: snap.docs.map(s => s.data() as Deck).filter(d => d && d.id).sort((a, b) => b.updated - a.updated), where: 'cloud' }
    } catch { /* fall back */ }
  }
  return { decks: lsGet().sort((a, b) => b.updated - a.updated), where: 'browser' }
}
export async function saveDeck(d: Deck) {
  await init()
  const deck = { ...d, updated: Date.now() }
  if (db && uid) { try { await db.doc(`data/users/${uid}/${deck.id}`).set(deck); return deck } catch { /* fall back */ } }
  lsSet([deck, ...lsGet().filter(x => x.id !== deck.id)])
  return deck
}
export async function deleteDeck(id: string) {
  await init()
  if (db && uid) { try { await db.doc(`data/users/${uid}/${id}`).delete(); return } catch { /* fall back */ } }
  lsSet(lsGet().filter(x => x.id !== id))
}
export const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

/* ---------- helpers ---------- */
export const deckCount = (d: Deck) => d.cards.reduce((a, e) => a + e.n, 0) + d.cmds.length
export const deckIdentity = (d: Deck): Color[] => {
  const s = new Set<Color>(); for (const n of d.cmds) for (const k of findCard(n)?.ci || []) s.add(k)
  if (!d.cmds.length) for (const e of d.cards) for (const k of findCard(e.name)?.ci || []) s.add(k)
  return COLORS.filter(k => s.has(k))
}
/** Three cards for the deck banner: commanders first, then the priciest non-land cards. */
export const deckBanner = (d: Deck): CardDef[] => {
  const cs = d.cmds.map(n => findCard(n)).filter(Boolean) as CardDef[]
  const rest = d.cards.map(e => findCard(e.name)).filter((c): c is CardDef => !!c && c.type !== 'land')
    .sort((a, b) => (b.ci.length ? 1 : 0) - (a.ci.length ? 1 : 0) || (b.type === 'creature' ? 1 : 0) - (a.type === 'creature' ? 1 : 0) || (b.cost.g + COLORS.reduce((s, k) => s + (b.cost[k] || 0), 0)) - (a.cost.g + COLORS.reduce((s, k) => s + (a.cost[k] || 0), 0)))
  return [...cs, ...rest].slice(0, 3)
}
export function deckToText(d: Deck) {
  return (d.cmds.length ? `Commander\n${d.cmds.map(n => `1 ${n}`).join('\n')}\n\nDeck\n` : '') + d.cards.map(e => `${e.n} ${e.name}`).join('\n')
}
