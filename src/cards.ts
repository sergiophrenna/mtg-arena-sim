export type Color = 'W' | 'U' | 'B' | 'R' | 'G'
export const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G']
export type KW = 'flying' | 'reach' | 'first' | 'double' | 'deathtouch' | 'trample' | 'lifelink' | 'haste' | 'vigilance'
export const KWS: KW[] = ['flying', 'reach', 'first', 'double', 'deathtouch', 'trample', 'lifelink', 'haste', 'vigilance']
export const KW_IT: Record<KW, string> = {
  flying: 'Volare', reach: 'Raggiungere', first: 'Attacco improvviso', double: 'Doppio attacco',
  deathtouch: 'Tocco letale', trample: 'Travolgere', lifelink: 'Legame vitale', haste: 'Rapidità', vigilance: 'Cautela',
}
export type CardType = 'creature' | 'land' | 'instant' | 'sorcery'
export const TYPE_IT: Record<CardType, string> = { creature: 'Creatura', land: 'Terra', instant: 'Istantaneo', sorcery: 'Stregoneria' }
export type EffectKind = 'damage' | 'destroy' | 'pump' | 'gain' | 'draw'
export type TargetKind = 'any' | 'creature' | 'attacker' | 'own' | 'none'
export type Cost = { g: number } & Partial<Record<Color, number>>
export interface Effect { kind: EffectKind; amount: number; target: TargetKind }
export interface CardDef {
  id: string; name: string; type: CardType; cost: Cost
  power?: number; toughness?: number; kw?: KW[]; produces?: Color; effect?: Effect
}
export interface Entry { card: CardDef; n: number }

export const parseCost = (s: string): Cost => {
  const c: Cost = { g: 0 }
  const m = s.toUpperCase().match(/^\d+/)
  if (m) c.g = +m[0]
  for (const ch of s.toUpperCase()) if ((COLORS as string[]).includes(ch)) c[ch as Color] = (c[ch as Color] || 0) + 1
  return c
}
export const costStr = (c: Cost) => (c.g ? String(c.g) : '') + COLORS.map(k => k.repeat(c[k] || 0)).join('')
export const cmc = (c: CardDef) => c.cost.g + COLORS.reduce((s, k) => s + (c.cost[k] || 0), 0)
export const colorsOf = (c: CardDef): Color[] => c.type === 'land' ? (c.produces ? [c.produces] : []) : COLORS.filter(k => c.cost[k])

export const effectText = (c: CardDef) => {
  const e = c.effect
  if (!e) return ''
  const tgt = { any: 'qualsiasi bersaglio', creature: 'creatura bersaglio', attacker: 'creatura attaccante bersaglio', own: 'tua creatura bersaglio', none: '' }[e.target]
  switch (e.kind) {
    case 'damage': return `${e.amount} danni a ${tgt}`
    case 'destroy': return `Distruggi ${tgt}`
    case 'pump': return `+${e.amount}/+${e.amount} a ${tgt} fino a fine turno`
    case 'gain': return `Guadagni ${e.amount} punti vita`
    case 'draw': return `Peschi ${e.amount} carte`
  }
}

const land = (id: string, name: string, produces: Color): CardDef => ({ id, name, type: 'land', cost: { g: 0 }, produces })
const cr = (id: string, name: string, cost: string, p: number, t: number, kw: KW[] = []): CardDef =>
  ({ id, name, type: 'creature', cost: parseCost(cost), power: p, toughness: t, kw })
const sp = (id: string, name: string, type: 'instant' | 'sorcery', cost: string, kind: EffectKind, amount: number, target: TargetKind): CardDef =>
  ({ id, name, type, cost: parseCost(cost), effect: { kind, amount, target } })

