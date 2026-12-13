import { type CardDef, type Color, COLORS, type Cost, type Entry, type KW, type Format, KW_IT, cmc, costStr } from './cards'
export type Profile = 'aggressive' | 'balanced' | 'defensive'
export const PROFILE_IT: Record<Profile, string> = { aggressive: 'Aggressivo', balanced: 'Bilanciato', defensive: 'Difensivo' }

export interface Perm { uid: number; card: CardDef; tapped: boolean; sick: boolean; dmg: number; dt: boolean; pp: number; pt: number; cmd?: boolean }
export interface Player { name: string; life: number; lib: CardDef[]; hand: CardDef[]; bf: Perm[]; gy: CardDef[]; landPlayed: boolean; bot: boolean; decked: boolean; profile: Profile; cz: CardDef | null; tax: number; cmdDmg: number; seen: Record<string, number>; mull: number }
export type Phase = 'beginning' | 'main1' | 'attackers' | 'blockers' | 'first' | 'damage' | 'main2' | 'end'
export const PHASES: Phase[] = ['beginning', 'main1', 'attackers', 'blockers', 'first', 'damage', 'main2', 'end']
export const PHASE_IT: Record<Phase, string> = {
  beginning: 'Stappo · Mantenimento · Acquisizione', main1: 'Fase principale 1', attackers: 'Dichiarazione attaccanti',
  blockers: 'Dichiarazione bloccanti', first: 'Danno da attacco improvviso', damage: 'Danno da combattimento',
  main2: 'Fase principale 2', end: 'Sottofase finale',
}
export type LogKind = 'phase' | 'attack' | 'block' | 'damage' | 'spell' | 'life' | 'death' | 'info' | 'win'
export interface LogE { t: number; ph: Phase; p: 0 | 1 | null; k: LogKind; s: string }
export interface Game {
  p: [Player, Player]; active: 0 | 1; turn: number; phase: Phase; log: LogE[]
  winner: null | 0 | 1 | 'draw'; attackers: number[]; blocks: Record<number, number[]>; blocked: number[]
  uid: number; rs: number; format: Format; reason: string; silent: boolean; starter: 0 | 1; maxTurns: number; pregame: boolean
}
export interface PlayerCfg { name: string; life: number; bot: boolean; archetype: string; library: Entry[]; hand: Entry[]; field: Entry[]; profile: Profile; commander: CardDef | null }
export type Target = { kind: 'player'; pi: 0 | 1 } | { kind: 'perm'; uid: number }

export const rand = (g: Game) => {
  const a = (g.rs = (g.rs + 0x6d2b79f5) | 0)
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const dn = (n: number) => n === 1 ? '1 danno' : `${n} danni`
export const pw = (p: Perm) => (p.card.power ?? 0) + p.pp
export const tg = (p: Perm) => (p.card.toughness ?? 0) + p.pt
export const has = (p: Perm, k: KW) => !!p.card.kw?.includes(k)
export const isCr = (p: Perm) => p.card.type === 'creature'
const fs = (p: Perm) => has(p, 'first') || has(p, 'double')
export const desc = (p: Perm) => {
  const kw = (p.card.kw || []).map(k => KW_IT[k]).join(', ')
  return `${p.card.name} (${pw(p)}/${tg(p)}${kw ? ', ' + kw : ''})`
}

function log(g: Game, p: 0 | 1 | null, k: LogKind, s: string) {
  if (!g.silent) g.log.push({ t: g.turn, ph: g.phase, p, k, s })
}
export const find = (g: Game, uid: number): { perm: Perm; owner: 0 | 1 } | null => {
  for (const i of [0, 1] as const) { const perm = g.p[i].bf.find(x => x.uid === uid); if (perm) return { perm, owner: i } }
  return null
}
const get = (g: Game, uid: number) => find(g, uid)?.perm

// ---------- setup ----------
const expand = (es: Entry[]) => es.flatMap(e => Array.from({ length: e.n }, () => e.card))
function shuffle<T>(a: T[], r: () => number) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a }

