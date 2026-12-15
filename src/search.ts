/* "Master" bot: information-set tree search.

   Each iteration deals the opponents a fresh plausible hand and library, walks one tree over this bot's own
   decisions of the turn, plays the game on with the "hard" rules for every seat and scores the table it reaches.
   Moves are picked with PUCT. The search scheme (one tree over moves, a new sample of the hidden cards at every
   iteration, Q + c * prior * sqrt(N) / (1 + n), evaluation at the leaf) is adapted from m5/netsearch.py of
   https://github.com/PMiguelDiaz/cyberpunk-ai-portfolio, MIT License, Copyright (c) 2026 Paulo Miguel T. Diaz
   (full text in THIRD_PARTY.md). There a neural network gives priors and values; here they are written rules.

   The bot never sees hidden cards: view() strips the opponents' hands and libraries, and the order of its own
   library, before anything else runs. */
import { type CardDef, type Color, cmc, commanderDeck, findCard } from './cards'
import {
  type Table, type Seat, type Perm, type Plan, FMT, card, def, has, isCreature, isLand, pw, tg, pname, canBlock, canPay, cmdCost, pay, draw, leave, log,
  castFromHand, castCommander, nextPhase, declareAttack, botStep, aiBlock, aiAttack, checkLoss, setQuiet, deckPlan, findPerm,
  isRemoval, isRamp, isDraw, value, fight, opponents, creatures, threat,
} from './table'

export type Act =
  | { k: 'land' | 'cast'; name: string }
  | { k: 'cmd'; slot: number }
  | { k: 'kill'; name: string; uid: number }
  | { k: 'burn'; name: string; seat: number }
  | { k: 'pass' }
  | { k: 'atk'; m: [number, number][] }       // attacker uid, seat
  | { k: 'blk'; m: [number, number][] }       // blocker uid, attacker uid
type Opt = { a: Act; key: string; p: number }
type SimSeat = Seat & { plan?: Plan }

/* ---------- what the bot knows ---------- */
const HIDDEN = '?'
/** The table as seat `me` sees it. Hidden zones keep only their size. */
export function view(t: Table, me: number): Table {
  return {
    ...t, log: [], last: null, undo: null, rs: 0,
    seats: t.seats.map((s, i) => {
      const { plan: _plan, ...pub } = s as SimSeat
      return i === me ? { ...pub, lib: [...s.lib].sort() } : { ...pub, hand: s.hand.map(() => HIDDEN), lib: s.lib.map(() => HIDDEN) }
    }),
  }
}
/** A likely decklist for a seat, from its commanders (or, without one, the colors it has shown). */
const guesses = new Map<string, string[]>()
export function guessDeck(t: Table, k: number): string[] {
  const s = t.seats[k]
  const from = s.cmds.length ? s.cmds.map(c => c.name) : [...s.bf.filter(p => !p.token).map(p => p.name), ...s.gy, ...s.ex]
  const ci = [...new Set(from.flatMap(n => card(n)?.ci || []))].sort() as Color[]
  const key = `${t.fmt}|${ci.join('')}|${s.cmds[0]?.name || ''}`
  let g = guesses.get(key)
  if (!g) guesses.set(key, g = commanderDeck({ name: s.cmds[0]?.name || '', ci } as CardDef, t.fmt).flatMap(e => Array<string>(e.n).fill(e.card.name)))
  return g
}

