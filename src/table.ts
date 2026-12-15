/* Tabletop state for 4-player Commander / Pauper Commander. Hybrid automation: mechanical actions only,
   card effects are resolved by the players. Bots play their decks with simple heuristics. */
import { type Fx, type Item, putSpell, noTarget, attack as fxAttack, blocks as fxBlocks, castable, combatHit, dies, enter, flush, gain, later, leaves, lose, phase as fxPhase, recalc, hasScript, hasText, botActs, tapMana, isAttackForced } from './effects'
import { type CardDef, type Color, COLORS, type Cost, type KW, cmc, findCard, commanderDeck } from './cards'

export type Fmt = 'edh' | 'pdh'
export const FMT: Record<Fmt, { name: string; life: number; cmd: number }> = {
  edh: { name: 'Commander', life: 40, cmd: 21 },
  pdh: { name: 'Pauper Commander', life: 30, cmd: 16 },
}
export type PhaseT = 'untap' | 'upkeep' | 'draw' | 'main1' | 'combat' | 'main2' | 'end'
export const PH: PhaseT[] = ['untap', 'upkeep', 'draw', 'main1', 'combat', 'main2', 'end']
export const PH_IT: Record<PhaseT, string> = { untap: 'Stappo', upkeep: 'Mantenimento', draw: 'Acquisizione', main1: 'Principale 1', combat: 'Combattimento', main2: 'Principale 2', end: 'Finale' }
export type BotProfile = 'goldfish' | 'easy' | 'medium' | 'hard' | 'master'
export const BOT_IT: Record<BotProfile, string> = { goldfish: 'Goldfish', easy: 'Bot facile', medium: 'Bot intermedio', hard: 'Bot a regole', master: 'Bot esperto' }

export interface Perm {
  uid: number; name: string; tapped: boolean; sick: boolean; p1: number; dmg: number
  token?: { name: string; p: number; t: number; kw: KW[]; art?: boolean }; cmd?: boolean   // art: artifact, not a creature
  own?: number          // owner, when someone else controls it
  a?: [number, number]; ak?: KW[]   // bonus from permanents in play, rebuilt by recalc()
  e?: [number, number]; ek?: KW[]   // until end of turn
  tf?: { name: string; p: number; t: number; kw: KW[]; cr: boolean }   // other face
  sub?: string; att?: number; held?: { name: string; own: number }[]; loy?: number; used?: number; n?: number; by?: number[]; exi?: boolean
  atk?: number      // target seat while attacking
  blk?: number      // uid of the attacker it blocks
}
export interface CmdSlot { name: string; zone: boolean; casts: number }
export interface Seat {
  name: string; kind: 'human' | 'bot' | 'off'; owner: string | null
  life: number; poison: number; cmds: CmdSlot[]; cmdDmg: Record<string, number>
  lib: string[]; hand: string[]; bf: Perm[]; gy: string[]; ex: string[]
  gl?: number; ll?: number; pool?: string[]; emb?: number   // life gained / lost this turn, floating mana, Sorin emblems
  skip?: number; done?: number   // passes for the whole turn; easy bot's spell of the turn
  landPlayed: boolean; profile: BotProfile; lost: boolean; deck: string; mull: number; ready: boolean
}
export interface LogE { t: number; s: number | null; k: 'phase' | 'cast' | 'combat' | 'life' | 'zone' | 'bot' | 'info' | 'undo'; m: string }
export interface Table {
  stack?: Item[]; tr?: Item[]; prio?: number | null   // the stack, triggers about to go on it, human who may answer the top item
  live?: boolean; fin?: number; n?: number            // shown step by step; seat that ended its turn; actions taken so far
  q?: Fx[]; ask?: { i: number; text: string; may: boolean; opts: { k: string; l: string }[]; fx: Fx } | null   // effects waiting to resolve, and the choice a player owes
  v: number; by: string; fmt: Fmt; seats: Seat[]; active: number; phase: PhaseT; turn: number; uid: number; rs: number
  log: LogE[]; started: boolean; first: number; declared: boolean
  last: { by: string; label: string; hidden: boolean; prevV: number } | null
  undo: { by: string; label: string; prevV: number; votes: string[] } | null
}
export interface SeatCfg { name: string; kind: 'human' | 'bot' | 'off'; profile: BotProfile; cmds: string[]; deck: { name: string; n: number }[]; deckName: string }