export function newGame(cfg: PlayerCfg[], seed: number, o: { shuffle: boolean; starter: 0 | 1; silent?: boolean; forceBots?: boolean; format?: Format }): Game {
  const g: Game = {
    p: [null!, null!], active: o.starter, starter: o.starter, turn: 1, phase: 'beginning', log: [], winner: null,
    attackers: [], blocks: {}, blocked: [], uid: 1, rs: seed | 0, format: o.format || 'standard', reason: '', silent: !!o.silent, maxTurns: o.format === 'commander' ? 100 : 60, pregame: false,
  }
  cfg.forEach((c, i) => {
    const lib = expand(c.library); if (o.shuffle) shuffle(lib, () => rand(g))
    const pl: Player = { name: c.name, life: c.life, lib, hand: expand(c.hand), bf: [], gy: [], landPlayed: false, bot: o.forceBots || c.bot, decked: false, profile: c.profile || 'balanced', cz: o.format === 'commander' ? c.commander : null, tax: 0, cmdDmg: 0, seen: {}, mull: 0 }
    for (const card of expand(c.field)) pl.bf.push({ uid: g.uid++, card, tapped: false, sick: false, dmg: 0, dt: false, pp: 0, pt: 0 })
    while (pl.hand.length < 7 && pl.lib.length) pl.hand.push(pl.lib.shift()!)
    for (const h of pl.hand) pl.seen[h.name] = 1
    g.p[i] = pl
  })
  log(g, null, 'info', `Partita: ${g.p[0].name} (${g.p[0].life} PV) contro ${g.p[1].name} (${g.p[1].life} PV). Inizia ${g.p[g.active].name}.${g.format === 'commander' ? ` Formato Commander: ${g.p.map(p => `${p.name} guida ${p.cz?.name ?? 'nessun comandante'}`).join(', ')}.` : ''}`)
  // bots take one mulligan on 0-1 or 6-7 lands (London: shuffle, draw 7, bottom 1)
  g.p.forEach((pl, i) => {
    if (!pl.bot || !o.shuffle || cfg[i].hand.length) return
    const lands = pl.hand.filter(c => c.type === 'land').length
    if (lands <= 1 || lands >= 6) {
      mulligan(g, i as 0 | 1)
      const nl = pl.hand.filter(c => c.type === 'land').length
      const drop = nl > 3 ? pl.hand.find(c => c.type === 'land')! : [...pl.hand].sort((a, b) => cmc(b) - cmc(a))[0]
      keep(g, i as 0 | 1, [pl.hand.indexOf(drop)])
    }
  })
  g.pregame = !o.forceBots && o.shuffle && g.p.some((p, i) => !p.bot && !cfg[i].hand.length)
  if (!g.pregame) enter(g, 'beginning', false)
  return g
}
export function mulligan(g: Game, pi: 0 | 1) {
  const pl = g.p[pi]
  pl.lib.push(...pl.hand); pl.hand = []
  shuffle(pl.lib, () => rand(g))
  while (pl.hand.length < 7 && pl.lib.length) pl.hand.push(pl.lib.shift()!)
  pl.mull++
  log(g, pi, 'info', `${pl.name} prende mulligan (${pl.mull}): pesca 7 carte, ne metterà ${pl.mull} in fondo.`)
}
export function keep(g: Game, pi: 0 | 1, bottom: number[]) {
  const pl = g.p[pi]
  const cards = bottom.sort((a, b) => b - a).map(i => pl.hand.splice(i, 1)[0])
  pl.lib.push(...cards)
  pl.seen = {}; for (const h of pl.hand) pl.seen[h.name] = 1
  if (cards.length) log(g, pi, 'info', `${pl.name} tiene ${pl.hand.length} carte e mette ${cards.length} in fondo al grimorio.`)
}
export function startAfterKeep(g: Game) { g.pregame = false; log(g, null, 'info', 'Mani tenute. Si comincia.'); enter(g, 'beginning', false) }

/** True when human player pi has something to decide in the current phase. */
export function needsDecision(g: Game, pi: 0 | 1) {
  if (g.winner !== null || g.p[pi].bot) return false
  const pl = g.p[pi], instant = pl.hand.some(c => c.type === 'instant' && canCast(g, pi, c))
  switch (g.phase) {
    case 'main1': case 'main2': return g.active === pi && (pl.hand.some(c => canCast(g, pi, c)) || canCastCmd(g, pi))
    case 'attackers': return g.active === pi && pl.bf.some(x => canAttack(g, x, pi))
    case 'blockers':
      if (g.active === pi) return instant
      return instant || pl.bf.some(b => g.attackers.some(u => { const a = get(g, u); return a && canBlock(b, a) }))
    default: return false
  }
}

// ---------- mana ----------
/** Untapped mana sources: lands, and creatures / artifacts with a simple mana ability (creatures not summoning sick). */
const sources = (pl: Player) => pl.bf.filter(x => x.card.produces?.length && !x.tapped && (x.card.type !== 'creature' || !x.sick))
export function avail(pl: Player, onlyUntapped = true) {
  const a = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 } as Record<Color | 'C', number>
  for (const x of onlyUntapped ? sources(pl) : pl.bf.filter(x => x.card.produces?.length)) for (const m of new Set(x.card.produces)) a[m]++
  return a
}
/** Greedy assignment of sources to pips: scarce pips first, sources with fewest options first. */
function assign(pl: Player, c: Cost): Perm[] | null {
  const src = sources(pl).map(x => ({ x, o: new Set(x.card.produces!) }))
  const pips: string[] = [...COLORS.flatMap(k => Array<string>(c[k] || 0).fill(k)), ...(c.h || [])]
  pips.sort((a, b) => src.filter(s => [...a].some(k => s.o.has(k as Color))).length - src.filter(s => [...b].some(k => s.o.has(k as Color))).length)
  const used: Perm[] = []
  for (const pip of pips) {
    const opts = src.filter(s => !used.includes(s.x) && [...pip].some(k => s.o.has(k as Color))).sort((a, b) => a.o.size - b.o.size)
    if (!opts.length) return null
    used.push(opts[0].x)
  }
  const demand = (s: { o: Set<string> }) => [...s.o].reduce((n, k) => n + pl.hand.reduce((t, h) => t + ((h.cost as unknown as Record<string, number>)[k] || 0), 0), 0)
  const rest = src.filter(s => !used.includes(s.x)).sort((a, b) => (+(a.x.card.type === 'creature') - +(b.x.card.type === 'creature')) || demand(a) - demand(b))
  if (rest.length < c.g) return null
  return [...used, ...rest.slice(0, c.g).map(s => s.x)]
}
export const canPay = (pl: Player, c: Cost) => assign(pl, c) !== null
function pay(pl: Player, c: Cost) { for (const x of assign(pl, c) || []) x.tapped = true }