type Rng = () => number
const mulberry = (a: number): Rng => () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
/** n random cards of a list, without touching it. */
function sample(a: string[], n: number, r: Rng) {
  const b = [...a]; n = Math.min(n, b.length)
  for (let i = 0; i < n; i++) { const j = i + Math.floor(r() * (b.length - i));[b[i], b[j]] = [b[j], b[i]] }
  b.length = n; return b
}
const LIB = 14   // cards of each library a simulated game can reach
interface Know { plans: (Plan | undefined)[]; pools: string[][] }
function knowledge(v: Table, me: number, decks: string[][]): Know {
  const pools = v.seats.map((s, i) => {
    if (i === me || s.kind === 'off') return []
    const pool = [...decks[i]]
    for (const n of [...s.bf.filter(p => !p.token && !p.cmd).map(p => p.name), ...s.gy, ...s.ex]) { const j = pool.indexOf(n); if (j >= 0) pool.splice(j, 1) }
    return pool
  })
  return { pools, plans: v.seats.map((s, i) => s.kind === 'off' ? undefined : i === me ? deckPlan(s) : deckPlan({ ...s, lib: pools[i], hand: [] })) }
}
/** One possible world: every seat is played by rules, hidden cards are dealt at random. */
function deal(v: Table, me: number, kn: Know, r: Rng): Table {
  return {
    ...v, rs: Math.floor(r() * 2 ** 31), log: [],
    seats: v.seats.map((s, i): SimSeat => {
      const hidden = i === me ? null : sample(kn.pools[i], s.hand.length + Math.min(LIB, s.lib.length), r)
      return {
        ...s, kind: s.kind === 'off' ? 'off' : 'bot', plan: kn.plans[i],
        profile: s.kind === 'human' || s.profile === 'master' ? 'hard' : s.profile,
        hand: hidden ? hidden.slice(0, s.hand.length) : [...s.hand], lib: hidden ? hidden.slice(s.hand.length) : sample(s.lib, LIB, r),
        bf: s.bf.map(p => ({ ...p })), gy: [...s.gy], ex: [...s.ex], cmds: s.cmds.map(c => ({ ...c })), cmdDmg: { ...s.cmdDmg },
      }
    }),
  }
}

/* ---------- decisions ---------- */
/** Seat of a master bot that has to decide now, or -1. */
export function thinker(t: Table): number {
  if (!t.started) return -1
  const master = (i: number) => t.seats[i].kind === 'bot' && t.seats[i].profile === 'master' && !t.seats[i].lost
  if (t.phase === 'combat' && t.declared) return t.seats.findIndex((s, i) => !s.ready && master(i) && t.seats[t.active].bf.some(p => p.atk === i))
  return master(t.active) && (t.phase === 'main1' || t.phase === 'main2' || t.phase === 'combat') ? t.active : -1
}
const mustDecide = (t: Table, me: number) => !t.seats[me].lost && (t.active === me
  ? t.phase === 'main1' || t.phase === 'main2' || (t.phase === 'combat' && !t.declared)
  : t.phase === 'combat' && t.declared && !t.seats[me].ready && t.seats[t.active].bf.some(p => p.atk === me))

const uniq = <T,>(a: T[]) => [...new Set(a)]
const canHit = (c: CardDef, p: Perm) => c.effect!.kind === 'destroy' || c.effect!.amount >= tg(p) - p.dmg
const hitsFace = (c: CardDef) => c.effect?.kind === 'damage' && (c.effect.target === 'any' || c.effect.target === 'opp')
const dmg = (p: Perm) => pw(p) * (has(p, 'double') ? 2 : 1)

