/* Card database: every Magic card from Scryfall (public/cards.js, built by data/build_db.py). */
export type Color = 'W' | 'U' | 'B' | 'R' | 'G'
export type Mana = Color | 'C'
export const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G']
export type KW = 'flying' | 'reach' | 'first' | 'double' | 'deathtouch' | 'trample' | 'lifelink' | 'haste' | 'vigilance'
  | 'flash' | 'menace' | 'defender' | 'hexproof' | 'shroud' | 'ward' | 'indestructible' | 'prowess' | 'infect' | 'undying' | 'persist' | 'fear' | 'intimidate' | 'shadow' | 'horsemanship' | 'skulk' | 'unblockable' | 'noblock' | 'mustattack'
export const KWS: KW[] = ['flying', 'reach', 'first', 'double', 'deathtouch', 'trample', 'lifelink', 'haste', 'vigilance',
  'flash', 'menace', 'defender', 'hexproof', 'shroud', 'ward', 'indestructible', 'prowess', 'infect', 'undying', 'persist', 'fear', 'intimidate', 'shadow', 'horsemanship', 'skulk', 'unblockable', 'noblock', 'mustattack']
export const KW_IT: Record<KW, string> = {
  flying: 'Volare', reach: 'Raggiungere', first: 'Attacco improvviso', double: 'Doppio attacco',
  deathtouch: 'Tocco letale', trample: 'Travolgere', lifelink: 'Legame vitale', haste: 'Rapidità', vigilance: 'Cautela',
  flash: 'Lampo', menace: 'Minacciare', defender: 'Difensore', hexproof: 'Anti-malocchio', shroud: 'Velo', ward: 'Egida', indestructible: 'Indistruttibile', prowess: 'Prodezza', infect: 'Infettare', undying: 'Immortale', persist: 'Persistere', fear: 'Paura', intimidate: 'Intimidire', shadow: 'Ombra', horsemanship: 'Cavalcare', skulk: 'Sgusciare', unblockable: 'Non può essere bloccata', noblock: 'Non può bloccare', mustattack: 'Attacca ogni turno se può',
}
export type CardType = 'creature' | 'land' | 'instant' | 'sorcery' | 'other'
export const TYPE_IT: Record<CardType, string> = { creature: 'Creatura', land: 'Terra', instant: 'Istantaneo', sorcery: 'Stregoneria', other: 'Permanente' }
export type EffectKind = 'damage' | 'destroy' | 'pump' | 'gain' | 'draw'
export type TargetKind = 'any' | 'creature' | 'attacker' | 'own' | 'opp' | 'none'
/** g: generic; W..G: colored pips; h: hybrid pips, each the colors that can pay it ("WU") */
export type Cost = { g: number; h?: string[] } & Partial<Record<Color, number>>
export interface Effect { kind: EffectKind; amount: number; target: TargetKind }
/** sim: 0 fully simulated, 1 partly (some text ignored), 2 not simulated */
export interface CardDef {
  id: string; name: string; type: CardType; cost: Cost; costText: string
  power?: number; toughness?: number; kw?: KW[]; produces?: Mana[]; effect?: Effect
  ci: Color[]; legal: boolean; canCmd: boolean; pdh: boolean; pdhCmd: boolean; sim: 0 | 1 | 2; typeLine: string; oracle: string
}
export interface Entry { card: CardDef; n: number }
export type Format = 'standard' | 'commander'

export const parseCost = (s: string): Cost => {
  const c: Cost = { g: 0 }
  for (const m of s.matchAll(/\{([^}]+)\}/g)) {
    const t = m[1].toUpperCase()
    if (/^\d+$/.test(t)) c.g += +t
    else if ((COLORS as string[]).includes(t)) c[t as Color] = (c[t as Color] || 0) + 1
    else if (/^[WUBRG]\/P$/.test(t)) c[t[0] as Color] = (c[t[0] as Color] || 0) + 1
    else if (/^2\/[WUBRG]$/.test(t)) c[t[2] as Color] = (c[t[2] as Color] || 0) + 1
    else if (/^[WUBRG]\/[WUBRG]$/.test(t)) (c.h ||= []).push(t[0] + t[2])
    else if (t === 'C' || t === 'S') c.g += 1
  }
  return c
}
export const costStr = (c: Cost) => (c.g ? String(c.g) : '') + (c.h || []).map(h => `{${h[0]}/${h[1]}}`).join('') + COLORS.map(k => k.repeat(c[k] || 0)).join('')
export const cmc = (c: CardDef) => c.cost.g + (c.cost.h?.length || 0) + COLORS.reduce((s, k) => s + (c.cost[k] || 0), 0)
export const colorsOf = (c: CardDef): Color[] => c.type === 'land' ? (c.produces || []).filter((x): x is Color => x !== 'C') : c.ci