// ---------- casting ----------
export const isMain = (g: Game) => g.phase === 'main1' || g.phase === 'main2'
export function legalTargets(g: Game, pi: 0 | 1, card: CardDef): Target[] {
  const t = card.effect?.target
  if (!t || t === 'none') return []
  const out: Target[] = []
  if (t === 'opp') return []
  if (t === 'any') out.push({ kind: 'player', pi: (1 - pi) as 0 | 1 }, { kind: 'player', pi })
  for (const i of [0, 1] as const) for (const x of g.p[i].bf) {
    if (!isCr(x)) continue
    if (t === 'attacker' && !g.attackers.includes(x.uid)) continue
    if (t === 'own' && i !== pi) continue
    out.push({ kind: 'perm', uid: x.uid })
  }
  return out
}
export const needsTarget = (c: CardDef) => !!c.effect && c.effect.target !== 'none' && c.effect.target !== 'opp'
export function canCast(g: Game, pi: 0 | 1, card: CardDef) {
  if (g.winner !== null) return false
  const pl = g.p[pi]
  if (card.type === 'land') return g.active === pi && isMain(g) && !pl.landPlayed
  if (card.type !== 'instant' && !(g.active === pi && isMain(g))) return false
  if (!canPay(pl, card.cost)) return false
  if ((card.type === 'instant' || card.type === 'sorcery') && !card.effect) return true
  if (needsTarget(card) && !legalTargets(g, pi, card).length) return false
  return true
}
export const cmdCost = (pl: Player): Cost => pl.cz ? { ...pl.cz.cost, g: pl.cz.cost.g + 2 * pl.tax } : { g: 0 }
export const canCastCmd = (g: Game, pi: 0 | 1) => g.winner === null && !!g.p[pi].cz && g.active === pi && isMain(g) && canPay(g.p[pi], cmdCost(g.p[pi]))
export function castCmd(g: Game, pi: 0 | 1) {
  if (!canCastCmd(g, pi)) return false
  const pl = g.p[pi], card = pl.cz!, c = cmdCost(pl)
  pay(pl, c); pl.cz = null
  const perm: Perm = { uid: g.uid++, card, tapped: false, sick: true, dmg: 0, dt: false, pp: 0, pt: 0, cmd: true }
  pl.bf.push(perm)
  log(g, pi, 'spell', `${pl.name} lancia il comandante ${desc(perm)} dalla zona di comando [${costStr(c)}]${pl.tax ? `, tassa +${2 * pl.tax}` : ''}.`)
  pl.tax++
  return true
}
const tname = (g: Game, t: Target) => t.kind === 'player' ? g.p[t.pi].name : (get(g, t.uid) ? desc(get(g, t.uid)!) : '?')

export function cast(g: Game, pi: 0 | 1, idx: number, target?: Target) {
  const pl = g.p[pi], card = pl.hand[idx]
  if (!card || !canCast(g, pi, card)) return false
  if (needsTarget(card) && (!target || !legalTargets(g, pi, card).some(t => JSON.stringify(t) === JSON.stringify(target)))) return false
  pl.hand.splice(idx, 1)
  if (card.type === 'land') {
    pl.landPlayed = true
    pl.bf.push({ uid: g.uid++, card, tapped: false, sick: false, dmg: 0, dt: false, pp: 0, pt: 0 })
    log(g, pi, 'info', `${pl.name} gioca ${card.name}.`)
    return true
  }
  pay(pl, card.cost)
  if (card.type === 'creature') {
    pl.bf.push({ uid: g.uid++, card, tapped: false, sick: true, dmg: 0, dt: false, pp: 0, pt: 0 })
    log(g, pi, 'spell', `${pl.name} lancia ${desc(pl.bf[pl.bf.length - 1])} [${costStr(card.cost)}]${has(pl.bf[pl.bf.length - 1], 'haste') ? ' — può attaccare subito' : ''}.`)
    return true
  }
  if (card.type === 'other') {
    pl.bf.push({ uid: g.uid++, card, tapped: false, sick: true, dmg: 0, dt: false, pp: 0, pt: 0 })
    log(g, pi, 'spell', `${pl.name} lancia ${card.name} [${costStr(card.cost)}]${card.produces?.length ? ' (fonte di mana)' : ' (effetti non simulati)'}.`)
    return true
  }
  if (!card.effect) {
    pl.gy.push(card)
    log(g, pi, 'spell', `${pl.name} lancia ${card.name} [${costStr(card.cost)}]: effetto non simulato.`)
    return true
  }
  const e = card.effect!
  if (e.target === 'opp') target = { kind: 'player', pi: (1 - pi) as 0 | 1 }
  const tn = target ? tname(g, target) : ''
  pl.gy.push(card)
  switch (e.kind) {
    case 'damage':
      if (target!.kind === 'player') {
        const v = g.p[target!.pi], before = v.life; v.life -= e.amount
        log(g, pi, 'spell', `${pl.name} lancia ${card.name} infliggendo ${dn(e.amount)} a ${v.name}.`)
        log(g, target!.pi, 'life', `PV di ${v.name}: ${before} → ${v.life}`)
      } else {
        const x = get(g, target!.uid)!; x.dmg += e.amount
        log(g, pi, 'spell', `${pl.name} lancia ${card.name} infliggendo ${dn(e.amount)} a ${tn}.`)
      }
      break
    case 'destroy': {
      log(g, pi, 'spell', `${pl.name} lancia ${card.name}: distrugge ${tn}.`)
      kill(g, target!.kind === 'perm' ? target!.uid : -1, '')
      break
    }
    case 'pump': {
      const x = get(g, (target as { uid: number }).uid)!; x.pp += e.amount; x.pt += e.amount
      log(g, pi, 'spell', `${pl.name} lancia ${card.name} su ${x.card.name}: ora ${pw(x)}/${tg(x)} fino a fine turno.`)
      break
    }
    case 'gain': {
      const b = pl.life; pl.life += e.amount
      log(g, pi, 'spell', `${pl.name} lancia ${card.name}.`); log(g, pi, 'life', `PV di ${pl.name}: ${b} → ${pl.life}`)
      break
    }
    case 'draw':
      log(g, pi, 'spell', `${pl.name} lancia ${card.name} e pesca ${e.amount} carte.`)
      for (let i = 0; i < e.amount; i++) draw(g, pi)
      break
  }
  sba(g)
  return true
}