export const card = (n: string): CardDef | undefined => findCard(n)
const rand = (t: Table) => { const a = (t.rs = (t.rs + 0x6d2b79f5) | 0); let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
export function shuffle<T>(t: Table, a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(t) * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a }
let quiet = false
/** Silence the log while the bot plays out imagined games. */
export const setQuiet = (q: boolean) => { quiet = q }
export function log(t: Table, s: number | null, k: LogE['k'], m: string) { if (quiet) return; t.log.push({ t: t.turn, s, k, m }); if (t.log.length > 600) t.log.splice(0, t.log.length - 600) }

/* ---------- perm helpers ---------- */
export const def = (p: Perm) => p.token ? undefined : card(p.name)
export const isCreature = (p: Perm) => p.tf ? p.tf.cr : p.token ? !p.token.art : def(p)?.type === 'creature'
export const isLand = (p: Perm) => def(p)?.type === 'land'
export const pw = (p: Perm) => (p.tf ? p.tf.p : p.token ? p.token.p : def(p)?.power ?? 0) + p.p1 + (p.a?.[0] || 0) + (p.e?.[0] || 0)
export const tg = (p: Perm) => (p.tf ? p.tf.t : p.token ? p.token.t : def(p)?.toughness ?? 0) + p.p1 + (p.a?.[1] || 0) + (p.e?.[1] || 0)
export const kws = (p: Perm): KW[] => { const b = p.tf ? p.tf.kw : p.token ? p.token.kw : def(p)?.kw ?? []; return p.ak?.length || p.ek?.length ? [...b, ...(p.ak || []), ...(p.ek || [])] : b }
export const has = (p: Perm, k: KW) => kws(p).includes(k)
export const pname = (p: Perm) => p.tf ? p.tf.name : p.token ? p.token.name : p.name
const fs = (p: Perm) => has(p, 'first') || has(p, 'double')

/* ---------- setup ---------- */
export function newTable(cfg: SeatCfg[], fmt: Fmt, seed: number, by: string): Table {
  const t: Table = { v: 1, by, fmt, seats: [], active: 0, phase: 'untap', turn: 1, uid: 1, rs: seed | 0, log: [], started: false, first: 0, declared: false, last: null, undo: null }
  t.seats = cfg.map(c => {
    const lib = shuffle(t, c.deck.flatMap(e => Array<string>(e.n).fill(e.name)))
    const s: Seat = {
      name: c.name, kind: c.kind, owner: null, life: FMT[fmt].life, poison: 0, cmds: c.cmds.map(name => ({ name, zone: true, casts: 0 })), cmdDmg: {},
      lib, hand: [], bf: [], gy: [], ex: [], landPlayed: false, profile: c.profile, lost: c.kind === 'off', deck: c.deckName, mull: 0, ready: c.kind !== 'human',
    }
    if (c.kind !== 'off') s.hand = s.lib.splice(0, 7)
    return s
  })
  const live = t.seats.map((s, i) => [s, i] as const).filter(([s]) => s.kind !== 'off')
  t.first = live.length ? live[Math.floor(rand(t) * live.length)][1] : 0
  t.active = t.first
  for (const [s, i] of live) if (s.kind === 'bot') botMulligan(t, i)
  log(t, null, 'info', `Nuova partita ${FMT[fmt].name}: ${live.map(([s]) => `${s.name} (${s.cmds.map(c => c.name).join(' + ') || 'senza comandante'})`).join(', ')}. Inizia ${t.seats[t.first].name}.`)
  return t
}
function botMulligan(t: Table, i: number) {
  const s = t.seats[i]
  const lands = s.hand.filter(n => card(n)?.type === 'land').length
  if (lands >= 2 && lands <= 5) return
  mulligan(t, i)
  const drop = s.hand.filter(n => card(n)?.type === 'land').length > 3 ? s.hand.find(n => card(n)?.type === 'land')! : [...s.hand].sort((a, b) => cmc(card(b)!) - cmc(card(a)!))[0]
  s.hand.splice(s.hand.indexOf(drop), 1); s.lib.push(drop)
}
export function mulligan(t: Table, i: number) {
  const s = t.seats[i]
  s.lib.push(...s.hand); s.hand = []; shuffle(t, s.lib); s.hand = s.lib.splice(0, 7); s.mull++
  log(t, i, 'zone', `${s.name} prende mulligan (${s.mull}). ${s.mull > 1 ? `Mette ${s.mull - 1} carte in fondo.` : 'Il primo è gratuito.'}`)
}
/** Commander multiplayer: first mulligan free; later ones bottom mull-1 cards. */
export function keepHand(t: Table, i: number, bottom: number[]) {
  const s = t.seats[i]
  const cards = [...bottom].sort((a, b) => b - a).map(k => s.hand.splice(k, 1)[0]); s.lib.push(...cards)
  s.ready = true
  log(t, i, 'zone', `${s.name} tiene ${s.hand.length} carte.`)
  if (t.seats.every(x => x.ready || x.kind === 'off')) { t.started = true; enterPhase(t, 'untap') }
}

/* ---------- mana ---------- */
const isTreasure = (x: Perm) => x.token?.name === 'Treasure'
const madeBy = (x: Perm) => isTreasure(x) ? COLORS : def(x)!.produces!
const sources = (s: Seat) => s.bf.filter(x => { if (isTreasure(x)) return !x.tapped; const c = def(x); return !x.tf && c?.produces?.length && tapMana(x) > 0 && !x.tapped && (c.type !== 'creature' || !x.sick || has(x, 'haste')) })
/** One entry per point of mana: the permanent that makes it (or a point already floating) and its colors. */
const units = (s: Seat) => [...(s.pool || []).map((c, k) => ({ x: null as Perm | null, k, o: new Set<string>(c) })), ...sources(s).flatMap(x => { const o = new Set<string>(madeBy(x)); return Array.from({ length: tapMana(x) }, (_, k) => ({ x: x as Perm | null, k, o })) })]
type Unit = ReturnType<typeof units>[number]
export function avail(s: Seat) {
  const a = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 } as Record<Color | 'C', number>
  for (const u of units(s)) for (const m of u.o) a[m as Color]++
  return a
}
export const manaTotal = (s: Seat) => units(s).length
function assign(s: Seat, c: Cost): Unit[] | null {
  const src = units(s), used = new Set<Unit>()
  const pips: string[] = [...COLORS.flatMap(k => Array<string>(c[k] || 0).fill(k)), ...(c.h || [])]
  const cnt = (p: string) => src.filter(q => [...p].some(k => q.o.has(k))).length
  pips.sort((a, b) => cnt(a) - cnt(b))
  const tr = (u: Unit) => +(!!u.x && isTreasure(u.x))
  const order = (a: Unit, b: Unit) => +!!a.x - +!!b.x || tr(a) - tr(b) || +(!!a.x && def(a.x)?.type === 'creature') - +(!!b.x && def(b.x)?.type === 'creature') || a.o.size - b.o.size
  for (const pip of pips) {
    const o = src.filter(q => !used.has(q) && [...pip].some(k => q.o.has(k))).sort((a, b) => +!!a.x - +!!b.x || tr(a) - tr(b) || a.o.size - b.o.size)
    if (!o.length) return null
    used.add(o[0])
  }
  const rest = src.filter(q => !used.has(q)).sort(order)
  if (rest.length < c.g) return null
  return [...used, ...rest.slice(0, c.g)]
}
export const canPay = (s: Seat, c: Cost) => assign(s, c) !== null
export function pay(s: Seat, c: Cost) { const a = assign(s, c); if (!a) return false; const floating = s.pool || [], gone = new Set(a.filter(u => !u.x).map(u => u.k))
  s.pool = floating.filter((_, k) => !gone.has(k))
  for (const x of new Set(a.map(u => u.x))) if (x && isTreasure(x)) s.bf = s.bf.filter(q => q !== x); else if (x) { x.tapped = true; for (let k = a.filter(u => u.x === x).length; k < tapMana(x); k++) s.pool.push('C') }
  return true }
export const cmdCost = (slot: CmdSlot): Cost => { const c = card(slot.name)!; return { ...c.cost, g: c.cost.g + 2 * slot.casts } }