export const CARDS: CardDef[] = [
  land('plains', 'Pianura', 'W'), land('island', 'Isola', 'U'), land('swamp', 'Palude', 'B'),
  land('mountain', 'Montagna', 'R'), land('forest', 'Foresta', 'G'),
  cr('goblin', 'Goblin Guida', 'R', 2, 2, ['haste']),
  cr('lancer', 'Lanciere di Keldon', '1R', 2, 1, ['first']),
  cr('hound', 'Mastino Infernale', '2R', 3, 2, ['haste']),
  cr('duelist', 'Duellante delle Ceneri', '1RR', 2, 2, ['double']),
  cr('shivan', 'Drago di Shivan', '4RR', 5, 5, ['flying']),
  sp('bolt', 'Fulmine', 'instant', 'R', 'damage', 3, 'any'),
  sp('shock', 'Scossa', 'instant', 'R', 'damage', 2, 'any'),
  cr('crow', 'Corvo delle Nubi', '1U', 1, 2, ['flying']),
  cr('griffin', 'Grifone Guardiano', '2W', 2, 3, ['flying', 'vigilance']),
  cr('knight', 'Cavaliere Bianco', 'WW', 2, 2, ['first', 'lifelink']),
  cr('sphinx', 'Sfinge Celeste', '3UU', 4, 4, ['flying']),
  cr('angel', 'Angelo di Serra', '3WW', 4, 4, ['flying', 'vigilance']),
  sp('exile', 'Esilio', 'instant', 'W', 'destroy', 0, 'attacker'),
  sp('divination', 'Divinazione', 'sorcery', '2U', 'draw', 2, 'none'),
  sp('heal', 'Guarigione Sacra', 'instant', '1W', 'gain', 4, 'none'),
  cr('viper', 'Vipera Mortale', 'B', 1, 1, ['deathtouch']),
  cr('spider', 'Ragno Gigante', '3G', 2, 4, ['reach']),
  cr('rhino', 'Rinoceronte da Guerra', '2GG', 4, 4, ['trample']),
  cr('vampire', 'Vampiro Sanguinario', '1BB', 2, 2, ['flying', 'lifelink']),
  cr('leviathan', 'Leviatano Putrido', '3BG', 5, 5, ['trample', 'deathtouch']),
  sp('murder', 'Assassinio', 'instant', '1BB', 'destroy', 0, 'creature'),
  sp('growth', 'Crescita Gigante', 'instant', 'G', 'pump', 3, 'own'),
  cr('torvan', 'Torvan, Tiranno di Cenere', '3RR', 5, 4, ['haste', 'trample']),
  cr('elaris', 'Elaris, Custode dei Cieli', '2WU', 3, 4, ['flying', 'vigilance', 'lifelink']),
  cr('morgath', 'Morgath, Re del Marciume', '2BG', 4, 4, ['deathtouch', 'trample']),
]
const C = (id: string) => CARDS.find(c => c.id === id)!
const deck = (list: [string, number][]): Entry[] => list.map(([id, n]) => ({ card: C(id), n }))

export interface Archetype { id: string; name: string; colors: Color[]; blurb: string; deck: Entry[]; commander: string }
export const ARCHETYPES: Archetype[] = [
  { id: 'red', name: 'Mono-Red Aggro', colors: ['R'], blurb: 'Creature con Rapidità e Fulmini in faccia',
    commander: 'torvan',
    deck: deck([['mountain', 9], ['goblin', 3], ['lancer', 3], ['hound', 2], ['duelist', 2], ['shivan', 1], ['bolt', 3], ['shock', 1]]) },
  { id: 'azorius', name: 'Azorius Control', colors: ['W', 'U'], blurb: 'Volanti, Esilio sugli attaccanti, carte extra',
    commander: 'elaris',
    deck: deck([['plains', 5], ['island', 5], ['crow', 3], ['griffin', 2], ['knight', 1], ['sphinx', 1], ['angel', 2], ['exile', 3], ['divination', 1], ['heal', 1]]) },
  { id: 'golgari', name: 'Golgari Midrange', colors: ['B', 'G'], blurb: 'Tocco letale, Travolgere e rimozioni',
    commander: 'morgath',
    deck: deck([['forest', 5], ['swamp', 5], ['viper', 3], ['spider', 2], ['rhino', 2], ['vampire', 2], ['leviathan', 1], ['murder', 2], ['growth', 2]]) },
]

export type Format = 'standard' | 'commander'
export const cardById = (id: string) => CARDS.find(c => c.id === id)
/** Commander version of an archetype: same list doubled (48 cards), the commander in the command zone. */
export const deckFor = (a: Archetype, f: Format): Entry[] => a.deck.map(e => ({ card: e.card, n: f === 'commander' ? e.n * 2 : e.n }))