function draw(g: Game, pi: 0 | 1) {
  const pl = g.p[pi]
  if (!pl.lib.length) { pl.decked = true; log(g, pi, 'info', `${pl.name} deve pescare da un grimorio vuoto.`); return }
  const c = pl.lib.shift()!; pl.hand.push(c); pl.seen[c.name] = 1
}

function kill(g: Game, uid: number, why: string) {
  const f = find(g, uid); if (!f) return
  const pl = g.p[f.owner]
  pl.bf = pl.bf.filter(x => x.uid !== uid)
  if (f.perm.cmd) { pl.cz = f.perm.card; why += ', ma torna nella zona di comando' }
  else pl.gy.push(f.perm.card)
  g.attackers = g.attackers.filter(u => u !== uid)
  for (const k in g.blocks) g.blocks[k] = g.blocks[k].filter(u => u !== uid)
  log(g, f.owner, 'death', `${f.perm.card.name} ${f.perm.cmd ? 'lascia il campo' : 'finisce nel cimitero'}${why}.`)
}

function sba(g: Game) {
  for (const pl of g.p) for (const x of [...pl.bf]) if (isCr(x) && (x.dmg >= tg(x) || (x.dt && x.dmg > 0)))
    kill(g, x.uid, x.dt && x.dmg < tg(x) ? ' (tocco letale)' : ` (${x.dmg} danni su costituzione ${tg(x)})`)
  const dead = g.p.map(p => p.life <= 0 || p.decked || p.cmdDmg >= 21)
  g.p.forEach((p, i) => { if (dead[i]) g.reason = p.cmdDmg >= 21 ? 'commander' : p.decked ? 'deck' : 'life' })
  if (dead[0] && dead[1]) g.winner = 'draw'
  else if (dead[0]) g.winner = 1
  else if (dead[1]) g.winner = 0
  if (g.winner !== null) log(g, g.winner === 'draw' ? null : g.winner, 'win', g.winner === 'draw' ? 'Pareggio: entrambi i giocatori perdono contemporaneamente.' : `${g.p[g.winner].name} vince la partita al turno ${g.turn}${g.reason === 'commander' ? ' per 21 danni da comandante' : g.reason === 'deck' ? ': l\'avversario ha finito il grimorio' : ''}.`)
}

// ---------- combat helpers ----------
export const canAttack = (g: Game, x: Perm, owner: 0 | 1) => owner === g.active && isCr(x) && !x.tapped && (!x.sick || has(x, 'haste'))
export const canBlock = (b: Perm, a: Perm) => isCr(b) && !b.tapped && (!has(a, 'flying') || has(b, 'flying') || has(b, 'reach'))
const hit = (x: Perm, y: Perm, n: number) => n > 0 && (has(x, 'deathtouch') || n >= tg(y) - y.dmg)
export function fight(a: Perm, b: Perm) {
  const ad = pw(a) * (has(a, 'double') ? 2 : 1), bd = pw(b) * (has(b, 'double') ? 2 : 1)
  if (fs(a) && !fs(b) && hit(a, b, pw(a))) return { aDies: false, bDies: true }
  if (fs(b) && !fs(a) && hit(b, a, pw(b))) return { aDies: true, bDies: false }
  return { aDies: hit(b, a, bd), bDies: hit(a, b, ad) }
}
const value = (p: Perm) => pw(p) + tg(p) + (p.card.kw?.length || 0) * 1.5

// ---------- phases ----------
export function advance(g: Game, ai = false) {
  if (g.winner !== null || g.pregame) return
  leave(g, g.phase, ai)
  if (g.winner !== null) return
  let i = PHASES.indexOf(g.phase)
  for (;;) {
    if (i === PHASES.length - 1) {
      g.active = (1 - g.active) as 0 | 1; g.turn++; i = 0
      if (g.turn > g.maxTurns) { g.winner = 'draw'; log(g, null, 'win', `Pareggio: limite di ${g.maxTurns} turni raggiunto.`); return }
    } else i++
    g.phase = PHASES[i]
    const skip = enter(g, g.phase, ai)
    if (g.winner !== null) return
    if (!skip) return
  }
}
export function runTurn(g: Game) { const t = g.turn; let guard = 0; while (g.turn === t && g.winner === null && guard++ < 50) advance(g, true) }
export function runGame(g: Game) { let guard = 0; while (g.winner === null && guard++ < 2000) advance(g, true) }