/* ---------- zones & actions (all mechanical) ---------- */
export const newPerm = (t: Table, name: string, extra: Partial<Perm> = {}): Perm => ({ uid: t.uid++, name, tapped: false, sick: true, p1: 0, dmg: 0, ...extra })
export function draw(t: Table, i: number, n = 1) {
  const s = t.seats[i]
  for (let k = 0; k < n; k++) { const c = s.lib.shift(); if (!c) { log(t, i, 'info', `${s.name} non ha più carte da pescare.`); break } s.hand.push(c) }
}
export function findPerm(t: Table, uid: number) { for (let i = 0; i < t.seats.length; i++) { const p = t.seats[i].bf.find(x => x.uid === uid); if (p) return { p, i } } return null }
export function clearCombatRefs(t: Table, uid: number) { for (const s of t.seats) for (const x of s.bf) if (x.blk === uid) delete x.blk }
/** Move a permanent off the battlefield. Commanders go back to the command zone instead of graveyard/exile. */
export function leave(t: Table, uid: number, to: 'gy' | 'ex' | 'hand' | 'top' | 'bottom', why = '') {
  const f = findPerm(t, uid); if (!f) return
  const c = t.seats[f.i], o = f.p.own ?? f.i, s = t.seats[o]
  const wasCr = isCreature(f.p), watch = to === 'gy' && wasCr ? dies(t, f.p, f.i) : null
  c.bf = c.bf.filter(x => x.uid !== uid); clearCombatRefs(t, uid)
  const nm = pname(f.p)
  if (f.p.token) log(t, f.i, 'zone', `Pedina ${nm} rimossa${why}.`)
  else if (f.p.cmd && (to === 'gy' || to === 'ex')) {
    const slot = s.cmds.find(c => c.name === f.p.name); if (slot) slot.zone = true
    log(t, o, 'zone', `${nm} torna nella zona di comando${why}.`)
  } else {
    if (to === 'gy') s.gy.push(f.p.name); else if (to === 'ex') s.ex.push(f.p.name); else if (to === 'hand') s.hand.push(f.p.name)
    else if (to === 'top') s.lib.unshift(f.p.name); else s.lib.push(f.p.name)
    log(t, o, 'zone', `${nm} ${{ gy: 'va nel cimitero', ex: 'viene esiliato', hand: 'torna in mano', top: 'va in cima al grimorio', bottom: 'va in fondo al grimorio' }[to]}${why}.`)
  }
  watch?.(); leaves(t, f.p, f.i); recalc(t); flush(t)
}
export function checkLoss(t: Table) {
  t.seats.forEach((s, i) => {
    if (s.lost || s.kind === 'off') return
    const cmdHit = Object.entries(s.cmdDmg).find(([, n]) => n >= FMT[t.fmt].cmd)
    const why = s.life <= 0 ? 'punti vita a zero' : s.poison >= 10 ? '10 segnalini veleno' : cmdHit ? `${FMT[t.fmt].cmd} danni da ${cmdHit[0].split('|')[1]}` : ''
    if (why) {
      s.lost = true; s.bf = []; for (const x of t.seats) for (const p of x.bf) if (p.atk === i) delete p.atk
      log(t, i, 'info', `${s.name} è fuori dalla partita (${why}).`)
    }
  })
  const alive = t.seats.filter(s => !s.lost && s.kind !== 'off')
  if (alive.length === 1 && t.seats.filter(s => s.kind !== 'off').length > 1 && !t.log.some(l => l.m.startsWith('Vince')))
    log(t, t.seats.indexOf(alive[0]), 'info', `Vince ${alive[0].name} al turno ${t.turn}.`)
}
export const winner = (t: Table) => { const l = t.log.findLast?.(e => e.m.startsWith('Vince')); return l ? l.s : null }

export function castFromHand(t: Table, i: number, idx: number, free = false, pick?: string): { ok: boolean } {
  const s = t.seats[i], name = s.hand[idx], c = card(name); if (!c) return { ok: false }
  if (c.type === 'land') {
    s.hand.splice(idx, 1); const p = newPerm(t, name, { sick: false }); s.bf.push(p)
    if (s.landPlayed) log(t, i, 'info', `${s.name} gioca un'altra terra questo turno.`)
    s.landPlayed = true; t.n = (t.n || 0) + 1; log(t, i, 'cast', `${s.name} gioca ${name}.`); enter(t, p, i); flush(t); return { ok: true }
  }
  if (!castable(c, t, i) || noTarget(t, i, c) || (!free && !pay(s, c.cost))) return { ok: false }
  s.hand.splice(idx, 1); t.n = (t.n || 0) + 1; if (t.prio === i) t.prio = null
  const known = c.type !== 'instant' && c.type !== 'sorcery' || hasText(c)
  log(t, i, 'cast', `${s.name} lancia ${name}${free ? ' (senza pagare)' : ''}.${known ? '' : ' Effetto da risolvere al tavolo.'}`)
  putSpell(t, i, c, pick); flush(t)
  return { ok: true }
}
export function castCommander(t: Table, i: number, k: number, free = false) {
  const s = t.seats[i], slot = s.cmds[k]; if (!slot?.zone) return { ok: false }
  if (!free && !pay(s, cmdCost(slot))) return { ok: false }
  slot.zone = false; t.n = (t.n || 0) + 1
  const tax = slot.casts * 2; slot.casts++
  log(t, i, 'cast', `${s.name} lancia il comandante ${slot.name} dalla zona di comando${tax ? ` (tassa +${tax})` : ''}.`)
  putSpell(t, i, card(slot.name)!, undefined, k); flush(t)
  return { ok: true }
}
export function createToken(t: Table, i: number, tok: { name: string; p: number; t: number; kw: KW[]; art?: boolean }, n: number, x: Partial<Perm> = {}) {
  if (n <= 0) return
  const ps = Array.from({ length: Math.min(n, 200) }, () => newPerm(t, tok.name, { token: { ...tok }, ...x }))
  t.seats[i].bf.push(...ps)
  log(t, i, 'zone', `${t.seats[i].name} crea ${n} pedin${n > 1 ? 'e' : 'a'} ${tok.name}${tok.art ? '' : ` ${tok.p}/${tok.t}`}.`)
  for (const p of ps) enter(t, p, i)
  flush(t)
}