function mainActs(t: Table, me: number): [Act, number][] {
  const s = t.seats[me], plan = (s as SimSeat).plan ?? 'midrange'
  const names = uniq(s.hand), cards = names.map(n => card(n)).filter((c): c is CardDef => !!c)
  if (!s.landPlayed) {
    // playing a land is always right: only which one is a question
    const need = (m: string) => [...cards, ...s.cmds.map(c => card(c.name)!)].reduce((a, c) => a + ((c?.cost as unknown as Record<string, number> | undefined)?.[m] || 0), 0) / (1 + s.bf.filter(p => def(p)?.produces?.includes(m as Color)).length)
    const lands = new Map<string, [Act, number]>()
    for (const c of cards) if (c.type === 'land') { const k = (c.produces || []).join(''); if (!lands.has(k)) lands.set(k, [{ k: 'land', name: c.name }, Math.max(0, ...(c.produces || []).map(need)) + (c.produces?.length || 0)]) }
    if (lands.size) return [...lands.values()]
  }
  const out: [Act, number][] = [[{ k: 'pass' }, 3]]
  const opps = opponents(t, me)
  s.cmds.forEach((slot, i) => { const c = card(slot.name); if (slot.zone && c && canPay(s, cmdCost(slot))) out.push([{ k: 'cmd', slot: i }, 9 + cmc(c)]) })
  for (const c of cards) {
    if (c.type === 'land' || !canPay(s, c.cost)) continue
    if (isRemoval(c)) {
      const ts = opps.flatMap(o => creatures(t.seats[o]).map(p => ({ p, o }))).filter(x => canHit(c, x.p)).sort((a, b) => value(b.p) + threat(t, b.o) * 0.1 - value(a.p) - threat(t, a.o) * 0.1)
      for (const x of ts.slice(0, 3)) out.push([{ k: 'kill', name: c.name, uid: x.p.uid }, value(x.p)])
    }
    if (hitsFace(c)) for (const o of opps) out.push([{ k: 'burn', name: c.name, seat: o }, t.seats[o].life <= c.effect!.amount ? 40 : plan === 'aggro' ? 4 : 1])
    if (c.type === 'creature' || c.type === 'other' || c.effect?.kind === 'draw' || c.effect?.kind === 'gain') {
      let v = 2 + cmc(c) * 1.5
      if (isRamp(c) && t.turn <= 6) v += 8
      if (c.type === 'creature') v += plan === 'aggro' ? 4 : 2
      if (isDraw(c)) v += 3
      if (c.effect?.kind === 'gain') v = 2
      if (c.sim === 2) v -= 2          // its text is resolved by the players, not by the engine
      out.push([{ k: 'cast', name: c.name }, v])
    }
  }
  return out
}

/** Attacks worth looking at: the rules' own choice, plus for each opponent everything, the safe part, the evasive part. */
function attackActs(t: Table, me: number): [Act, number][] {
  const s = t.seats[me], opps = opponents(t, me)
  const c = creatures(s).filter(p => !p.tapped && (!p.sick || has(p, 'haste')) && pw(p) > 0)
  const atk = (ps: Perm[], o: number): Act => ({ k: 'atk', m: ps.map(p => [p.uid, o]) })
  const out: [Act, number][] = [[{ k: 'atk', m: [] }, 3]]
  if (!c.length || !opps.length) return out
  const x: Table = { ...t, seats: t.seats.map((q, i) => i === me ? { ...q, bf: q.bf.map(p => ({ ...p })) } : q) }
  aiAttack(x, me)
  out.push([{ k: 'atk', m: x.seats[me].bf.filter(p => p.atk !== undefined).map(p => [p.uid, p.atk!]) }, 12])
  const bl = (o: number) => creatures(t.seats[o]).filter(b => !b.tapped)
  const safe = (p: Perm, o: number) => bl(o).filter(b => canBlock(b, p)).every(b => { const f = fight(p, b); return !f.aDies || (f.bDies && value(b) >= value(p)) })
  const big = [...c].sort((a, b) => value(b) - value(a))[0]
  for (const o of opps) {
    const through = [...c].map(dmg).sort((a, b) => b - a).slice(bl(o).length).reduce((a, n) => a + n, 0)
    out.push([atk(c, o), through >= t.seats[o].life ? 30 : 5])
    out.push([atk(c.filter(p => safe(p, o)), o), 8])
    out.push([atk(c.filter(p => !bl(o).some(b => canBlock(b, p))), o), 5])
    if (c.length > 2) out.push([atk(c.filter(p => p !== big), o), 3])
    for (const p of c) if (p.cmd) out.push([atk([p], o), 4])
  }
  // every creature at the player it can hit for free
  out.push([{ k: 'atk', m: c.flatMap(p => { const o = opps.filter(o => safe(p, o)).sort((a, b) => t.seats[a].life - t.seats[b].life)[0]; return o === undefined ? [] : [[p.uid, o] as [number, number]] }) }, 5])
  return out
}