const bot = (g: Game, i: 0 | 1, ai: boolean) => ai || g.p[i].bot

function enter(g: Game, ph: Phase, ai: boolean): boolean {
  const A = g.p[g.active], ai_ = g.active, di = (1 - g.active) as 0 | 1
  switch (ph) {
    case 'beginning': {
      log(g, ai_, 'phase', `Turno ${g.turn} — ${A.name}`)
      for (const x of A.bf) { x.tapped = false; x.sick = false }
      A.landPlayed = false
      if (g.turn === 1 && g.active === g.starter) log(g, ai_, 'info', `${A.name} stappa e salta la pescata del primo turno.`)
      else { draw(g, ai_); log(g, ai_, 'info', `${A.name} stappa i permanenti e pesca (mano: ${A.hand.length}, grimorio: ${A.lib.length}).`) }
      sba(g)
      return false
    }
    case 'main1': case 'main2':
      if (bot(g, ai_, ai)) aiMain(g, ph)
      return false
    case 'attackers':
      g.attackers = []; g.blocks = {}; g.blocked = []
      if (!A.bf.some(x => canAttack(g, x, ai_))) return true
      if (bot(g, ai_, ai)) g.attackers = aiAttack(g)
      return false
    case 'blockers':
      if (!g.attackers.length) return true
      if (bot(g, di, ai)) g.blocks = aiBlock(g)
      return false
    case 'first':
      if (!g.attackers.length) return true
      if (![...g.attackers, ...Object.values(g.blocks).flat()].some(u => { const x = get(g, u); return x && fs(x) })) return true
      combatDamage(g, true)
      return false
    case 'damage':
      if (!g.attackers.length && !g.blocked.length) return true
      combatDamage(g, false)
      g.attackers = []; g.blocks = {}; g.blocked = []
      return false
    case 'end': {
      let n = 0
      while (A.hand.length > 7) { const c = discardPick(A); A.hand.splice(A.hand.indexOf(c), 1); A.gy.push(c); n++ }
      if (n) log(g, ai_, 'info', `${A.name} scarta ${n} carte fino a 7.`)
      for (const pl of g.p) for (const x of pl.bf) { x.dmg = 0; x.dt = false; x.pp = 0; x.pt = 0 }
      log(g, ai_, 'info', 'Sottofase finale: danni rimossi, effetti "fino a fine turno" terminati.')
      return false
    }
  }
}
const discardPick = (pl: Player) => {
  const lands = pl.bf.filter(x => x.card.type === 'land').length
  const l = pl.hand.find(c => c.type === 'land')
  if (l && lands >= 5) return l
  return [...pl.hand].sort((a, b) => cmc(b) - cmc(a))[0]
}

function leave(g: Game, ph: Phase, ai: boolean) {
  const A = g.p[g.active], di = (1 - g.active) as 0 | 1
  if (ph === 'attackers') {
    if (!g.attackers.length) { log(g, g.active, 'attack', `${A.name} non attacca.`); return }
    for (const u of g.attackers) { const x = get(g, u)!; if (!has(x, 'vigilance')) x.tapped = true }
    const list = g.attackers.map(u => desc(get(g, u)!))
    log(g, g.active, 'attack', `${A.name} attacca con ${list.join(', ')}.`)
  }
  if (ph === 'blockers') {
    if (bot(g, di, ai) && !Object.keys(g.blocks).length && !g.p[di].bot) g.blocks = aiBlock(g)
    g.blocked = Object.keys(g.blocks).filter(k => g.blocks[+k].length).map(Number)
    for (const u of g.attackers) {
      const bl = (g.blocks[u] || []).map(b => get(g, b)!).filter(Boolean)
      if (bl.length) log(g, di, 'block', `${g.p[di].name} blocca ${get(g, u)!.card.name} con ${bl.map(desc).join(' e ')}.`)
    }
    if (!g.blocked.length) log(g, di, 'block', `${g.p[di].name} non blocca.`)
    if (bot(g, di, ai)) aiDefTricks(g, di)
    if (bot(g, g.active, ai)) aiAtkTricks(g, g.active)
  }
}