/* ---------- phases ---------- */
export function nextPhase(t: Table) {
  if (!t.started || t.stack?.length || t.ask) return
  let k = PH.indexOf(t.phase) + 1
  if (k >= PH.length) {
    endTurn(t)
    return
  }
  enterPhase(t, PH[k])
}
function endTurn(t: Table) {
  const s = t.seats[t.active]
  while (s.hand.length > 7) { const c = [...s.hand].sort((a, b) => cmc(card(b)!) - cmc(card(a)!))[0]; s.hand.splice(s.hand.indexOf(c), 1); s.gy.push(c); log(t, t.active, 'zone', `${s.name} scarta ${c}.`) }
  for (const x of t.seats) for (const p of x.bf) { p.dmg = 0; delete p.atk; delete p.blk; delete p.e; delete p.ek; delete p.by }
  for (const x of t.seats) { x.gl = 0; x.ll = 0 }
  t.declared = false; delete t.fin
  let n = t.active, guard = 0
  do { n = (n + 1) % t.seats.length; if (n === t.first) t.turn++ } while ((t.seats[n].lost || t.seats[n].kind === 'off') && guard++ < 8)
  t.active = n
  enterPhase(t, 'untap')
}
export function enterPhase(t: Table, ph: PhaseT) {
  t.phase = ph
  for (const x of t.seats) if (x.pool?.length) x.pool = []
  const s = t.seats[t.active]
  if (ph === 'untap') {
    log(t, t.active, 'phase', `Turno ${t.turn} · ${s.name}`)
    for (const p of s.bf) { p.tapped = false; p.sick = false }
    s.landPlayed = false
  }
  if (ph === 'draw') {
    if (t.turn === 1 && t.active === t.first) log(t, t.active, 'info', `${s.name} salta la pescata del primo turno.`)
    else draw(t, t.active)
  }
  if (ph === 'combat') { t.declared = false; for (const x of t.seats) x.ready = x.kind !== 'human' }
  recalc(t); fxPhase(t, ph); flush(t)
}

/* ---------- combat ---------- */
const colorless = (p: Perm) => !!p.token || !def(p)?.ci.length, isArt = (p: Perm) => /Artifact/.test(def(p)?.typeLine || '')
export const canBlock = (b: Perm, a: Perm) => isCreature(b) && !b.tapped && !has(b, 'noblock') && !has(a, 'unblockable') && (!has(a, 'flying') || has(b, 'flying') || has(b, 'reach'))
  && has(a, 'shadow') === has(b, 'shadow') && (!has(a, 'horsemanship') || has(b, 'horsemanship')) && (!has(a, 'skulk') || pw(b) <= pw(a))
  && (!has(a, 'fear') || isArt(b) || !!def(b)?.ci.includes('B')) && (!has(a, 'intimidate') || isArt(b) || (!colorless(a) && !!def(b)?.ci.some(k => def(a)!.ci.includes(k))))
export const canAttack = (p: Perm) => isCreature(p) && !p.tapped && (!p.sick || has(p, 'haste')) && !has(p, 'defender')
/** One blocker is enough unless the attacker has menace. */
const solo = (b: Perm, a: Perm) => !has(a, 'menace') && canBlock(b, a)
export function declareAttack(t: Table) {
  const s = t.seats[t.active]
  for (const p of s.bf) if (p.atk === undefined && canAttack(p) && isAttackForced(p)) { const o = opponents(t, t.active).sort((a, b) => t.seats[a].life - t.seats[b].life)[0]; if (o !== undefined) p.atk = o }
  const atk = s.bf.filter(p => p.atk !== undefined)
  for (const p of atk) if (!has(p, 'vigilance')) p.tapped = true
  t.declared = true
  if (!atk.length) { log(t, t.active, 'combat', `${s.name} non attacca.`); return }
  const by = new Map<number, Perm[]>()
  for (const p of atk) by.set(p.atk!, [...(by.get(p.atk!) || []), p])
  for (const [d, ps] of by) log(t, t.active, 'combat', `${s.name} attacca ${t.seats[d].name} con ${ps.map(p => `${pname(p)} ${pw(p)}/${tg(p)}`).join(', ')}.`)
  fxAttack(t, atk); recalc(t); flush(t)
  for (const d of by.keys()) if (t.seats[d].kind === 'bot') {
    if (t.seats[d].profile === 'master') t.seats[d].ready = false   // decides its blocks by search (search.ts)
    else { aiBlock(t, d); t.seats[d].ready = true }
  }
}
export function resolveCombat(t: Table) {
  const A = t.seats[t.active]
  for (const a of A.bf) if (a.atk !== undefined && has(a, 'menace')) { const bl = t.seats[a.atk].bf.filter(b => b.blk === a.uid); if (bl.length === 1) { delete bl[0].blk; log(t, a.atk, 'combat', `${pname(bl[0])} non può bloccare da sola ${pname(a)} (minacciare).`) } }
  const atk = A.bf.filter(p => p.atk !== undefined)
  for (const d of new Set(atk.map(p => p.atk!))) {
    const blocks = t.seats[d].bf.filter(b => b.blk !== undefined && atk.some(a => a.uid === b.blk))
    if (blocks.length) log(t, d, 'combat', `${t.seats[d].name} blocca: ${blocks.map(b => `${pname(b)} su ${pname(atk.find(a => a.uid === b.blk)!)}`).join(', ')}.`)
  }
  fxBlocks(t); recalc(t)
  const anyFS = atk.some(fs) || t.seats.some(s => s.bf.some(b => b.blk !== undefined && fs(b)))
  for (const first of anyFS ? [true, false] : [false]) damageStep(t, first)
  for (const s of t.seats) for (const p of s.bf) { delete p.atk; delete p.blk; delete (p as Perm & { wb?: boolean }).wb }
  t.declared = false
  recalc(t); flush(t)
  checkLoss(t)
}
/** Several permanents dying at once: each sees the others die. */
export function killAll(t: Table, uids: number[], why = '') {
  const fs = uids.map(u => findPerm(t, u)).filter(f => !!f && isCreature(f.p)) as { p: Perm; i: number }[]
  const all = fs.map(f => dies(t, f.p, f.i))
  later(t, () => { for (const u of uids) leave(t, u, 'gy', why) }, true)
  for (const f of all) f?.()
  recalc(t)
}
function damageStep(t: Table, first: boolean) {
  const ai = t.active, A = t.seats[ai]
  const deals = (x: Perm) => first ? fs(x) : (!has(x, 'first') || has(x, 'double'))
  const life = t.seats.map(s => s.life)
  type Ev = { src: Perm; owner: number; perm?: Perm; pl?: number; n: number }
  const evs: Ev[] = []
  for (const a of A.bf.filter(p => p.atk !== undefined)) {
    const d = a.atk!, bl = t.seats[d].bf.filter(b => b.blk === a.uid)
    const wasBlocked = bl.length > 0 || (a as Perm & { wb?: boolean }).wb
    if (deals(a) && pw(a) > 0) {
      if (!wasBlocked) evs.push({ src: a, owner: ai, pl: d, n: pw(a) })
      else if (!bl.length) { if (has(a, 'trample')) evs.push({ src: a, owner: ai, pl: d, n: pw(a) }) }
      else {
        let rem = pw(a)
        bl.forEach((b, j) => {
          const lethal = has(a, 'deathtouch') ? 1 : Math.max(1, tg(b) - b.dmg)
          const n = j === bl.length - 1 && !has(a, 'trample') ? rem : Math.min(rem, lethal)
          if (n > 0) evs.push({ src: a, owner: ai, perm: b, n }); rem -= n
        })
        if (rem > 0 && has(a, 'trample')) evs.push({ src: a, owner: ai, pl: d, n: rem })
      }
    }
    if (bl.length) (a as Perm & { wb?: boolean }).wb = true
    for (const b of bl) if (deals(b) && pw(b) > 0) evs.push({ src: b, owner: d, perm: a, n: pw(b) })
  }
  const dead = new Set<number>()
  for (const e of evs) {
    if (e.perm) {
      if (has(e.src, 'infect')) e.perm.p1 -= e.n; else e.perm.dmg += e.n
      e.perm.by = [...(e.perm.by || []), e.src.uid]
      if (tg(e.perm) <= 0 || ((has(e.src, 'deathtouch') || e.perm.dmg >= tg(e.perm)) && !has(e.perm, 'indestructible'))) dead.add(e.perm.uid)
    }
    else {
      const s = t.seats[e.pl!]; if (has(e.src, 'infect')) s.poison += e.n; else lose(t, e.pl!, e.n, true)
      if (e.src.cmd) { const k = `${e.owner}|${e.src.name}`; s.cmdDmg[k] = (s.cmdDmg[k] || 0) + e.n }
      log(t, e.owner, 'combat', `${pname(e.src)} infligge ${e.n} a ${s.name}${e.src.cmd ? ` (danni da comandante: ${s.cmdDmg[`${e.owner}|${e.src.name}`]}/${FMT[t.fmt].cmd})` : ''}.`)
    }
    if (has(e.src, 'lifelink')) gain(t, e.owner, e.n, true)
  }
  for (const e of evs) if (e.perm) log(t, e.owner, 'combat', `${pname(e.src)} infligge ${e.n} a ${pname(e.perm)}${has(e.src, 'deathtouch') ? ' (tocco letale)' : ''}.`)
  for (const e of evs) if (e.pl !== undefined) combatHit(t, e.src, e.owner, e.pl, e.n)
  killAll(t, [...dead], ' (danni letali)')
  t.seats.forEach((s, i) => { if (s.life !== life[i]) log(t, i, 'life', `${s.name}: ${life[i]} → ${s.life} PV`) })
}