export const effectText = (c: CardDef) => {
  const e = c.effect
  if (!e) return ''
  const tgt = { any: 'qualsiasi bersaglio', creature: 'creatura bersaglio', attacker: 'creatura attaccante bersaglio', own: 'creatura bersaglio', opp: 'l’avversario', none: '' }[e.target]
  switch (e.kind) {
    case 'damage': return `${e.amount} danni a ${tgt}`
    case 'destroy': return `Distruggi/esilia ${tgt}`
    case 'pump': return `+${e.amount}/+${e.amount} a ${tgt} fino a fine turno`
    case 'gain': return `Guadagni ${e.amount} punti vita`
    case 'draw': return `Peschi ${e.amount} carte`
  }
}
export const SIM_IT = ['Simulata', 'Simulata in parte', 'Non simulata'] as const

/* ---------- database ---------- */
type Row = [string, string, string, number | null, number | null, number, [EffectKind, number, TargetKind] | null, string, number, string, 0 | 1 | 2, string, string]
declare global { interface Window { MTG_DB?: { meta: { fetched: string; count: number }; cards: Row[] } } }
const T: Record<string, CardType> = { c: 'creature', l: 'land', i: 'instant', s: 'sorcery', o: 'other' }
export let CARDS: CardDef[] = []
export let DB_META = { fetched: '', count: 0 }
const byKey = new Map<string, CardDef>()
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").trim()
const exact = new Map<string, CardDef>()   // raw name -> card: skips the accent folding, which dominates simulated games
const lookup = (name: string) => byKey.get(norm(name)) || byKey.get(norm(name.split(' // ')[0])) || byKey.get(norm(name.split('/')[0]))
export const findCard = (name: string) => { let c = exact.get(name); if (!c) { c = lookup(name); if (c) exact.set(name, c) } return c }
/** Make cards available without the whole database (used by the bot's worker). */
export function registerCards(cs: CardDef[]) { for (const c of cs) { byKey.set(norm(c.name), c); exact.set(c.name, c) } }
export const cardById = findCard

/** Keywords beyond the nine stored in the database, read from the lines of the card text. */
const LINE: Record<string, KW> = { 'this creature can\'t be blocked': 'unblockable', 'this creature can\'t block': 'noblock', 'this creature attacks each combat if able': 'mustattack' }
const MORE = new Set<string>(KWS.slice(9))
function moreKw(oracle: string): KW[] {
  const out: KW[] = []
  for (const l of oracle.split('\n')) {
    const s = l.replace(/\([^)]*\)/g, '').trim().replace(/\.$/, '').toLowerCase()
    if (LINE[s]) { out.push(LINE[s]); continue }
    if (s.length > 90) continue
    const ws = s.split(/[,;] /).map(w => w.startsWith('ward') ? 'ward' : w)
    for (const w of ws) if (MORE.has(w)) out.push(w as KW)
  }
  return out
}
/** Removal the importer did not recognise. */
const PATCH: Record<string, [EffectKind, number, TargetKind]> = { 'Bleed Dry': ['destroy', 0, 'creature'] }
function fromRow(r: Row): CardDef {
  const [name, cost, t, p, tt, mask, eff0, ci, flags, prod, sim, typeLine, oracle] = r, eff = eff0 || PATCH[name]
  return {
    id: name, name, type: T[t], cost: parseCost(cost), costText: cost, typeLine, oracle,
    ...(t === 'c' ? { power: p ?? 0, toughness: tt ?? 1 } : {}),
    kw: [...KWS.slice(0, 9).filter((_, i) => mask & (1 << i)), ...moreKw(oracle)],
    ...(prod ? { produces: [...prod] as Mana[] } : {}),
    ...(eff ? { effect: { kind: eff[0], amount: eff[1], target: eff[2] } } : {}),
    ci: [...ci] as Color[], legal: !!(flags & 1), canCmd: !!(flags & 2), pdh: !!(flags & 4), pdhCmd: !!(flags & 8), sim,
  }
}
export function loadDB(): Promise<void> {
  return new Promise(res => {
    const go = () => {
      const db = window.MTG_DB!
      CARDS = db.cards.map(fromRow)
      DB_META = db.meta
      for (const c of CARDS) { byKey.set(norm(c.name), c); if (c.name.includes(' // ')) { const f = norm(c.name.split(' // ')[0]); if (!byKey.has(f)) byKey.set(f, c) } }
      ARCHETYPES.splice(0, ARCHETYPES.length, ...buildArchetypes())
      res()
    }
    if (window.MTG_DB) go(); else window.addEventListener('mtgdb', go, { once: true })
  })
}
export function searchCards(q: string, o: { commander?: boolean | 'edh' | 'pdh'; limit?: number } = {}) {
  const k = norm(q); if (!k) return []
  const out: CardDef[] = []
  for (const c of CARDS) {
    if (o.commander === 'pdh' ? !c.pdhCmd : o.commander && !c.canCmd && !/Background/.test(c.typeLine)) continue
    const n = norm(c.name)
    if (n.includes(k)) { out.push(c); if (out.length >= 400) break }
  }
  return out.sort((a, b) => +!norm(a.name).startsWith(k) - +!norm(b.name).startsWith(k) || a.sim - b.sim || a.name.length - b.name.length).slice(0, o.limit ?? 30)
}