function combatDamage(g: Game, first: boolean) {
  const di = (1 - g.active) as 0 | 1, A = g.p[g.active], D = g.p[di]
  const deals = (x: Perm) => first ? fs(x) : (!has(x, 'first') || has(x, 'double'))
  type Ev = { src: Perm; owner: 0 | 1; perm?: Perm; pl?: 0 | 1; n: number }
  const evs: Ev[] = []
  const lines: string[] = []
  for (const u of g.attackers) {
    const a = get(g, u); if (!a) continue
    const bl = (g.blocks[u] || []).map(b => get(g, b)).filter(Boolean) as Perm[]
    if (deals(a) && pw(a) > 0) {
      if (!g.blocked.includes(u)) { evs.push({ src: a, owner: g.active, pl: di, n: pw(a) }); lines.push(`${desc(a)} infligge ${dn(pw(a))} a ${D.name}.`) }
      else if (!bl.length) {
        if (has(a, 'trample')) { evs.push({ src: a, owner: g.active, pl: di, n: pw(a) }); lines.push(`${a.card.name} è bloccata ma i bloccanti sono spariti: Travolgere assegna tutti i ${pw(a)} danni a ${D.name}.`) }
        else lines.push(`${a.card.name} è bloccata e i bloccanti sono spariti: nessun danno.`)
      } else {
        let rem = pw(a); const parts: string[] = []
        bl.forEach((b, j) => {
          const lethal = has(a, 'deathtouch') ? 1 : Math.max(1, tg(b) - b.dmg)
          const n = j === bl.length - 1 && !has(a, 'trample') ? rem : Math.min(rem, lethal)
          if (n > 0) { evs.push({ src: a, owner: g.active, perm: b, n }); parts.push(`${n} a ${b.card.name}${n >= lethal ? (has(a, 'deathtouch') && lethal === 1 ? ' (letale per Tocco letale)' : ' (letale)') : ''}`) }
          rem -= n
        })
        if (rem > 0 && has(a, 'trample')) { evs.push({ src: a, owner: g.active, pl: di, n: rem }); parts.push(`${rem} travolgono su ${D.name}`) }
        lines.push(`${desc(a)} assegna ${parts.join(', ')}.`)
      }
    }
    for (const b of bl) if (deals(b) && pw(b) > 0) { evs.push({ src: b, owner: di, perm: a, n: pw(b) }); lines.push(`${b.card.name} infligge ${dn(pw(b))} a ${a.card.name}.`) }
  }
  if (!evs.length) { log(g, null, 'damage', first ? 'Nessun danno da attacco improvviso.' : 'Nessun danno da combattimento.'); return }
  const lifeBefore = g.p.map(p => p.life)
  const lifelink: Record<string, number> = {}
  const cmdLines: string[] = []
  for (const e of evs) {
    if (e.perm) { e.perm.dmg += e.n; if (has(e.src, 'deathtouch')) e.perm.dt = true }
    else { g.p[e.pl!].life -= e.n; if (e.src.cmd) { g.p[e.pl!].cmdDmg += e.n; cmdLines.push(`Danni da comandante su ${g.p[e.pl!].name}: ${g.p[e.pl!].cmdDmg}/21`) } }
    if (has(e.src, 'lifelink')) { const k = `${e.owner}|${e.src.card.name}`; lifelink[k] = (lifelink[k] || 0) + e.n; g.p[e.owner].life += e.n }
  }
  for (const s of lines) log(g, null, 'damage', s)
  for (const k in lifelink) { const [o, n] = k.split('|'); log(g, +o as 0 | 1, 'life', `Legame vitale: ${n} fa guadagnare ${lifelink[k]} PV a ${g.p[+o].name}.`) }
  for (const l of cmdLines) log(g, null, 'damage', l)
  g.p.forEach((p, i) => { if (p.life !== lifeBefore[i]) log(g, i as 0 | 1, 'life', `PV di ${p.name}: ${lifeBefore[i]} → ${p.life}`) })
  void A
  sba(g)
}

// ---------- AI ----------
function aiMain(g: Game, ph: Phase) {
  const me = g.active, pl = g.p[me], opp = g.p[1 - me], prof = pl.profile
  const idxOf = (c: CardDef) => pl.hand.indexOf(c)
  if (!pl.landPlayed) {
    const lands = pl.hand.filter(c => c.type === 'land')
    if (lands.length) {
      const have = avail(pl, false)
      const need = (k: Color | 'C') => k === 'C' ? -1 : pl.hand.reduce((s, c) => s + (c.cost[k] || 0), 0) + (pl.cz?.cost[k] || 0) - have[k]
      const val = (l: CardDef) => Math.max(-1, ...(l.produces || []).map(need)) + (l.produces?.length || 0) * 0.1
      lands.sort((a, b) => val(b) - val(a))
      cast(g, me, idxOf(lands[0]))
    }
  }
  const burn = () => pl.hand.filter(c => c.effect?.kind === 'damage' && (c.effect.target === 'any' || c.effect.target === 'opp') && canCast(g, me, c))
  if (burn().reduce((s, c) => s + c.effect!.amount, 0) >= opp.life)
    for (const c of burn()) cast(g, me, idxOf(c), { kind: 'player', pi: (1 - me) as 0 | 1 })
  if (g.winner !== null) return
  const minRemoval = prof === 'aggressive' ? 6 : prof === 'defensive' ? 4 : 5
  for (const c of pl.hand.filter(c => (c.effect?.kind === 'destroy' && c.effect.target === 'creature') || (c.effect?.kind === 'damage' && (c.effect.target === 'any' || c.effect.target === 'creature')))) {
    if (!canCast(g, me, c)) continue
    const t = opp.bf.filter(x => isCr(x) && (c.effect!.kind === 'destroy' || c.effect!.amount >= tg(x) - x.dmg))
      .sort((a, b) => (+!!b.cmd - +!!a.cmd) || value(b) - value(a))[0]
    if (t && (t.cmd || value(t) >= minRemoval || has(t, 'flying') || ph === 'main2')) cast(g, me, idxOf(c), { kind: 'perm', uid: t.uid })
  }
  for (const c of pl.hand.filter(c => c.type === 'other' && c.produces?.length)) if (canCast(g, me, c)) cast(g, me, idxOf(c))
  if (canCastCmd(g, me)) castCmd(g, me)
  for (;;) {
    const c = pl.hand.filter(c => c.type === 'creature' && canCast(g, me, c)).sort((a, b) => cmc(b) - cmc(a))[0]
    if (!c) break
    cast(g, me, idxOf(c))
  }
  if (canCastCmd(g, me)) castCmd(g, me)
  if (ph === 'main2') {
    for (const c of pl.hand.filter(c => c.effect?.kind === 'draw')) if (canCast(g, me, c)) cast(g, me, idxOf(c))
    for (const c of pl.hand.filter(c => c.type === 'other' || ((c.type === 'instant' || c.type === 'sorcery') && !c.effect))) if (canCast(g, me, c)) cast(g, me, idxOf(c))
    if (pl.life <= (prof === 'defensive' ? 14 : 10)) for (const c of pl.hand.filter(c => c.effect?.kind === 'gain')) if (canCast(g, me, c)) cast(g, me, idxOf(c))
    const faceAt = prof === 'aggressive' ? 10 : prof === 'balanced' ? 6 : 0
    if (opp.life <= faceAt || (prof !== 'defensive' && !pl.hand.some(c => c.type === 'creature')))
      for (const c of burn()) if (c.effect!.target === 'opp' || !opp.bf.some(x => isCr(x) && c.effect!.amount >= tg(x))) cast(g, me, idxOf(c), { kind: 'player', pi: (1 - me) as 0 | 1 })
  }
}