function blockActs(t: Table, me: number): [Act, number][] {
  const s = t.seats[me]
  const atk = t.seats[t.active].bf.filter(p => p.atk === me).sort((a, b) => value(b) - value(a))
  const out: [Act, number][] = [[{ k: 'blk', m: [] }, 3]]
  // the rules' own blocks, worked out with an empty hand so that they spend no card
  const x: Table = { ...t, seats: t.seats.map((q, i) => i === me ? { ...q, hand: [], bf: q.bf.map(p => ({ ...p })) } : q) }
  aiBlock(x, me)
  const base = x.seats[me].bf.filter(p => p.blk !== undefined).map(p => [p.uid, p.blk!] as [number, number])
  out.push([{ k: 'blk', m: base }, 12])
  const free = creatures(s).filter(p => !p.tapped)
  for (const a of atk.slice(0, 4)) for (const b of free.filter(b => canBlock(b, a)).sort((x, y) => value(x) - value(y)).slice(0, 4)) {
    const f = fight(a, b), p = 2 + (f.aDies ? value(a) : 0) - (f.bDies ? value(b) / 2 : 0)
    out.push([{ k: 'blk', m: [[b.uid, a.uid]] }, p], [{ k: 'blk', m: [...base.filter(([u]) => u !== b.uid), [b.uid, a.uid]] }, p + 1])
  }
  for (const n of uniq(s.hand)) {
    const c = card(n); if (c?.type !== 'instant' || !isRemoval(c) || !canPay(s, c.cost)) continue
    for (const a of atk.filter(a => canHit(c, a)).slice(0, 3)) out.push([{ k: 'kill', name: n, uid: a.uid }, value(a)])
  }
  return out
}

const keyOf = (a: Act) => a.k === 'atk' || a.k === 'blk' ? a.k + [...a.m].sort((x, y) => x[0] - y[0]).join(';') : Object.values(a).join('|')
const MAX = 14
export function options(t: Table, me: number): Opt[] {
  const raw = t.active !== me ? blockActs(t, me) : t.phase === 'combat' ? attackActs(t, me) : mainActs(t, me)
  const m = new Map<string, Opt>()
  for (const [a, w] of raw) { const key = keyOf(a), o = m.get(key), p = Math.max(0.5, w); if (o) o.p = Math.max(o.p, p); else m.set(key, { a, key, p }) }
  const out = [...m.values()].sort((a, b) => b.p - a.p)
  const top = out.slice(0, MAX), stay = out.find(o => o.a.k === 'pass' || ('m' in o.a && !o.a.m.length))
  if (stay && !top.includes(stay)) top[MAX - 1] = stay      // doing nothing is always considered
  const tot = top.reduce((a, o) => a + o.p, 0)
  for (const o of top) o.p /= tot
  return top
}