/* ---------- archetypes (60 cards, real lists) ---------- */
export interface Archetype { id: string; name: string; colors: Color[]; blurb: string; deck: Entry[]; commander: string }
export const ARCHETYPES: Archetype[] = []
const LISTS: { id: string; name: string; colors: Color[]; blurb: string; commander: string; list: [string, number][] }[] = [
  { id: 'red', name: 'Mono-Red Aggro', colors: ['R'], blurb: 'Rapidità e burn in faccia', commander: 'Rorix Bladewing',
    list: [['Mountain', 20], ['Goblin Guide', 4], ['Monastery Swiftspear', 4], ['Raging Goblin', 4], ['Valley Dasher', 4], ['Ash Zealot', 4], ['Lightning Bolt', 4], ['Shock', 4], ['Lava Spike', 4], ['Searing Spear', 4], ['Lightning Strike', 4]] },
  { id: 'azorius', name: 'Azorius Fliers', colors: ['W', 'U'], blurb: 'Volanti, rimozioni e carte extra', commander: 'Brago, King Eternal',
    list: [['Plains', 11], ['Island', 11], ['Glacial Fortress', 2], ["Healer's Hawk", 4], ['Suntail Hawk', 4], ['Wind Drake', 4], ['Aven Sentry', 4], ['Skyspear Cavalry', 4], ['Serra Angel', 4], ['Air Elemental', 4], ['Swords to Plowshares', 4], ['Divination', 4]] },
  { id: 'golgari', name: 'Golgari Midrange', colors: ['B', 'G'], blurb: 'Tocco letale, creature grosse e rimozioni', commander: 'Glissa, the Traitor',
    list: [['Forest', 11], ['Swamp', 11], ['Llanowar Elves', 4], ['Typhoid Rats', 4], ['Sedge Scorpion', 4], ['Kalonian Tusker', 4], ['Vampire Nighthawk', 4], ['Giant Spider', 2], ['Leatherback Baloth', 4], ['Craw Wurm', 2], ['Murder', 4], ['Doom Blade', 2], ['Giant Growth', 4]] },
]
function buildArchetypes(): Archetype[] {
  return LISTS.map(a => ({ ...a, deck: a.list.filter(([, n]) => n > 0).map(([nm, n]) => ({ card: findCard(nm)!, n })).filter(e => e.card) }))
}