/* ---------- bots ----------
   Levels: easy, medium, hard play by the rules below; master (search.ts) searches and uses hard as its model of everyone. No bot ever reads another player's hand or library: decisions use only public information
   (battlefields, life, graveyards, commander damage, spells as they are cast) and the bot's own cards. */
export type Plan = 'aggro' | 'midrange' | 'control' | 'ramp' | 'tokens'
export const PLAN_IT: Record<Plan, string> = { aggro: 'aggressivo', midrange: 'midrange', control: 'controllo', ramp: 'rampa', tokens: 'pedine' }
export const isRemoval = (c?: CardDef) => !!c && ((c.effect?.kind === 'destroy') || (c.effect?.kind === 'damage' && c.effect.target !== 'opp' && c.effect.target !== 'own'))
const memo = (f: (c: CardDef) => boolean) => { const m = new WeakMap<CardDef, boolean>(); return (c?: CardDef) => { if (!c) return false; let r = m.get(c); if (r === undefined) m.set(c, r = f(c)); return r } }
export const isCounter = memo(c => /Counter target (?:\w+ )?spell/i.test(c.oracle))
export const isRamp = memo(c => c.type !== 'land' && (!!c.produces?.length || /search your library for (?:a|up to two|two) basic land/i.test(c.oracle)))
export const isDraw = memo(c => c.effect?.kind === 'draw' || /draw (?:two|three|four|\d+) cards/i.test(c.oracle))
export const isTokens = memo(c => /create (?:a|an|two|three|four|X|\d+) [^.]*tokens?/i.test(c.oracle))
/** Strategy read from the bot's own decklist (all its cards, never the opponents'). */
export function deckPlan(s: Seat): Plan {
  const names = [...s.lib, ...s.hand, ...s.gy, ...s.ex, ...s.bf.map(p => p.name), ...s.cmds.map(c => c.name)]
  const cards = names.map(n => card(n)).filter((c): c is CardDef => !!c && c.type !== 'land')
  if (!cards.length) return 'midrange'
  const N = cards.length, share = (f: (c: CardDef) => boolean) => cards.filter(f).length / N
  const avg = cards.reduce((a, c) => a + cmc(c), 0) / N
  if (share(c => isRemoval(c) || isCounter(c)) >= 0.18 && share(c => c.type === 'creature') < 0.38) return 'control'
  if (share(isTokens) >= 0.15) return 'tokens'
  if (share(isRamp) >= 0.14 && avg >= 3.2) return 'ramp'
  if (avg <= 2.7 && share(c => c.type === 'creature') >= 0.45) return 'aggro'
  return 'midrange'
}
export const planOf = (t: Table, i: number) => { const s = t.seats[i] as Seat & { plan?: Plan }; return (s.plan ||= deckPlan(s)) }

export const value = (p: Perm) => pw(p) + tg(p) + kws(p).length * 1.5 + (p.cmd ? 4 : 0) + (has(p, 'flying') ? 1 : 0)
export const fight = (a: Perm, b: Perm) => {
  const hit = (x: Perm, y: Perm, n: number) => n > 0 && (has(x, 'deathtouch') || n >= tg(y) - y.dmg)
  if (fs(a) && !fs(b) && hit(a, b, pw(a))) return { aDies: false, bDies: true }
  if (fs(b) && !fs(a) && hit(b, a, pw(b))) return { aDies: true, bDies: false }
  return { aDies: hit(b, a, pw(b) * (has(b, 'double') ? 2 : 1)), bDies: hit(a, b, pw(a) * (has(a, 'double') ? 2 : 1)) }
}
export const opponents = (t: Table, i: number) => t.seats.map((_, k) => k).filter(k => k !== i && !t.seats[k].lost && t.seats[k].kind !== 'off')
export const creatures = (s: Seat) => s.bf.filter(isCreature)
export const power = (ps: Perm[]) => ps.reduce((a, p) => a + pw(p) * (has(p, 'double') ? 2 : 1), 0)
/** Public threat of a seat: its board, its commander, how close it is to killing someone. */
export const threat = (t: Table, k: number) => { const s = t.seats[k]; return power(creatures(s)) + s.bf.filter(p => p.cmd).length * 4 + s.bf.length * 0.3 }
const level = (s: Seat) => s.profile === 'master' ? 'hard' : s.profile