const pw2 = (x: Perm) => pw(x) * (has(x, 'double') ? 2 : 1)
function aiAttack(g: Game): number[] {
  const me = g.active, opp = g.p[1 - me], prof: Profile = g.turn > g.maxTurns / 2 ? 'aggressive' : g.p[me].profile
  const cands = g.p[me].bf.filter(x => canAttack(g, x, me) && pw(x) > 0 && !(x.card.produces?.length && pw(x) <= 1))
  const blockers = opp.bf.filter(x => isCr(x) && !x.tapped)
  const ok = (a: Perm, b: Perm) => {
    const f = fight(a, b)
    if (prof === 'aggressive') return !f.aDies || f.bDies
    if (prof === 'defensive') return !f.aDies
    return !f.aDies || (f.bDies && value(b) >= value(a))
  }
  const safe = cands.filter(a => blockers.filter(b => canBlock(b, a)).every(b => ok(a, b)))
  const through = cands.map(pw2).sort((a, b) => b - a).slice(blockers.length).reduce((s, n) => s + n, 0)
  if (cands.length && through >= opp.life) return cands.map(x => x.uid)
  // commander kill: 21 commander damage within reach
  const cmdr = cands.find(x => x.cmd && !blockers.some(b => canBlock(b, x)))
  if (cmdr && opp.cmdDmg + pw2(cmdr) >= 21) return [...new Set([...safe.map(x => x.uid), cmdr.uid])]
  if (prof === 'aggressive') return safe.map(x => x.uid)
  // race check: keep blockers home when the counter-attack wins the race
  const threat = opp.bf.filter(isCr).reduce((s, x) => s + pw2(x), 0)
  const mine = safe.reduce((s, x) => s + pw2(x), 0)
  const myClock = mine ? Math.ceil(opp.life / mine) : 99, theirClock = threat ? Math.ceil(g.p[me].life / threat) : 99
  const margin = prof === 'defensive' ? 1 : 0
  if (threat && theirClock < myClock + margin) return safe.filter(x => has(x, 'vigilance') || !opp.bf.some(o => isCr(o) && canBlock(x, o))).map(x => x.uid)
  return safe.map(x => x.uid)
}

function aiBlock(g: Game): Record<number, number[]> {
  const di = (1 - g.active) as 0 | 1, me = g.p[di], prof = me.profile
  const atk = g.attackers.map(u => get(g, u)!).filter(Boolean).sort((a, b) => (+!!b.cmd - +!!a.cmd) || pw2(b) - pw2(a))
  const free = me.bf.filter(x => isCr(x) && !x.tapped)
  const used = new Set<number>(); const out: Record<number, number[]> = {}
  const assign = (a: Perm, b: Perm) => { used.add(b.uid); (out[a.uid] ||= []).push(b.uid) }
  const tradeSlack = prof === 'aggressive' ? -1.5 : prof === 'defensive' ? 2 : 0
  for (const a of atk) {
    const opts = free.filter(b => !used.has(b.uid) && canBlock(b, a)).sort((x, y) => value(x) - value(y))
    const good = opts.find(b => { const f = fight(a, b); return f.aDies && !f.bDies })
    const trade = opts.find(b => { const f = fight(a, b); return f.aDies && f.bDies && value(b) <= value(a) + tradeSlack })
    const wall = has(a, 'trample') || prof === 'aggressive' ? undefined : opts.find(b => !fight(a, b).bDies)
    const pick = good || trade || wall
    if (pick) assign(a, pick)
  }
  // double blocks: two blockers that together kill an attacker that would only take one of them
  if (prof !== 'aggressive') for (const a of atk) {
    if (out[a.uid]) continue
    const opts = free.filter(b => !used.has(b.uid) && canBlock(b, a) && !(has(a, 'first') || has(a, 'double')))
    let done = false
    for (let i = 0; i < opts.length && !done; i++) for (let j = i + 1; j < opts.length && !done; j++) {
      const [b1, b2] = [opts[i], opts[j]]
      const kills = has(b1, 'deathtouch') || has(b2, 'deathtouch') || pw2(b1) + pw2(b2) >= tg(a) - a.dmg
      const lethal = (b: Perm) => has(a, 'deathtouch') ? 1 : tg(b) - b.dmg
      const loseBoth = pw(a) >= lethal(b1) + lethal(b2)
      if (kills && !loseBoth && value(a) >= Math.min(value(b1), value(b2))) { assign(a, b1); assign(a, b2); done = true }
    }
  }
  const incoming = () => atk.filter(a => !out[a.uid]).reduce((s, a) => s + pw2(a), 0)
  const cmdIncoming = () => atk.filter(a => a.cmd && !out[a.uid]).reduce((s, a) => s + pw2(a), 0)
  const buffer = prof === 'defensive' ? 5 : 0
  for (const a of atk) {
    if (incoming() < me.life - buffer && me.cmdDmg + cmdIncoming() < 21) break
    if (out[a.uid]) continue
    const b = free.filter(b => !used.has(b.uid) && canBlock(b, a)).sort((x, y) => value(x) - value(y))[0]
    if (b) assign(a, b)
  }
  return out
}