const BASIC: Record<Color, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' }
/** Commander deck: 99 singleton cards in the commander's color identity, chosen among the best simulated cards. */
export function commanderDeck(cmdr: CardDef, fmt: 'edh' | 'pdh' = 'edh'): Entry[] {
  const ci = new Set(cmdr.ci)
  const ok = (c: CardDef) => (fmt === 'pdh' ? c.pdh : c.legal) && c.name !== cmdr.name && c.ci.every(x => ci.has(x)) && c.sim === 0
  const pool = CARDS.filter(ok)
  const kwN = (c: CardDef) => (c.kw?.length || 0)
  const score = (c: CardDef) => ((c.power ?? 0) + (c.toughness ?? 0) + kwN(c) * 1.6 + (c.produces ? 2 : 0)) / Math.max(1, cmc(c))
  const pick: CardDef[] = []
  const take = (list: CardDef[], n: number) => { for (const c of list) { if (n <= 0) break; if (!pick.includes(c)) { pick.push(c); n-- } } }
  const cr = pool.filter(c => c.type === 'creature')
  const curve: [number, number][] = [[1, 6], [2, 9], [3, 9], [4, 7], [5, 5], [6, 4]]
  for (const [m, n] of curve) take(cr.filter(c => (m === 6 ? cmc(c) >= 6 && cmc(c) <= 8 : cmc(c) === m)).sort((a, b) => score(b) - score(a)), n)
  const sp = pool.filter(c => c.effect)
  const byCost = (a: CardDef, b: CardDef) => cmc(a) - cmc(b) || b.effect!.amount - a.effect!.amount
  take(sp.filter(c => c.effect!.kind === 'destroy').sort(byCost), 6)
  take(sp.filter(c => c.effect!.kind === 'damage' && c.effect!.target !== 'opp').sort((a, b) => b.effect!.amount / Math.max(1, cmc(b)) - a.effect!.amount / Math.max(1, cmc(a))), 5)
  take(sp.filter(c => c.effect!.kind === 'draw').sort((a, b) => b.effect!.amount - a.effect!.amount || cmc(a) - cmc(b)), 4)
  take(sp.filter(c => c.effect!.kind === 'pump').sort((a, b) => b.effect!.amount / Math.max(1, cmc(b)) - a.effect!.amount / Math.max(1, cmc(a))), 3)
  take(pool.filter(c => c.type === 'other' && c.produces).sort((a, b) => cmc(a) - cmc(b)), 5)
  take(pool.filter(c => c.type === 'land' && c.produces && c.produces.length > 1 && c.produces.length <= 3 && !c.typeLine.startsWith('Basic')), ci.size > 1 ? 8 : 0)
  take(cr.sort((a, b) => score(b) - score(a)), 62 + pick.filter(c => c.type === 'land').length - pick.length)
  const out: Entry[] = pick.map(card => ({ card, n: 1 }))
  const lands = 99 - out.length
  const cols = cmdr.ci.length ? cmdr.ci : []
  if (!cols.length) out.push({ card: findCard('Wastes')!, n: lands })
  else {
    const pips = (k: Color) => pick.reduce((s, c) => s + (c.cost[k] || 0), 0) + 1
    const tot = cols.reduce((s, k) => s + pips(k), 0)
    let left = lands
    cols.forEach((k, i) => { const n = i === cols.length - 1 ? left : Math.round(lands * pips(k) / tot); left -= n; if (n > 0) out.push({ card: findCard(BASIC[k])!, n }) })
  }
  return out
}
export const deckFor = (a: Archetype, f: Format): Entry[] => f === 'commander' ? commanderDeck(findCard(a.commander)!) : a.deck.map(e => ({ ...e }))

/** Outside the artifact viewer (GitHub, local file) a missing name can be fetched live from Scryfall. */
export async function fetchCardOnline(name: string): Promise<CardDef | null> {
  try {
    const r = await fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(name))
    if (!r.ok) return null
    const j = await r.json()
    const f = j.card_faces && !j.mana_cost ? j.card_faces[0] : j
    const tl: string = f.type_line || j.type_line || ''
    const type: CardType = /Creature/.test(tl) ? 'creature' : /Land/.test(tl) ? 'land' : /Instant/.test(tl) ? 'instant' : /Sorcery/.test(tl) ? 'sorcery' : 'other'
    const kw = KWS.filter(k => (j.keywords || []).map((x: string) => x.toLowerCase()).includes({ first: 'first strike', double: 'double strike' }[k as 'first'] || k))
    const c: CardDef = {
      id: j.name, name: j.name, type, cost: parseCost(f.mana_cost || ''), costText: f.mana_cost || '', typeLine: tl, oracle: f.oracle_text || '',
      ...(type === 'creature' ? { power: +f.power || 0, toughness: +f.toughness || 1, kw } : {}),
      ...(j.produced_mana ? { produces: j.produced_mana as Mana[] } : {}),
      ci: j.color_identity || [], legal: j.legalities?.commander === 'legal', canCmd: /Legendary.*Creature/.test(tl), pdh: j.legalities?.paupercommander === 'legal', pdhCmd: false, sim: 1,
    }
    CARDS.push(c); byKey.set(norm(c.name), c)
    return c
  } catch { return null }
}