/** Would bot k counter this spell of another player? Only hard and master do; the cast is a public event. */
export function worthCounter(t: Table, k: number, caster: number, c: CardDef) {
  const b = t.seats[k]; if (b.kind !== 'bot' || level(b) !== 'hard' || k === caster) return false
  return (c.type === 'creature' && ((c.power ?? 0) >= 4 || cmc(c) >= 5)) || cmc(c) >= 4 || c.canCmd && t.seats[caster].cmds.some(x => x.name === c.name) || isRemoval(c) && b.bf.some(p => p.cmd)
}

function aiLand(t: Table, i: number) {
  const s = t.seats[i]; if (s.landPlayed) return
  const lands = s.hand.map((n, k) => [card(n)!, k] as const).filter(([c]) => c?.type === 'land')
  if (!lands.length) return
  if (level(s) === 'easy') { castFromHand(t, i, lands[0][1]); return }
  const have = avail(s)
  const need = (m: string) => s.hand.reduce((a, n) => a + ((card(n)?.cost as Record<string, number> | undefined)?.[m] || 0), 0) + s.cmds.reduce((a, c) => a + ((card(c.name)?.cost as Record<string, number> | undefined)?.[m] || 0), 0) - (have as Record<string, number>)[m]
  lands.sort((a, b) => Math.max(-1, ...(b[0].produces || []).map(need)) - Math.max(-1, ...(a[0].produces || []).map(need)) || (b[0].produces?.length || 0) - (a[0].produces?.length || 0))
  castFromHand(t, i, lands[0][1])
}

/** Can seat i aim this spell at p? Covers the target restrictions printed on simple removal. */
export function legalTarget(c: CardDef, p: Perm, o: number, i: number, t?: Table) {
  if (!isCreature(p) || has(p, 'shroud') || (o !== i && has(p, 'hexproof'))) return false
  if (has(p, 'ward') && o !== i && t && manaTotal(t.seats[i]) < cmc(c) + 2) return false
  const x = c.oracle.match(/target ([\w ,-]*?)creature/i)?.[1] || ''
  if (/\btapped/.test(x) && !p.tapped) return false
  if (/attacking/.test(x) && p.atk === undefined) return false
  const d = def(p)
  for (const [w, k] of [['nonwhite', 'W'], ['nonblue', 'U'], ['nonblack', 'B'], ['nonred', 'R'], ['nongreen', 'G']] as const) if (x.includes(w) && d?.ci.includes(k)) return false
  return !(x.includes('nonartifact') && /Artifact/.test(d?.typeLine || '')) && !(x.includes('nonlegendary') && /Legendary/.test(d?.typeLine || ''))
}
/** Would removal c finish p? */
export const finishes = (c: CardDef, p: Perm) => c.effect!.kind === 'destroy' ? !has(p, 'indestructible') || /Exile target/.test(c.oracle) : c.effect!.amount >= tg(p) - p.dmg && !has(p, 'indestructible')
/** Removal at sorcery speed on the biggest public threat. Medium aims only at big things, hard also protects its plan. */
function aiRemoval(t: Table, i: number, minValue: number) {
  const s = t.seats[i]
  for (let g = 0; g < 3; g++) {
    const k = s.hand.findIndex(n => { const c = card(n); return isRemoval(c) && c!.effect && canPay(s, c!.cost) })
    if (k < 0) return
    const c = card(s.hand[k])!
    const targets = opponents(t, i).flatMap(o => creatures(t.seats[o]).filter(p => legalTarget(c, p, o, i, t) && finishes(c, p)).map(p => ({ p, o })))
      .sort((a, b) => (value(b.p) + threat(t, b.o) * 0.1) - (value(a.p) + threat(t, a.o) * 0.1))
    if (!targets[0] || value(targets[0].p) < minValue) return
    castFromHand(t, i, k, false, 'u' + targets[0].p.uid)
    if (t.live) return
  }
}
/** Interaction kept for the opponents' turns (hard, control and midrange plans): mana to leave open. */
function reserve(t: Table, i: number) {
  const s = t.seats[i]; if (level(s) !== 'hard') return 0
  const plan = planOf(t, i); if (plan === 'aggro' || plan === 'tokens') return 0
  const held = s.hand.map(n => card(n)!).filter(c => c && (isCounter(c) || (isRemoval(c) && c.type === 'instant')))
  return held.length ? Math.min(...held.map(cmc)) : 0
}
function aiCast(t: Table, i: number, phase: 'main1' | 'main2') {
  const s = t.seats[i], lv = level(s), plan = planOf(t, i)
  const total = () => manaTotal(s)
  const playable = (c: CardDef) => c.type === 'creature' || c.type === 'other' || c.effect?.kind === 'draw' || hasScript(c, t, i) || (c.type === 'sorcery' && c.effect?.kind === 'damage' && c.effect.target === 'opp')
  if (lv === 'easy') {   // one random spell per turn, no planning
    const opts = s.hand.map((n, k) => [card(n)!, k] as const).filter(([c]) => c && c.type !== 'land' && playable(c) && canPay(s, c.cost))
    if (phase === 'main1' && s.done !== t.turn && opts.length) { s.done = t.turn; const [c, k] = opts[Math.floor(rand(t) * opts.length)]; castFromHand(t, i, k); void c; if (t.live) return }
    botActs(t, i); return
  }
  // commander: aggro/midrange/tokens as soon as possible, control and ramp once the board is safe or late
  for (const slot of s.cmds) {
    const c = card(slot.name); if (!slot.zone || !c || !canPay(s, cmdCost(slot))) continue
    const safe = opponents(t, i).every(o => !t.seats[o].hand.length || creatures(t.seats[o]).length <= creatures(s).length + 1) // hand size is public
    if (lv === 'medium' || plan === 'aggro' || plan === 'midrange' || plan === 'tokens' || safe || t.turn >= 6) { castCommander(t, i, s.cmds.indexOf(slot)); if (t.live) return }
  }
  for (let g = 0; g < 25; g++) {
    const keep = phase === 'main1' && lv === 'hard' ? reserve(t, i) : 0
    const opts = s.hand.map((n, k) => [card(n)!, k] as const).filter(([c]) => c && c.type !== 'land' && playable(c) && canPay(s, c.cost))
      .filter(([c]) => lv !== 'hard' || total() - cmc(c) >= keep || isRamp(c))
    if (!opts.length) break
    const score = (c: CardDef) => {
      if (lv === 'medium') return cmc(c)                                  // biggest first, wasteful
      let v = cmc(c) * 2
      if (isRamp(c) && t.turn <= 6) v += 20
      if (c.type === 'creature') v += plan === 'aggro' ? 6 + (c.kw?.includes('haste') ? 4 : 0) : plan === 'control' ? -2 : 2
      if (plan === 'tokens' && isTokens(c)) v += 6
      if (isDraw(c)) v += plan === 'control' ? 5 : 1
      if (c.effect?.target === 'opp') v += plan === 'aggro' ? 3 : -4
      if (c.sim === 2) v -= 3                                            // effect the table has to resolve
      return v
    }
    // hard bots hold non-haste creatures until after combat unless they curve out (keeps information hidden)
    const pick = opts.filter(([c]) => !(lv === 'hard' && phase === 'main1' && plan === 'control' && c.type === 'creature' && !c.kw?.includes('haste'))).sort((a, b) => score(b[0]) - score(a[0]))[0]
    if (!pick) break
    castFromHand(t, i, pick[1])
    if (t.live) return
  }
  botActs(t, i)
}