/** Carry out a decision, on the real table or on an imagined one. Returns false if it is not legal there. */
export function apply(t: Table, me: number, a: Act): boolean {
  const s = t.seats[me]
  const spend = (name: string) => { const i = s.hand.indexOf(name); if (i < 0 || !pay(s, card(name)!.cost)) return false; s.hand.splice(i, 1); s.gy.push(name); return true }
  switch (a.k) {
    case 'land': case 'cast': {
      const i = s.hand.indexOf(a.name), e = card(a.name)?.effect; if (i < 0 || (a.k === 'land' && s.landPlayed)) return false
      const r = castFromHand(t, me, i); if (!r.ok) return false
      if (!r.countered && a.k === 'cast') {
        if (e?.kind === 'draw') draw(t, me, e.amount)
        if (e?.kind === 'gain') { s.life += e.amount; log(t, me, 'life', `${s.name} guadagna ${e.amount} punti vita (${s.life}).`) }
      }
      return true
    }
    case 'cmd': return castCommander(t, me, a.slot).ok
    case 'kill': {
      const f = findPerm(t, a.uid); if (!f || !spend(a.name)) return false
      log(t, me, 'bot', `${s.name} ${t.active === me ? 'lancia' : 'risponde con'} ${a.name} su ${pname(f.p)} di ${t.seats[f.i].name}.`)
      leave(t, a.uid, 'gy'); return true
    }
    case 'burn': {
      const o = t.seats[a.seat], n = card(a.name)?.effect?.amount ?? 0; if (!o || o.lost || !spend(a.name)) return false
      o.life -= n; log(t, me, 'bot', `${s.name} lancia ${a.name}: ${n} danni a ${o.name}.`); checkLoss(t); return true
    }
    case 'pass': nextPhase(t); return true
    case 'atk': {
      for (const [u, o] of a.m) { const p = s.bf.find(x => x.uid === u); if (p && !p.tapped && !t.seats[o].lost) p.atk = o }
      declareAttack(t); return true
    }
    case 'blk': {
      for (const [u, v] of a.m) { const b = s.bf.find(x => x.uid === u), p = t.seats[t.active].bf.find(x => x.uid === v && x.atk === me); if (b && p && canBlock(b, p)) b.blk = v }
      s.ready = true; return true
    }
  }
}

/* ---------- evaluation ---------- */
/** How well placed a seat is, from board, cards, mana and life. */
function strength(t: Table, s: Seat) {
  let v = 0, lands = 0
  for (const p of s.bf) {
    if (isCreature(p)) v += value(p) * 0.9
    else if (isLand(p)) lands++
    else { const c = def(p); if (c) v += 1.5 + cmc(c) * 0.8 }
  }
  v += Math.min(lands, 8) * 1.8 + Math.max(0, lands - 8) * 0.5 + Math.min(s.hand.length, 9) * 2
  v += 6 * Math.sqrt(Math.max(0, s.life))
  const c = Math.max(0, ...Object.values(s.cmdDmg)) / FMT[t.fmt].cmd, po = s.poison / 10
  return v - 14 * c * c - 14 * po * po - s.cmds.reduce((a, x) => a + x.casts, 0) * 0.7
}
/** Estimated chance that `me` wins: a softmax of the strengths of the players still in. */
export function evaluate(t: Table, me: number) {
  if (t.seats[me].lost) return 0
  const mine = strength(t, t.seats[me])
  let sum = 1
  for (const o of opponents(t, me)) sum += Math.exp((strength(t, t.seats[o]) - mine) / 12)
  return 1 / sum
}

/* ---------- search ---------- */
interface Edge { n: number; w: number; p: number; node: Node | null }
interface Node { kids: Map<string, Edge>; v: number }
export interface Choice { act: Act; key: string; iters: number; win: number; ranked: { key: string; n: number; q: number }[] }
export interface Limits { ms: number; iters?: number; seed?: number }
const C = 1.2

/** Plays on by the rules: one full round and this bot's next turn (two rounds in a duel). */
function playOn(t: Table, me: number) {
  const alive = () => opponents(t, me).length
  let turns = alive() + 2 + (alive() === 1 ? 2 : 0), last = t.active
  for (let g = 0; g < 400 && alive() && !t.seats[me].lost; g++) {
    if (!botStep(t)) { for (const s of t.seats) s.ready = true; continue }
    if (t.active !== last) { last = t.active; if (--turns <= 0) break }
  }
}