function aiDefTricks(g: Game, di: 0 | 1) {
  const pl = g.p[di]
  for (const c of [...pl.hand]) {
    if (c.type !== 'instant' || !c.effect || !['destroy', 'damage'].includes(c.effect.kind) || c.effect.target === 'own') continue
    if (!canCast(g, di, c)) continue
    const tgts = g.attackers.map(u => get(g, u)!).filter(x => x && (c.effect!.kind === 'destroy' || c.effect!.amount >= tg(x) - x.dmg))
      .sort((a, b) => (+g.blocked.includes(a.uid) - +g.blocked.includes(b.uid)) || value(b) - value(a))
    if (tgts[0] && (tgts[0].cmd || value(tgts[0]) >= (pl.profile === 'aggressive' ? 6 : 4) || !g.blocked.includes(tgts[0].uid))) cast(g, di, pl.hand.indexOf(c), { kind: 'perm', uid: tgts[0].uid })
  }
  const unblocked = g.attackers.filter(u => !g.blocked.includes(u)).reduce((s, u) => { const x = get(g, u); return s + (x ? pw(x) * (has(x, 'double') ? 2 : 1) : 0) }, 0)
  if (unblocked >= pl.life) for (const c of pl.hand.filter(c => c.effect?.kind === 'gain')) if (canCast(g, di, c) && unblocked < pl.life + c.effect!.amount) cast(g, di, pl.hand.indexOf(c))
}

function aiAtkTricks(g: Game, ai: 0 | 1) {
  const pl = g.p[ai], opp = g.p[1 - ai]
  for (const c of pl.hand.filter(c => c.type === 'instant' && c.effect?.kind === 'pump')) {
    if (!canCast(g, ai, c)) continue
    const n = c.effect!.amount
    let target: Perm | undefined
    for (const u of g.blocked) {
      const a = get(g, u); const b = (g.blocks[u] || []).map(x => get(g, x)).filter(Boolean)[0]
      if (!a || !b) continue
      const before = fight(a, b); a.pp += n; a.pt += n; const after = fight(a, b); a.pp -= n; a.pt -= n
      if ((before.aDies && !after.aDies) || (!before.bDies && after.bDies)) { target = a; break }
    }
    if (!target) {
      const unb = g.attackers.filter(u => !g.blocked.includes(u)).map(u => get(g, u)!).filter(Boolean)
      const dmg = unb.reduce((s, x) => s + pw(x), 0)
      if (unb.length && dmg < opp.life && dmg + n >= opp.life) target = unb[0]
    }
    if (target) cast(g, ai, pl.hand.indexOf(c), { kind: 'perm', uid: target.uid })
  }
}

// ---------- batch ----------
export interface CardStat { name: string; drawn: number; won: number }
export interface SimStats { cmdKills: number; cards: CardStat[]; n: number; wins: [number, number]; draws: number; turns: number[]; avgTurns: number; avgLife: number; firstWins: number }
export function simulate(cfg: PlayerCfg[], n: number, seed: number, shuffleOn: boolean, format: Format = 'standard'): SimStats {
  const s: SimStats = { cmdKills: 0, cards: [], n, wins: [0, 0], draws: 0, turns: [], avgTurns: 0, avgLife: 0, firstWins: 0 }
  let lifeSum = 0
  const cs: Record<string, CardStat> = {}
  for (let i = 0; i < n; i++) {
    const starter = (i % 2) as 0 | 1
    const g = newGame(cfg, seed + i * 7919, { shuffle: shuffleOn, starter, silent: true, forceBots: true, format })
    runGame(g)
    for (const name in g.p[0].seen) {
      const st = (cs[name] ||= { name, drawn: 0, won: 0 }); st.drawn++; if (g.winner === 0) st.won++
    }
    const rounds = Math.ceil(g.turn / 2)
    s.turns.push(rounds)
    if (g.winner === 'draw' || g.winner === null) s.draws++
    else { if (g.reason === 'commander') s.cmdKills++; s.wins[g.winner]++; lifeSum += g.p[g.winner].life; if (g.winner === starter) s.firstWins++ }
  }
  s.cards = Object.values(cs).sort((a, b) => b.won / b.drawn - a.won / a.drawn)
  s.avgTurns = s.turns.reduce((a, b) => a + b, 0) / n
  s.avgLife = lifeSum / Math.max(1, s.wins[0] + s.wins[1])
  return s
}