export function aiAttack(t: Table, i: number) {
  const s = t.seats[i], lv = level(s), plan = planOf(t, i), opps = opponents(t, i); if (!opps.length) return
  const cands = creatures(s).filter(p => canAttack(p) && pw(p) > 0 && !(def(p)?.produces && pw(p) <= 1))
  if (!cands.length) return
  if (lv === 'easy') { for (const p of cands) if (rand(t) < 0.6) p.atk = opps[Math.floor(rand(t) * opps.length)]; return }
  const blockersOf = (o: number) => creatures(t.seats[o]).filter(b => !b.tapped)
  const safeVs = (p: Perm, o: number) => blockersOf(o).filter(b => canBlock(b, p)).every(b => { const f = fight(p, b); return !f.aDies || (f.bDies && value(b) >= value(p)) || (plan === 'aggro' && lv === 'hard' && f.bDies) })
  const through = (ps: Perm[], o: number) => { const bl = blockersOf(o).length; return ps.map(p => pw(p) * (has(p, 'double') ? 2 : 1)).sort((a, b) => b - a).slice(bl).reduce((a, n) => a + n, 0) }
  const cmdLethal = (o: number) => cands.some(p => p.cmd && !blockersOf(o).some(b => canBlock(b, p)) && (t.seats[o].cmdDmg[`${i}|${p.name}`] || 0) + pw(p) >= FMT[t.fmt].cmd)
  if (lv === 'medium') {
    const o = [...opps].sort((a, b) => t.seats[a].life - t.seats[b].life)[0]
    for (const p of cands) if (safeVs(p, o) || through(cands, o) >= t.seats[o].life) p.atk = o
    return
  }
  // hard: lethal first (life or commander damage), then the best target for the plan
  const lethal = opps.find(o => through(cands, o) >= t.seats[o].life || cmdLethal(o))
  if (lethal !== undefined) { for (const p of cands) p.atk = lethal; log(t, i, 'bot', `${s.name} vede il colpo letale su ${t.seats[lethal].name}.`); return }
  const scoreTarget = (o: number) => {
    const safe = cands.filter(p => safeVs(p, o)), dmg = power(safe)
    const lead = threat(t, o) - Math.max(...opps.map(x => threat(t, x)))
    return dmg * (plan === 'aggro' ? 1.5 : 1) + (lead === 0 ? 3 : 0) - t.seats[o].life * (plan === 'aggro' ? 0.3 : 0.05)
  }
  const target = [...opps].sort((a, b) => scoreTarget(b) - scoreTarget(a))[0]
  // keep enough blockers home to survive the biggest counter-attack on the board
  const crack = Math.max(...opps.map(o => power(creatures(t.seats[o]))))
  const home = creatures(s).filter(p => !cands.includes(p) || has(p, 'vigilance'))
  // race: when our clock is faster, trades are fine and everything goes in
  const myClock = Math.ceil(t.seats[target].life / Math.max(1, power(cands))), theirClock = Math.ceil(s.life / Math.max(1, crack))
  const racing = myClock <= theirClock || plan === 'aggro'
  const tradeOk = (p: Perm) => blockersOf(target).filter(b => canBlock(b, p)).every(b => { const f = fight(p, b); return !f.aDies || f.bDies })
  const attackers = cands.filter(p => safeVs(p, target) || (racing && tradeOk(p)))
  if (plan !== 'aggro') {
    const sorted = attackers.filter(p => !has(p, 'vigilance')).sort((a, b) => tg(b) - tg(a))
    let defense = home.length, keep = 0
    while (crack - keep * 3 >= s.life - 2 && keep < sorted.length && defense < creatures(s).length) { keep++; defense++ }
    for (const p of sorted.slice(0, keep)) attackers.splice(attackers.indexOf(p), 1)
  }
  for (const p of attackers) p.atk = target
}

