/* Reads card text. Recurring wordings become a Plan that effects.ts runs; a line it does not understand whole is left to
   the players, never half applied. Pure: no table here. */
import { type CardDef, type KW, KW_IT } from './cards'
import type { Fx } from './effects'

/** A job without its controller; u: -1 stands for the card itself. */
export type Job = Omit<Fx, 'i'>
export type Ev = 'etb' | 'die' | 'leave' | 'atk' | 'atkAll' | 'blk' | 'hit' | 'up' | 'boc' | 'end' | 'land' | 'gain' | 'death' | 'enter' | 'cast'
export interface Trig { ev: Ev; fx: Job[]; f?: string; other?: boolean; mine?: boolean }
export interface Stat { a: number; b: number; kw: KW[]; on: 'mine' | 'theirs' | 'all' | 'att' | 'self'; f?: string; other?: boolean; atk?: boolean }
export interface PAct { l: string; cost?: string; tap?: boolean; sac?: 'self' | string; life?: number; disc?: boolean; sorc?: boolean; fx: Job[]; s: number }
export interface Plan { trigs: Trig[]; stats: Stat[]; acts: PAct[]; spell?: Job[]; aura?: boolean; plus?: number; full: boolean }

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const N = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)'
const n = (s: string) => NUM[s.toLowerCase()] ?? +s
const KWN: Record<string, KW> = { 'first strike': 'first', 'double strike': 'double' }
const ALLKW = new Set(Object.keys(KW_IT))
/** "flying and haste" -> keywords, or null if one is unknown. */
const kws = (s?: string): KW[] | null => { if (!s) return []; const a = s.replace(/"/g, '').split(/,? and |, /).map(x => KWN[x.trim()] || x.trim()); return a.every(x => ALLKW.has(x)) ? a as KW[] : null }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** Target phrase -> type filter on the type line. */
function kind(s: string): string | null {
  s = s.trim()
  if (s === 'permanent') return '.'
  if (s === 'nonland permanent') return '^(?!.*Land)'
  if (s === 'noncreature permanent') return '^(?!.*Creature)'
  const a = s.split(/,? or |, /); const ok = ['creature', 'artifact', 'enchantment', 'planeswalker', 'land', 'battle']
  return a.every(x => ok.includes(x)) ? a.map(cap).join('|') : null
}
type P = [RegExp, (m: RegExpMatchArray) => Job[] | null]
const side = (s?: string): 'own' | 'opp' | undefined => !s ? undefined : /you control$/.test(s) && !/don't/.test(s) ? 'own' : 'opp'
const T = "target ([a-z, ]+?)( you control| you don't control| an opponent controls)?"
const CTR = (s: string) => new RegExp(`^put ${N} \\+1/\\+1 counters? on ${s}$`)
const PATTERNS: P[] = [
  [new RegExp(`^(?:you )?draw ${N} cards?$`), m => [{ op: 'draw', n: n(m[1]) }]],
  [/^(?:you )?draw (\w+) cards?(?:,)? and (?:you )?lose (\d+) life$/, m => [{ op: 'draw', n: n(m[1]) }, { op: 'lose', n: +m[2] }]],
  [/^you gain (\d+) life$/, m => [{ op: 'gain', n: +m[1] }]],
  [/^you lose (\d+) life$/, m => [{ op: 'lose', n: +m[1] }]],
  [/^each opponent loses (\d+) life(?: and you gain (\d+) life)?$/, m => [{ op: 'drain', n: +m[1], g: +(m[2] || 0) }]],
  [/^target (?:opponent|player) loses (\d+) life(?: and you gain (\d+) life)?$/, m => [{ op: 'drain', n: +m[1], g: +(m[2] || 0), one: true }]],
  [/^(?:~|it) deals (\d+) damage to each opponent$/, m => [{ op: 'drain', n: +m[1] }]],
  [/^(?:~|it) deals (\d+) damage to (any target|target creature|target player|target opponent|target creature or planeswalker|target player or planeswalker|target opponent or planeswalker)$/, m => [{ op: 'hit', m: [...(/any|creature/.test(m[2]) ? [{ k: 'dmg' as const, f: 'Creature', n: +m[1] }] : []), ...(/any|player|opponent/.test(m[2]) ? [{ k: 'face' as const, n: +m[1] }] : [])] }]],
  [/^(?:~|it) deals (\d+) damage to each (creature|other creature)$/, m => [{ op: 'sweep', x: 'dmg', n: +m[1], u: m[2] === 'other creature' ? -1 : undefined }]],
  [/^destroy all (creatures|artifacts|enchantments|planeswalkers|nonland permanents)$/, m => [{ op: 'sweep', x: 'destroy', c: m[1][0] === 'n' ? '^(?!.*Land)' : cap(m[1].slice(0, -1)) }]],
  [/^exile all (creatures|artifacts|enchantments|nonland permanents)$/, m => [{ op: 'sweep', x: 'exile', c: m[1][0] === 'n' ? '^(?!.*Land)' : cap(m[1].slice(0, -1)) }]],
  [new RegExp(`^(destroy|exile|tap|untap) (up to one )?${T}$`), m => { const f = kind(m[3]); return f ? [{ op: 'hit', may: !!m[2], side: side(m[4]), m: [{ k: m[1] as 'destroy', f }] }] : null }],
  [new RegExp(`^return (up to one )?${T} to its owner's hand$`), m => { const f = kind(m[2]); return f ? [{ op: 'hit', may: !!m[1], side: side(m[3]), m: [{ k: 'bounce', f }] }] : null }],
  [new RegExp(`^create ${N} (tapped )?(\\d+)/(\\d+) ([a-z, ]*?)((?:[A-Z][\\w'-]+ ?)+)(artifact |enchantment )?creature tokens?(?: with ([a-z, ]+))?$`), m => { const k = kws(m[8]); return k ? [{ op: 'tok', n: n(m[1]), tok: { name: m[6].trim(), p: +m[3], t: +m[4], kw: k }, x: m[2] ? 'T' : undefined }] : null }],
  [new RegExp(`^create ${N} (tapped )?(Treasure|Food|Clue|Blood) tokens?$`), m => [{ op: 'tok', n: n(m[1]), tok: { name: m[3], p: 0, t: 0, kw: [], art: true }, x: m[2] ? 'T' : undefined }]],
  [/^investigate$/, () => [{ op: 'tok', n: 1, tok: { name: 'Clue', p: 0, t: 0, kw: [], art: true } }]],
  [CTR('(?:~|it)'), m => [{ op: 'counter', n: n(m[1]), u: -1 }]],
  [CTR('each (other )?([A-Z]\\w+ |creature )?(?:creature )?you control'), m => [{ op: 'ctrAll', n: n(m[1]), c: m[3] && m[3] !== 'creature ' ? m[3].trim() : undefined, u: m[2] ? -1 : undefined }]],
  [CTR('(up to one )?(another )?target creature( you control| you don\'t control)?'), m => [{ op: 'ctr', n: n(m[1]), may: !!m[2], side: side(m[4]) }]],
  [/^proliferate$/, () => [{ op: 'prolif' }]],
  [/^return (?:up to one )?target ([a-z, ]+?) card from your graveyard to your hand$/, m => { const f = m[1] === 'instant or sorcery' ? 'Instant|Sorcery' : kind(m[1]); return f ? [{ op: 'regrow', x: f }] : null }],
  [/^return target card from your graveyard to your hand$/, () => [{ op: 'regrow', x: '.' }]],
  [/^return target creature card from your graveyard to the battlefield( tapped)?$/, () => [{ op: 'rean', r: {} }]],
  [/^put target creature card from a graveyard onto the battlefield under your control$/, () => [{ op: 'rean', r: { any: true } }]],
  [/^search your library for (a|up to one|up to two) basic land cards?, (?:reveal (?:it|that card|them|those cards), )?put (?:it|that card|them|those cards) (onto the battlefield tapped|onto the battlefield|into your hand), then shuffle$/, m => Array.from({ length: m[1] === 'up to two' ? 2 : 1 }, () => ({ op: 'tutor', c: '^Basic', x: /hand/.test(m[2]) ? 'hand' : /tapped/.test(m[2]) ? 'bf' : 'bfu' }))],
  [/^search your library for (?:a|an) (card|creature card|artifact card|enchantment card|land card|instant or sorcery card), (?:reveal it, )?put (?:it|that card) into your hand, then shuffle$/, m => [{ op: 'tutor', x: 'hand', c: m[1] === 'card' ? undefined : m[1].startsWith('instant') ? 'Instant|Sorcery' : cap(m[1].slice(0, -5)) }]],
  [/^(scry|surveil) (\d+)$/, m => Array.from({ length: +m[2] }, () => ({ op: 'scry', x: m[1] }))],
  [new RegExp(`^(?:you )?mill ${N} cards?$`), m => [{ op: 'mill', n: n(m[1]) }]],
  [new RegExp(`^(each opponent|target player|target opponent) mills ${N} cards?$`), m => [{ op: 'mill', n: n(m[2]), x: m[1] === 'each opponent' ? 'each' : 'one' }]],
  [new RegExp(`^(each opponent|target player|target opponent) discards ${N} cards?$`), m => [{ op: 'discOpp', n: n(m[2]), x: m[1] === 'each opponent' ? 'each' : 'one' }]],
  [new RegExp(`^discard ${N} cards?$`), m => Array.from({ length: n(m[1]) }, () => ({ op: 'discard' }))],
  [/^(each opponent|each player|target opponent|target player) sacrifices a creature(?: of their choice)?$/, m => [{ op: 'edictAll', x: m[1] === 'each player' ? 'all' : m[1] === 'each opponent' ? 'each' : 'one' }]],
  [/^(target creature|up to one target creature|another target creature|target creature you control|~|it|creatures you control|other creatures you control|all creatures|creatures your opponents control) gets? ([+-]\d+)\/([+-]\d+)(?: and gains? ([a-z, ]+?))? until end of turn$/, m => buff(m[1], +m[2], +m[3], m[4])],
  [/^(target creature|target creature you control|~|it|creatures you control|other creatures you control) gains? ([a-z, ]+?) until end of turn$/, m => buff(m[1], 0, 0, m[2])],
  [/^(?:~|it) deals (\d+) damage to you$/, m => [{ op: 'lose', n: +m[1] }]],
  [/^return (?:~|it) to its owner's hand$/, () => [{ op: 'bounceSelf', u: -1 }]],
  [/^untap (?:~|it)$/, () => [{ op: 'untap', u: -1 }]],
  [/^(?:~|it) can't be blocked this turn$/, () => [{ op: 'unblock', u: -1 }]],
]
function buff(who: string, a: number, b: number, k?: string): Job[] | null {
  const kw = kws(k); if (!kw) return null
  if (who === '~' || who === 'it') return [{ op: 'self', e: [a, b], kw, u: -1 }]
  if (/^(other |all )?creatures/.test(who)) return [{ op: 'buffAll', e: [a, b], kw, u: who.startsWith('other') ? -1 : undefined, x: /opponents/.test(who) ? 'theirs' : who.startsWith('all') ? 'all' : 'mine' }]
  return [{ op: 'pump', e: [a, b], kw, side: /you control/.test(who) ? 'own' : undefined, may: who.startsWith('up to') }]
}
/** A whole effect text, sentence by sentence. Null when any part is unknown. */
export function effect(text: string): Job[] | null {
  const out: Job[] = []
  // "you may pay X. If you do, ..."
  const pay = text.match(/^(?:you|You) may (pay ((?:\{[^}X]+\})+)|discard a card|sacrifice a creature)\. (?:If|When) you do, (.+)$/)
  if (pay) { const r = effect(cap(pay[3])); return r?.length === 1 ? [pay[2] ? { op: 'pay', x: pay[2], may: true, then: r[0] as Fx } : pay[1][0] === 'd' ? { op: 'discard', may: true, then: r[0] as Fx } : { op: 'sac', x: 'Creature', may: true, s: 5, then: r[0] as Fx }] : null }
  for (let s of text.replace(/\.$/, '').split(/\. (?:Then |Activate )?/)) {
    s = s.trim(); if (/^((only )?as a sorcery|it can't be regenerated|they can't be regenerated)$/i.test(s)) continue
    let may = false; if (/^you may /i.test(s)) { may = true; s = s.slice(8) }
    const one = clause(s[0].toLowerCase() + s.slice(1)) ?? (() => { const p = s.split(/, then (?!shuffle)| and (?=you |draw|create|scry|put|each opponent|target)/); if (p.length < 2) return null; const r = p.map(x => clause(x[0].toLowerCase() + x.slice(1))); return r.every(Boolean) ? r.flat() as Job[] : null })()
    if (!one) return null
    if (may) { if (one.length > 1) return null; one[0] = OPTIONAL.has(one[0].op) ? { ...one[0], may: true } : { op: 'maybe', then: one[0] as Fx, may: true } }
    out.push(...one)
  }
  return out.length ? out : null
}
const OPTIONAL = new Set(['hit', 'pump', 'ctr', 'regrow', 'rean', 'tutor', 'discard'])
function clause(s: string): Job[] | null { for (const [re, f] of PATTERNS) { const m = s.match(re); if (m) return f(m) } return null }

const SUB = '([A-Z][a-z]+)'
const EVENTS: [RegExp, (m: RegExpMatchArray) => Omit<Trig, 'fx'>[]][] = [
  [/^When(?:ever)? ~ enters or attacks, /, () => [{ ev: 'etb' }, { ev: 'atk' }]], [/^When(?:ever)? ~ enters or dies, /, () => [{ ev: 'etb' }, { ev: 'die' }]],
  [/^When(?:ever)? ~ enters, /, () => [{ ev: 'etb' }]], [/^When(?:ever)? ~ (?:dies|is put into a graveyard from the battlefield), /, () => [{ ev: 'die' }]], [/^When(?:ever)? ~ leaves the battlefield, /, () => [{ ev: 'leave' }]],
  [/^Whenever ~ attacks, /, () => [{ ev: 'atk' }]], [/^Whenever ~ attacks or blocks, /, () => [{ ev: 'atk' }, { ev: 'blk' }]], [/^Whenever ~ blocks, /, () => [{ ev: 'blk' }]],
  [/^Whenever ~ deals combat damage to (?:a player|an opponent), /, () => [{ ev: 'hit' }]], [/^Whenever you attack, /, () => [{ ev: 'atkAll' }]],
  [/^At the beginning of your upkeep, /, () => [{ ev: 'up' }]], [/^At the beginning of your end step, /, () => [{ ev: 'end' }]], [/^At the beginning of combat on your turn, /, () => [{ ev: 'boc' }]],
  [/^Whenever a land you control enters, /, () => [{ ev: 'land' }]], [/^Whenever you gain life, /, () => [{ ev: 'gain' }]],
  [/^Whenever a creature dies, /, () => [{ ev: 'death' }]], [/^Whenever another creature dies, /, () => [{ ev: 'death', other: true }]], [/^Whenever ~ or another creature dies, /, () => [{ ev: 'death' }]],
  [/^Whenever (a|another) creature you control dies, /, m => [{ ev: 'death', mine: true, other: m[1] === 'another' }]], [/^Whenever ~ or another creature you control dies, /, () => [{ ev: 'death', mine: true }]],
  [new RegExp(`^Whenever (?:~ or )?(another|a|an) (nontoken )?(creature|${SUB}) you control enters, `), m => m[2] ? [] : [{ ev: 'enter', f: m[4] || 'Creature' }]],
  [/^Whenever you cast (?:a|an) (creature |noncreature |instant or sorcery |artifact |enchantment )?spell, /, m => [{ ev: 'cast', f: !m[1] ? '.' : m[1] === 'noncreature ' ? '^(?!.*Creature)' : m[1].startsWith('instant') ? 'Instant|Sorcery' : cap(m[1].trim()) }]],
]
const LORD = new RegExp(`^(Other |Attacking )?(?:(creatures|Creatures)|${SUB}s?(?: creatures)?) (you control|your opponents control)(?: get ([+-]\\d+)/([+-]\\d+))?(?: and)?(?: have ([a-z, ]+))?$`)
const ATT = /^(?:Equipped|Enchanted) creature(?: gets ([+-]\d+)\/([+-]\d+))?(?: and)?(?: has ([a-z, ]+))?$/
const KEYLINE = /^(?:(?:flying|reach|first strike|double strike|deathtouch|trample|lifelink|haste|vigilance|flash|menace|defender|hexproof|shroud|ward \{\d+\}|indestructible|prowess|infect|undying|persist|fear|intimidate|shadow|horsemanship|skulk)(?:, |$))+$/i
const SCORE: Record<string, number> = { draw: 5, tok: 5, drain: 5, hit: 4, ctr: 3, ctrAll: 5, gain: 1.2, scry: 0.5, tutor: 6, regrow: 3, rean: 7, mill: 0.5, prolif: 2, edictAll: 5, discOpp: 4, counter: 3 }

const done = new WeakMap<CardDef, Plan>()
export function compile(c: CardDef): Plan {
  let p = done.get(c); if (p) return p
  p = { trigs: [], stats: [], acts: [], full: true }; done.set(c, p)
  const front = c.name.split(' // ')[0], short = front.split(/,| of | the /)[0], spell = c.type === 'instant' || c.type === 'sorcery'
  let o = c.oracle.replace(/\([^)]*\)/g, '')
  for (const x of [front, short]) if (x.length > 2) o = o.split(x).join('~')
  o = o.replace(/\b[Tt]his (creature|artifact|enchantment|land|permanent|Equipment|Aura|Vehicle|spell)\b/g, '~').replace(/\bunder its owner's control\b/g, '')
  const lines = o.split('\n').map(l => l.trim().replace(/ +/g, ' ').replace(/^[A-Z][\w' ]{2,28} — (?=When|At the|\{)/, '')).filter(Boolean)
  // modal spells and triggers: "Choose one —" followed by bullets
  for (let k = 0; k < lines.length; k++) if (/(?:choose one|choose one or both|choose one or more) —$/i.test(lines[k])) {
    const head = lines[k].replace(/(?:C|c)hoose one(?: or both| or more)? —$/, ''), more = /or (both|more) —$/.test(lines[k]), b: string[] = []
    while (lines[k + 1]?.startsWith('•')) b.push(lines.splice(k + 1, 1)[0].slice(1).trim())
    const modes = b.map(x => ({ l: x.replace(/~/g, short), fx: effect(x) as Fx[] | null }))
    if (modes.every(m => m.fx)) lines[k] = head + '@' + JSON.stringify({ op: 'choose', modes, more } as Job)
  }
  const eff = (s: string): Job[] | null => s[0] === '@' ? [JSON.parse(s.slice(1))] : effect(s)
  if (spell) {
    const all: Job[] = []
    let ok = true
    for (const l of lines) {
      if (/^~ can't be countered\.$/.test(l)) continue
      if (/^(Flashback|Cycling|Basic landcycling)\b/.test(l)) { p.full = false; continue }   // extra ways to use it: by hand
      const e = eff(l); if (!e) { ok = p.full = false; break } all.push(...e)
    }
    if (ok && all.length) p.spell = all
    return p
  }
  for (const l of lines) {
    if (KEYLINE.test(l) || /^~ enters tapped( unless[^.]*)?\.$/.test(l) || /^~ (can't block|can't be blocked|attacks each combat if able)\.$/.test(l) || (c.produces?.length && /^\{T\}: Add [^.]*\.$/.test(l)) || /^Enchant creature( you control)?$/.test(l) || /^~ can't be countered\.$/.test(l) || (c.type === 'land' && /enters, you gain \d+ life/.test(l))) { if (/^Enchant creature/.test(l)) p.aura = true; continue }
    const wc = l.match(new RegExp(`^~ enters with ${N} \\+1/\\+1 counters? on it\\.$`)); if (wc) { p.plus = n(wc[1]); continue }
    const ev = EVENTS.find(([re]) => re.test(l))
    if (ev) { const m = l.match(ev[0])!, fx = eff(l.slice(m[0].length)), es = ev[1](m); if (fx && es.length) { for (const e of es) p.trigs.push({ ...e, fx }); continue } p.full = false; continue }
    const L = l.replace(/\.$/, ''), lord = L.match(LORD), att = L.match(ATT)
    if (lord && (lord[5] || lord[7])) { const k = kws(lord[7]); if (k) { p.stats.push({ a: +(lord[5] || 0), b: +(lord[6] || 0), kw: k, on: lord[4] === 'you control' ? 'mine' : 'theirs', f: lord[3], other: lord[1] === 'Other ', atk: lord[1] === 'Attacking ' }); continue } }
    if (att && (att[1] || att[3])) { const k = kws(att[3]); if (k) { p.stats.push({ a: +(att[1] || 0), b: +(att[2] || 0), kw: k, on: 'att' }); continue } }
    const eq = L.match(/^Equip ((?:\{[^}]+\})+)$/); if (eq) { p.acts.push({ l: 'Equipaggia', cost: eq[1], sorc: true, fx: [{ op: 'attach', u: -1 }], s: 3 }); continue }
    const ab = l.match(/^((?:\{[^}]+\}|[^:"]){1,90}): (.+)$/)
    if (ab) {
      const a: PAct = { l: '', fx: [], s: 0 }; let ok = true, mana = ''
      for (const x of ab[1].split(', ')) {
        if (x === '{T}') a.tap = true; else if (/^(\{[^}]+\})+$/.test(x) && !/X|Q/.test(x)) mana += x; else if (x === 'Sacrifice ~') a.sac = 'self'
        else if (/^Sacrifice (a|another) creature$/.test(x)) a.sac = 'Creature'; else if (/^Pay (\d+) life$/.test(x)) a.life = +x.match(/\d+/)![0]; else if (x === 'Discard a card') a.disc = true; else ok = false
      }
      const body = ab[2], fx = ok ? eff(body.replace(/ Activate (only )?as a sorcery\.?$/, '')) : null
      if (fx) {
        a.fx = fx; a.l = body.replace(/~/g, short).replace(/\.$/, ''); a.sorc = /as a sorcery/.test(body); if (mana) a.cost = mana
        a.s = fx.reduce((v, f) => v + (SCORE[f.op] || 0), 0) - (a.sac === 'self' ? 2.5 : a.sac ? 6 : 0) - (a.life || 0) - (a.disc ? 2 : 0)
        if (!a.tap && !a.cost && !a.sac) a.s = 0      // free and repeatable: left to people
        p.acts.push(a); continue
      }
    }
    p.full = false
  }
  return p
}