export function search(v: Table, me: number, decks: string[][], lim: Limits): Choice {
  const r = mulberry(lim.seed ?? (Math.random() * 2 ** 31) | 0)
  const kn = knowledge(v, me, decks)
  const root: Node = { kids: new Map(), v: 0.5 }
  let lo = 1, hi = 0, iters = 0
  const t0 = performance.now(), max = lim.iters ?? 20000
  setQuiet(true)
  try {
    const first = options(deal(v, me, kn, r), me)
    const acts = new Map(first.map(o => [o.key, o.a]))
    if (first.length > 1) while (iters < max && (iters < 8 || performance.now() - t0 < lim.ms)) {
      const t = deal(v, me, kn, r)
      // other defenders of the same attack choose their blocks too
      if (t.phase === 'combat' && t.declared) t.seats.forEach((s, i) => { if (i !== me && !s.ready) { if (t.seats[t.active].bf.some(p => p.atk === i)) aiBlock(t, i); s.ready = true } })
      const turn = t.active, path: Edge[] = []
      let node = root, depth = 0
      while (depth++ < 24 && t.active === turn && mustDecide(t, me)) {
        const opts = depth === 1 ? first : options(t, me)
        let N = 0; for (const o of opts) N += node.kids.get(o.key)?.n || 0
        const span = hi > lo ? hi - lo : 1, sq = Math.sqrt(N + 1)
        let best = -1e9, pick = opts[0]
        for (const o of opts) {
          const e = node.kids.get(o.key)
          const q = e && e.n ? e.w / e.n : node.v
          const u = (q - Math.min(lo, hi)) / span + C * o.p * sq / (1 + (e?.n || 0))
          if (u > best) { best = u; pick = o }
        }
        let e = node.kids.get(pick.key)
        if (!e) node.kids.set(pick.key, e = { n: 0, w: 0, p: pick.p, node: null })
        path.push(e)
        if (!apply(t, me, pick.a)) nextPhase(t)
        // between two decisions the rules carry the game forward
        for (let g = 0; g < 30 && t.active === turn && !mustDecide(t, me) && !t.seats[me].lost && opponents(t, me).length && turn === me; g++) botStep(t)
        if (!e.node) { e.node = { kids: new Map(), v: root.v }; break }
        node = e.node
      }
      playOn(t, me)
      const x = evaluate(t, me)
      if (x < lo) lo = x; if (x > hi) hi = x
      for (const e of path) { e.n++; e.w += x; if (e.node) e.node.v = e.w / e.n }
      iters++
      root.v += (x - root.v) / iters
      // stop early once the leader cannot be caught
      if (lim.iters === undefined && iters % 32 === 0) {
        const n = [...root.kids.values()].map(e => e.n).sort((a, b) => b - a), dt = performance.now() - t0
        if (n.length > 1 && n[0] - n[1] > iters * Math.max(0, lim.ms / dt - 1)) break
      }
    }
    const ranked = first.map(o => { const e = root.kids.get(o.key); return { key: o.key, n: e?.n || 0, q: e?.n ? e.w / e.n : 0 } }).sort((a, b) => b.n - a.n || b.q - a.q)
    return { act: acts.get(ranked[0].key)!, key: ranked[0].key, iters, win: root.v, ranked }
  } finally { setQuiet(false) }
}

/* ---------- glue for the interface ---------- */
export interface Job { v: Table; me: number; decks: string[][]; ms: number }
export function job(t: Table, me: number, ms: number): Job {
  return { v: view(t, me), me, ms, decks: t.seats.map((s, i) => i === me || s.kind === 'off' ? [] : guessDeck(t, i)) }
}
/** The definitions of every card a job can meet, so that a worker does not need the database. */
export function jobCards(j: Job): CardDef[] {
  const names = new Set<string>()
  for (const s of j.v.seats) { for (const z of [s.hand, s.lib, s.gy, s.ex]) for (const n of z) names.add(n); for (const p of s.bf) names.add(p.name); for (const c of s.cmds) names.add(c.name) }
  for (const d of j.decks) for (const n of d) names.add(n)
  names.delete(HIDDEN)
  return [...names].map(n => findCard(n)).filter((c): c is CardDef => !!c)
}
export const runJob = (j: Job) => search(j.v, j.me, j.decks, { ms: j.ms })