/** Blocks for a defending bot, plus instant removal on an attacker (hard). */
export function aiBlock(t: Table, d: number) {
  const me = t.seats[d], lv = level(me)
  const atk = () => t.seats[t.active].bf.filter(p => p.atk === d).sort((a, b) => value(b) - value(a))
  if (lv === 'hard') {
    const k = me.hand.findIndex(n => { const c = card(n); return c?.type === 'instant' && isRemoval(c) && canPay(me, c.cost) })
    const list = atk()
    if (k >= 0 && list.length) {
      const c = card(me.hand[k])!
      const tgt = list.find(p => legalTarget(c, p, t.active, d, t) && finishes(c, p))
      if (tgt && (value(tgt) >= 6 || power(list) >= me.life)) {
        castFromHand(t, d, k, false, 'u' + tgt.uid)
      }
    }
  }
  const free = creatures(me).filter(p => !p.tapped && p.blk === undefined)
  const used = new Set<number>()
  const list = atk()
  if (lv === 'easy') {
    for (const a of list) { const b = free.find(b => !used.has(b.uid) && solo(b, a) && fight(a, b).aDies && !fight(a, b).bDies); if (b && rand(t) < 0.5) { b.blk = a.uid; used.add(b.uid) } }
    return
  }
  for (const a of list) {
    const o = free.filter(b => !used.has(b.uid) && solo(b, a)).sort((x, y) => value(x) - value(y))
    const pick = o.find(b => { const f = fight(a, b); return f.aDies && !f.bDies }) || o.find(b => { const f = fight(a, b); return f.aDies && f.bDies && value(b) <= value(a) + (lv === 'hard' ? 1 : 0) })
    if (pick) { pick.blk = a.uid; used.add(pick.uid) }
  }
  if (lv === 'hard') for (const a of list) {     // double blocks that kill without losing both
    if (free.some(b => b.blk === a.uid) || fs(a)) continue
    const o = free.filter(b => !used.has(b.uid) && canBlock(b, a))
    for (let x = 0; x < o.length; x++) for (let y = x + 1; y < o.length; y++) {
      if (used.has(o[x].uid) || used.has(o[y].uid)) continue
      const kills = has(o[x], 'deathtouch') || has(o[y], 'deathtouch') || pw(o[x]) + pw(o[y]) >= tg(a) - a.dmg
      const lethal = (b: Perm) => has(a, 'deathtouch') ? 1 : tg(b) - b.dmg
      if (kills && pw(a) < lethal(o[x]) + lethal(o[y]) && value(a) >= Math.min(value(o[x]), value(o[y]))) { o[x].blk = a.uid; o[y].blk = a.uid; used.add(o[x].uid); used.add(o[y].uid) }
    }
  }
  // chump only to survive (life or commander damage)
  const unblocked = () => list.filter(a => !free.some(b => b.blk === a.uid))
  const danger = () => power(unblocked()) >= me.life - (lv === 'hard' ? 2 : 0) || unblocked().some(a => a.cmd && (me.cmdDmg[`${t.active}|${a.name}`] || 0) + pw(a) >= FMT[t.fmt].cmd)
  for (const a of [...list].sort((x, y) => pw(y) - pw(x))) {
    if (!danger()) break
    if (free.some(b => b.blk === a.uid)) continue
    const b = free.filter(b => !used.has(b.uid) && solo(b, a)).sort((x, y) => value(x) - value(y))[0]
    if (b) { b.blk = a.uid; used.add(b.uid) }
  }
}

/** One automatic step for a bot's turn. Returns false while waiting for human blockers. */
export function botStep(t: Table): boolean {
  if (t.ask || t.stack?.length || t.prio != null) return false
  const n0 = t.n, acted = () => !!t.live && t.n !== n0
  const i = t.active, s = t.seats[i], lv = level(s)
  if (lv === 'goldfish') { if (t.phase === 'main1') aiLand(t, i); nextPhase(t); return true }
  switch (t.phase) {
    case 'main1':
      aiLand(t, i); if (acted()) return true
      if (lv === 'hard') aiRemoval(t, i, planOf(t, i) === 'control' ? 4 : 6)
      else if (lv === 'medium' && rand(t) < 0.5) aiRemoval(t, i, 8)
      if (acted()) return true
      aiCast(t, i, 'main1'); if (acted()) return true
      break
    case 'combat':
      if (!t.declared) { aiAttack(t, i); declareAttack(t); return true }
      if (t.seats.some((x, k) => !x.ready && s.bf.some(p => p.atk === k))) return false
      if (s.bf.some(p => p.atk !== undefined)) resolveCombat(t)
      break
    case 'main2': aiCast(t, i, 'main2'); if (acted()) return true; break
  }
  if (t.ask || t.stack?.length) return true
  nextPhase(t)
  return true
}

export function cmdLegalIssues(t: { fmt: Fmt }, cmds: CardDef[], deck: { card: CardDef; n: number }[]) {
  const out: string[] = []
  const total = deck.reduce((a, e) => a + e.n, 0) + cmds.length
  if (total !== 100) out.push(`${total} carte con il comandante (servono 100)`)
  if (!cmds.length) out.push('Nessun comandante')
  if (cmds.length === 2) {
    const [a, b] = cmds
    const partner = (c: CardDef) => /^(Partner|Friends forever)/m.test(c.oracle)
    const bg = (c: CardDef) => /Choose a Background/.test(c.oracle), isBg = (c: CardDef) => /Background/.test(c.typeLine)
    if (!((partner(a) && partner(b)) || (bg(a) && isBg(b)) || (bg(b) && isBg(a)) || new RegExp(`Partner with ${b.name}`).test(a.oracle)))
      out.push(`${a.name} e ${b.name} non possono stare insieme (servono Partner o Background)`)
  }
  for (const c of cmds) {
    if (t.fmt === 'edh' && !c.canCmd && !/Background/.test(c.typeLine)) out.push(`${c.name} non può essere comandante in Commander`)
    if (t.fmt === 'pdh' && !c.pdhCmd) out.push(`${c.name} non è una creatura stampata come non comune (Pauper Commander)`)
  }
  const ci = new Set(cmds.flatMap(c => c.ci))
  const outside = deck.filter(e => !e.card.ci.every(k => ci.has(k)))
  if (cmds.length && outside.length) out.push(`${outside.length} carte fuori identità: ${outside.slice(0, 4).map(e => e.card.name).join(', ')}${outside.length > 4 ? '…' : ''}`)
  const dup = deck.filter(e => e.n > 1 && !/^Basic/.test(e.card.typeLine) && !/any number of cards named/.test(e.card.oracle))
  if (dup.length) out.push(`${dup.length} carte in più copie: ${dup.slice(0, 4).map(e => e.card.name).join(', ')}`)
  if (t.fmt === 'edh') { const bad = deck.filter(e => !e.card.legal); if (bad.length) out.push(`${bad.length} non legali in Commander: ${bad.slice(0, 4).map(e => e.card.name).join(', ')}`) }
  if (t.fmt === 'pdh') { const bad = deck.filter(e => !e.card.pdh && !/^Basic/.test(e.card.typeLine)); if (bad.length) out.push(`${bad.length} non comuni (Pauper Commander): ${bad.slice(0, 4).map(e => e.card.name).join(', ')}${bad.length > 4 ? '…' : ''}`) }
  return out
}
export const genDeck = (cmd: CardDef, fmt: Fmt) => commanderDeck(cmd, fmt)
