/* Card effects and the stack. Spells, triggers and abilities become items on t.stack; when everyone has passed the top
   one resolves: its small serializable jobs (Fx) go to t.q and flush() runs them in order. On the table being played
   (t.live) the stack advances one step per tick(), so that the interface can show it; imagined games run it through.
   A job that needs a decision asks the human who owes it (t.ask) or picks the best-scored option for a bot.
   SCRIPTS covers the preconstructed decks' commanders and the Edgar Markov vampire deck; every other simple spell
   (destroy, damage, draw, life, pump) goes through spellOps. */
import { type CardDef, type KW, cmc, parseCost } from './cards'
import { type Plan, type PAct, type Job, compile } from './compile'
import {
  type Table, type Perm, type PhaseT, card, def, isCreature, isLand, pw, tg, has, pname, newPerm, findPerm, leave, killAll, draw, log, pay, canPay, createToken,
  checkLoss, isRemoval, opponents, creatures, value, legalTarget, shuffle, manaTotal, castFromHand, isCounter, worthCounter,
} from './table'

type Mode = { k: 'destroy' | 'exile' | 'dmg' | 'shrink' | 'face' | 'bounce' | 'tap' | 'untap'; f?: string; n?: number }
type Rean = { f?: string; any?: boolean; atk?: number; plus?: number; aura?: number; exi?: boolean; nl?: boolean; sub?: string }
/** op: key of OPS; i: controller; u: source permanent; by: seat that chooses, if not the controller */
export interface Fx { op: string; i: number; n?: number; g?: number; u?: number; by?: number; c?: string; may?: boolean; one?: boolean; pick?: string; s?: number; m?: Mode[]; r?: Rean; x?: string; left?: string[]; then?: Fx; e?: [number, number]; kw?: KW[]; side?: 'own' | 'opp'; tok?: { name: string; p: number; t: number; kw: KW[]; art?: boolean }; modes?: { l: string; fx: Fx[] }[]; more?: boolean }
interface Opt { k: string; l: string; s: number }
interface Op { text?: string; opts?: (t: Table, f: Fx) => Opt[]; run: (t: Table, f: Fx, k: string) => void }
interface Act { l: string; cost?: string; tap?: boolean; sorc?: boolean; ok?: (t: Table, p: Perm, i: number) => boolean; run: (t: Table, p: Perm, i: number) => void; ai?: (t: Table, p: Perm, i: number) => number }
type H<A extends unknown[] = []> = (t: Table, p: Perm, i: number, ...a: A) => void
interface Script {
  spell?: (t: Table, i: number) => void; need?: (t: Table, i: number) => boolean; good?: (t: Table, i: number) => boolean
  etb?: H; enter?: H<[Perm]>; death?: H<[Perm, number]>; die?: H; leave?: H
  atk?: H; atkAll?: H<[Perm[]]>; blk?: H; hit?: H; hitAny?: H<[Perm]>; cast?: H<[CardDef, number]>; castZone?: (t: Table, i: number, c: CardDef) => void
  gain?: H<[number]>; oppLose?: H<[number]>; selfLose?: H; up?: H; boc?: H; end?: H
  stat?: (t: Table, p: Perm, i: number, q: Perm, j: number) => [number, number, KW[]?] | null
  acts?: Act[]
}

/* ---------- helpers ---------- */
let sink: Fx[] | null = null   // collects the jobs of a trigger or spell; null: they belong to what is resolving now
const Q = (t: Table, i: number, op: string, x: Partial<Fx> = {}) => { (sink || (t.q ||= [])).push({ op, i, ...x }) }
/** The jobs f queues, without running them. */
function collect(f: () => void) { const was = sink, box: Fx[] = []; sink = box; try { f() } finally { sink = was } return box }
export interface Item { id: number; i: number; kind: 'spell' | 'trig' | 'abil'; name: string; label?: string; fx: Fx[]; n: number; ok: number[]; cmd?: number; u?: number }
/** Run a trigger's script; whatever it queues waits to go on the stack. */
function fire(t: Table, p: Perm | string, i: number, f: (() => void) | undefined) {
  if (!f) return
  const fx = collect(f); if (!fx.length) return
  const name = typeof p === 'string' ? p : pname(p), key = JSON.stringify(fx), last = t.tr?.at(-1)
  if (last && last.name === name && last.i === i && JSON.stringify(last.fx) === key) last.n++
  else (t.tr ||= []).push({ id: t.uid++, i, kind: 'trig', name, fx, n: 1, ok: [], u: typeof p === 'string' ? undefined : p.uid })
}
const stamp = (t: Table) => t.turn * 10 + t.active
const typeOf = (p: Perm) => p.tf ? (p.tf.cr ? 'Creature Vampire' : 'Artifact') : (p.token ? (p.token.art ? 'Artifact ' : 'Creature ') + p.token.name : def(p)?.typeLine || '') + (p.sub ? ' ' + p.sub : '')
const is = (p: Perm, f: string) => new RegExp(f).test(typeOf(p))
const isV = (p: Perm) => isCreature(p) && is(p, 'Vampire')
const vamps = (t: Table, i: number) => t.seats[i].bf.filter(isV)
const bloods = (t: Table, i: number) => t.seats[i].bf.filter(p => p.token?.name === 'Blood' && !isCreature(p))
const worth = (p: Perm) => isCreature(p) ? value(p) : isLand(p) ? 1.8 : p.token ? 0.8 : 1.5 + cmc(def(p)!) * 0.8
const cheapest = (ps: Perm[]) => [...ps].sort((a, b) => worth(a) - worth(b))
const plus = (p: Perm, n = 1) => { p.p1 += n }
const eot = (p: Perm, a: number, b: number, kw: KW[] = []) => { p.e = [(p.e?.[0] || 0) + a, (p.e?.[1] || 0) + b]; if (kw.length) p.ek = [...(p.ek || []), ...kw] }
const V = (kw: KW[] = [], p = 1, q = 1) => ({ name: 'Vampire', p, t: q, kw })
const payoff = (t: Table, i: number) => t.seats[i].bf.some(p => ['Blood Artist', 'Cruel Celebrant'].includes(p.name))
const oncePerTurn = (t: Table, p: Perm) => p.used !== stamp(t) && (p.used = stamp(t), true)
const flip = (t: Table, p: Perm, name: string, a: number, b: number, kw: KW[], cr = true) => { log(t, null, 'info', `${pname(p)} si trasforma in ${name}.`); p.tf = { name, p: a, t: b, kw, cr }; recalc(t) }
export function discard(t: Table, i: number, k: number) {
  const s = t.seats[i], [n] = s.hand.splice(k, 1); if (!n) return
  s.gy.push(n); log(t, i, 'zone', `${s.name} scarta ${n}.`)
  if (n === "Edgar's Awakening") Q(t, i, 'pay', { x: '{B}', may: true, then: { op: 'regrow', i, x: 'Creature' } })
}
const blood = (t: Table, i: number, n = 1) => {
  createToken(t, i, { name: 'Blood', p: 0, t: 0, kw: [], art: true }, n)
  if (bloods(t, i).length >= 5) for (const p of t.seats[i].bf) if (p.name.startsWith('Voldaren Bloodcaster') && !p.tf) flip(t, p, 'Bloodbat Summoner', 3, 3, ['flying'])
}
const sacThen = (t: Table, i: number, x: string, then: Fx, u?: number) => Q(t, i, 'sac', { x, then, u })

/* ---------- life ---------- */
export function gain(t: Table, i: number, n: number, mute = false) {
  const s = t.seats[i]; if (n <= 0 || s.lost) return
  s.life += n; s.gl = (s.gl || 0) + n
  if (!mute) log(t, i, 'life', `${s.name} guadagna ${n} PV (${s.life}).`)
  for (const p of s.bf) { const f = scriptOf(p)?.gain; if (f) fire(t, p, i, () => f(t, p, i, n)) }
}
export function lose(t: Table, i: number, n: number, mute = false) {
  const s = t.seats[i]; if (n <= 0 || s.lost) return
  if (t.active !== i) for (const p of t.seats[t.active].bf) if (p.name === 'Bloodletter of Aclazotz') n *= 2
  s.life -= n; s.ll = (s.ll || 0) + n
  if (!mute) log(t, i, 'life', `${s.name} perde ${n} PV (${s.life}).`)
  t.seats.forEach((o, j) => { for (const p of o.bf) { const z = scriptOf(p), f = j === i ? z?.selfLose : z?.oppLose; if (f) fire(t, p, j, () => f(t, p, j, n)) } })
}

/* ---------- operations ---------- */
const permOpts = (t: Table, ok: (p: Perm, o: number) => boolean, s: (p: Perm, o: number) => number): Opt[] =>
  t.seats.flatMap((z, o) => z.bf.filter(p => ok(p, o)).map(p => ({ k: 'u' + p.uid, l: `${pname(p)}${isCreature(p) ? ` ${pw(p)}/${tg(p)}` : ''} · ${z.name}`, s: s(p, o) })))
const at = (t: Table, k: string) => findPerm(t, +k.replace(/\D/g, ''))
const libOpts = (t: Table, i: number, f: (c: CardDef) => boolean): Opt[] => {
  const s = t.seats[i], lands = s.bf.filter(isLand).length
  return [...new Set(s.lib)].map(n => card(n)).filter((c): c is CardDef => !!c && f(c)).map(c => ({ k: 'n' + c.name, l: c.name, s: c.type === 'land' ? (lands < 4 ? 6 : 1) : cmc(c) <= lands + 1 ? 2 + cmc(c) : 1 })).sort((a, b) => a.l.localeCompare(b.l))
}
const spare = (t: Table, i: number, n: string) => { const c = card(n); return !c ? 0 : c.type === 'land' ? (t.seats[i].bf.filter(isLand).length > 5 ? 5 : 1) : 4 - Math.abs(cmc(c) - 3) * 0.2 - (canPay(t.seats[i], c.cost) ? 1 : 0) }
const sgn = (e: [number, number]) => e[0] || e[1] ? `prende ${e.map(x => (x < 0 ? '' : '+') + x).join('/')}` : "guadagna un'abilità"
const some = (t: Table, f: Fx) => { const o = opponents(t, f.i).sort((a, b) => t.seats[a].life - t.seats[b].life); return f.x === 'all' ? [f.i, ...o] : f.x === 'one' ? o.slice(0, 1) : o }
const OPS: Record<string, Op> = {
  /* used by compiled card text */
  tok: { run: (t, f) => createToken(t, f.i, f.tok!, f.n ?? 1, f.x === 'T' ? { tapped: true } : {}) },
  ctr: { text: 'Scegli la creatura su cui mettere i segnalini', opts: (t, f) => permOpts(t, (p, o) => isCreature(p) && (!f.side || (f.side === 'own') === (o === f.i)) && !has(p, 'shroud') && !(o !== f.i && has(p, 'hexproof')), (p, o) => o !== f.i ? -5 : 1 + value(p) * 0.2), run: (t, f, k) => { const g = at(t, k); if (g) { plus(g.p, f.n); log(t, f.i, 'info', `${pname(g.p)}: ${f.n} segnalini +1/+1.`) } } },
  ctrAll: { run: (t, f) => { for (const p of creatures(t.seats[f.i])) if (p.uid !== f.u && (!f.c || is(p, f.c))) plus(p, f.n) } },
  self: { run: (t, f) => { const g = findPerm(t, f.u!); if (g) eot(g.p, f.e![0], f.e![1], f.kw) } },
  bounceSelf: { run: (t, f) => { if (findPerm(t, f.u!)) leave(t, f.u!, 'hand') } },
  untap: { run: (t, f) => { const g = findPerm(t, f.u!); if (g) g.p.tapped = false } },
  buffAll: { run: (t, f) => t.seats.forEach((s, o) => { if (f.x === 'all' || (f.x === 'mine') === (o === f.i)) for (const p of creatures(s)) if (p.uid !== f.u) eot(p, f.e![0], f.e![1], f.kw) }) },
  prolif: { run: (t, f) => { for (const q of t.seats[f.i].bf) { if (q.p1 > 0) q.p1++; if (q.loy) q.loy++ } for (const o of opponents(t, f.i)) if (t.seats[o].poison) t.seats[o].poison++ } },
  mill: { run: (t, f) => { for (const o of f.x ? some(t, f) : [f.i]) { const s = t.seats[o]; s.gy.push(...s.lib.splice(0, f.n)); log(t, o, 'zone', `${s.name} macina ${f.n}.`) } } },
  discOpp: { run: (t, f) => { for (const o of some(t, f)) for (let k = 0; k < Math.min(f.n!, t.seats[o].hand.length); k++) Q(t, o, 'discard') } },
  edictAll: { run: (t, f) => { for (const o of some(t, f)) Q(t, o, 'edict') } },
  sweep: { run: (t, f) => {
    const ps = t.seats.flatMap(s => s.bf.filter(p => p.uid !== f.u && is(p, f.c || 'Creature')))
    if (f.x === 'exile') hold(() => { for (const p of ps) leave(t, p.uid, 'ex') })
    else { if (f.x === 'dmg') for (const p of ps) p.dmg += f.n!; killAll(t, ps.filter(p => !has(p, 'indestructible') && (f.x !== 'dmg' || p.dmg >= tg(p))).map(p => p.uid)) }
  } },
  maybe: { text: 'Vuoi usare questo effetto?', opts: (_t, f) => [{ k: 'y', l: describe({ fx: [f.then!], n: 1 } as Item) || 'Sì', s: f.then!.op === 'lose' ? -1 : 1 }], run: (t, f) => t.q!.unshift({ ...f.then!, i: f.i }) },
  choose: { text: 'Scegli un modo', opts: (t, f) => f.modes!.map((m, k) => ({ k: 'm' + k, l: m.l, s: modeScore(t, f, m.fx) - (f.may ? 0.5 : 0) })), run: (t, f, k) => { const j = +k.slice(1); t.q!.unshift(...f.modes![j].fx.map(x => ({ ...x, i: f.i, u: x.u === -1 ? f.u : x.u, c: x.c ?? f.c })), ...(f.more && f.modes!.length > 1 ? [{ ...f, may: true, modes: f.modes!.filter((_, n) => n !== j) }] : [])) } },
  attach: { text: 'Scegli la creatura', opts: (t, f) => { const a = findPerm(t, f.u!); if (!a) return []; const bad = (compile(def(a.p)!).stats[0]?.a ?? 0) < 0 || (compile(def(a.p)!).stats[0]?.b ?? 0) < 0 || /can't|doesn't/.test(def(a.p)!.oracle); return permOpts(t, (p, o) => isCreature(p) && !has(p, 'shroud') && !(o !== f.i && has(p, 'hexproof')) && (/Aura/.test(typeOf(a.p)) || o === f.i), (p, o) => p.uid === a.p.att ? 0 : (bad ? o !== f.i : o === f.i) ? 1 + value(p) * 0.3 : -5) }, run: (t, f, k) => { const a = findPerm(t, f.u!), g = at(t, k); if (a && g) { a.p.att = g.p.uid; log(t, f.i, 'info', `${pname(a.p)} assegnata a ${pname(g.p)}.`) } } },
  aim: { text: 'Scegli il bersaglio', opts: (t, f) => { const it = t.stack!.find(x => x.id === f.u), g = it?.fx[f.n!]; return g ? OPS[g.op].opts!(t, g) : [] }, run: (t, f, k) => { const it = t.stack!.find(x => x.id === f.u); if (it) it.fx[f.n!].pick = k } },
  negate: { text: 'Quale magia neutralizzi?', opts: (t, f) => {
    const w = card(f.c!)?.oracle.match(/Counter target ([\w ]*?)spell/i)?.[1] || ''
    return (t.stack || []).filter(x => x.kind === 'spell' && x.id !== f.u).filter(x => { const cr = card(x.name)?.type === 'creature', y = card(x.name)?.type; return /noncreature/.test(w) ? !cr : /creature/.test(w) ? cr : /instant/.test(w) ? y === 'instant' || y === 'sorcery' : true }).map(x => ({ k: 'k' + x.id, l: `${x.name} · ${t.seats[x.i].name}`, s: x.i === f.i ? -5 : 1 + cmc(card(x.name)!) }))
  }, run: (t, f, k) => {
    const it = t.stack!.find(x => x.id === +k.slice(1)); if (!it) return
    if (/can't be countered/.test(card(it.name)?.oracle || '')) { log(t, f.i, 'bot', `${it.name} non può essere neutralizzata.`); return }
    t.stack = t.stack!.filter(x => x !== it)
    const s = t.seats[it.i]; if (it.cmd !== undefined) s.cmds[it.cmd].zone = true; else s.gy.push(it.name)
    log(t, f.i, 'bot', `${f.c} neutralizza ${it.name} di ${s.name}.`)
  } },
  draw: { run: (t, f) => { draw(t, f.i, f.n ?? 1); log(t, f.i, 'zone', `${t.seats[f.i].name} pesca ${f.n ?? 1}.`) } },
  gain: { run: (t, f) => gain(t, f.i, f.n!) },
  lose: { run: (t, f) => lose(t, f.i, f.n!) },
  drain: { run: (t, f) => {   // opponents lose n (one: only the one with least life), you gain g
    const os = opponents(t, f.i).sort((a, b) => t.seats[a].life - t.seats[b].life)
    for (const o of f.one ? os.slice(0, 1) : os) lose(t, o, f.n!)
    if (f.g) gain(t, f.i, f.g)
  } },
  token: { run: (t, f) => createToken(t, f.i, f.x === 'G' ? { name: 'Goblin', p: 1, t: 1, kw: [] } : f.x === 'E' ? { name: 'Elf Warrior', p: 1, t: 1, kw: [] } : f.x === 'D' ? { name: 'Vampire Demon', p: 4, t: 3, kw: ['flying'] } : V(f.kw, ...(f.e || [1, 1])), f.n ?? 1, f.x === 'D' ? { tapped: true } : {}) },
  blood: { run: (t, f) => blood(t, f.i, f.n ?? 1) },
  counter: { run: (t, f) => { const p = findPerm(t, f.u!); if (p) plus(p.p, f.n ?? 1) } },
  counters: { run: (t, f) => { for (const p of vamps(t, f.i)) if (p.uid !== f.u) plus(p); log(t, f.i, 'info', `Segnalino +1/+1 sui Vampiri di ${t.seats[f.i].name}.`) } },
  hit: { text: 'Scegli il bersaglio', opts: (t, f) => {
    const c = f.c ? card(f.c) : undefined, out: Opt[] = [], seen = new Set<string>()
    f.m!.forEach((m, j) => {
      if (m.k === 'face') { for (const [o, z] of t.seats.entries()) if (!z.lost && z.kind !== 'off') out.push({ k: 's' + o, l: `${z.name} (${z.life} PV)`, s: o === f.i ? -20 : z.life <= m.n! ? 60 : 1 + m.n! * 0.8 }); return }
      for (const o of permOpts(t, (p, o) => (!f.side || (f.side === 'own') === (o === f.i)) && is(p, m.f!) && !has(p, 'shroud') && !(o !== f.i && has(p, 'hexproof')) && (!c?.effect || !isCreature(p) || legalTarget(c, p, o, f.i)),
        (p, o) => (o === f.i ? -1 : 1) * (m.k === 'tap' ? (p.tapped ? 0.1 : worth(p) * 0.4) : m.k === 'untap' ? (p.tapped ? -worth(p) * 0.4 : 0.1) : m.k === 'dmg' && (tg(p) - p.dmg > m.n! || has(p, 'indestructible')) || m.k === 'destroy' && has(p, 'indestructible') || m.k === 'shrink' && tg(p) > m.n! ? 0.5 : worth(p)))) {
        const k = seen.has(o.k) ? o.k + 'x' + j : o.k; seen.add(o.k)
        out.push({ ...o, k, l: f.m!.length > 1 && m.k !== f.m![0].k ? `${o.l} (${{ destroy: 'distruggi', exile: 'esilia', dmg: m.n + ' danni', shrink: `-${m.n}/-${m.n}`, face: '', bounce: 'in mano', tap: 'tappa', untap: 'stappa' }[m.k]})` : o.l })
      }
    })
    return out
  }, run: (t, f, k) => {
    if (k[0] === 's') { const m = f.m!.find(m => m.k === 'face')!, o = +k.slice(1); log(t, f.i, 'bot', `${f.c}: ${m.n} danni a ${t.seats[o].name}.`); lose(t, o, m.n!); return }
    const g = at(t, k.split('x')[0]); if (!g) return
    const m = k.includes('x') ? f.m![+k.split('x')[1]] : f.m!.find(m => m.f && is(g.p, m.f))!
    const w = has(g.p, 'ward') && g.i !== f.i ? def(g.p)?.oracle.match(/Ward (\{\d+\})/)?.[1] : null
    if (w && !pay(t.seats[f.i], parseCost(w))) { log(t, f.i, 'bot', `${f.c || 'La magia'} è neutralizzata da egida (${pname(g.p)}).`); return }
    log(t, f.i, 'bot', `${f.c ? f.c + ': ' : ''}${{ destroy: 'distrugge', exile: 'esilia', dmg: `${m.n} danni a`, shrink: `-${m.n}/-${m.n} a`, face: '', bounce: 'fa tornare in mano', tap: 'tappa', untap: 'stappa' }[m.k]} ${pname(g.p)} di ${t.seats[g.i].name}.`)
    if (m.k === 'exile') leave(t, g.p.uid, 'ex')
    else if (m.k === 'bounce') leave(t, g.p.uid, 'hand')
    else if (m.k === 'tap' || m.k === 'untap') g.p.tapped = m.k === 'tap'
    else if (m.k === 'shrink') eot(g.p, -m.n!, -m.n!)
    else if (has(g.p, 'indestructible')) log(t, g.i, 'info', `${pname(g.p)} è indistruttibile.`)
    else if (m.k === 'destroy') leave(t, g.p.uid, 'gy')
    else { g.p.dmg += m.n!; if (g.p.dmg >= tg(g.p)) leave(t, g.p.uid, 'gy') }
  } },
  pump: { text: 'Scegli la creatura da potenziare', opts: (t, f) => permOpts(t, (p, o) => isCreature(p) && (!f.side || (f.side === 'own') === (o === f.i)) && !has(p, 'shroud') && !(o !== f.i && has(p, 'hexproof')), (p, o) => f.e![0] < 0 || f.e![1] < 0 ? (o === f.i ? -1 : 1) * (tg(p) <= -f.e![1] ? value(p) : 0.5) : o !== f.i ? -5 : value(p) * 0.1 + (p.atk !== undefined ? 3 : !p.sick || has(p, 'haste') ? 1 : 0.1)), run: (t, f, k) => { const g = at(t, k); if (g) { eot(g.p, f.e![0], f.e![1], f.kw); log(t, f.i, 'info', `${pname(g.p)} ${sgn(f.e!)} fino a fine turno.`) } } },
  edict: { text: 'Scegli la creatura da sacrificare', opts: (t, f) => permOpts(t, (p, o) => o === f.i && isCreature(p), p => 100 - value(p)), run: (t, _f, k) => leave(t, at(t, k)!.p.uid, 'gy', ' (sacrificio)') },
  sac: { text: 'Scegli cosa sacrificare', opts: (t, f) => permOpts(t, (p, o) => o === f.i && isCreature(p) && is(p, f.x!) && p.uid !== f.u, p => (f.s ?? 100) - worth(p)), run: (t, f, k) => { const g = at(t, k); if (g) { leave(t, g.p.uid, 'gy', ' (sacrificio)'); if (f.then) t.q!.push(f.then) } } },
  rean: { text: 'Scegli la creatura da rianimare', opts: (t, f) => t.seats.flatMap((z, o) => o !== f.i && !f.r!.any ? [] : z.gy.map((n, j) => ({ c: card(n), j })).filter(x => x.c?.type === 'creature' && (!f.r!.f || new RegExp(f.r!.f).test(x.c.typeLine)) && !(f.r!.nl && /Legendary/.test(x.c.typeLine)))
    .map(x => ({ k: `g${o}.${x.j}`, l: `${x.c!.name} · cimitero di ${z.name}`, s: (f.by !== undefined ? -1 : 1) * ((x.c!.power || 0) + (x.c!.toughness || 0) + (x.c!.kw?.length || 0) * 1.5 + (SCRIPTS[x.c!.name]?.etb ? 2 : 0)) + (f.by !== undefined ? 50 : 0) }))), run: (t, f, k) => {
    const [o, j] = k.slice(1).split('.').map(Number), r = f.r!, [n] = t.seats[o].gy.splice(j, 1); if (!n) return
    const p = newPerm(t, n, { ...(o !== f.i ? { own: o } : {}), ...(r.atk !== undefined ? { tapped: true, atk: r.atk } : {}), ...(r.plus ? { p1: r.plus } : {}), ...(r.exi ? { exi: true } : {}), ...(r.sub ? { sub: r.sub } : {}) })
    t.seats[f.i].bf.push(p); log(t, f.i, 'zone', `${n} torna in campo sotto il controllo di ${t.seats[f.i].name}.`)
    if (r.aura !== undefined) { const a = findPerm(t, r.aura); if (a) a.p.att = p.uid }
    enter(t, p, f.i)
  } },
  regrow: { text: 'Scegli la carta da riprendere in mano', opts: (t, f) => t.seats[f.i].gy.map((n, j) => ({ c: card(n)!, j })).filter(x => new RegExp(f.x!).test(x.c?.typeLine || '')).map(x => ({ k: 'g' + x.j, l: x.c.name, s: 1 + cmc(x.c) })), run: (t, f, k) => { const [n] = t.seats[f.i].gy.splice(+k.slice(1), 1); t.seats[f.i].hand.push(n); log(t, f.i, 'zone', `${t.seats[f.i].name} riprende in mano ${n}.`) } },
  tutor: { text: 'Cerca una carta nel grimorio', opts: (t, f) => libOpts(t, f.i, c => (f.n === undefined || cmc(c) <= f.n) && (!f.c || new RegExp(f.c).test(c.typeLine))), run: (t, f, k) => {
    const s = t.seats[f.i], n = k.slice(1), j = s.lib.indexOf(n); if (j < 0) return
    s.lib.splice(j, 1); shuffle(t, s.lib)
    if (f.x === 'bf' || f.x === 'bfu') { const p = newPerm(t, n, { tapped: f.x === 'bf', sick: false }); s.bf.push(p); enter(t, p, f.i) } else if (f.x === 'top') s.lib.unshift(n); else s.hand.push(n)
    log(t, f.i, 'zone', `${s.name} cerca ${f.x === 'hand' ? 'una carta' : n} nel grimorio.`)
  } },
  scry: { text: 'Prima carta del grimorio', opts: (t, f) => { const n = t.seats[f.i].lib[0], c = n ? card(n) : null; if (!c) return []; const lands = t.seats[f.i].bf.filter(isLand).length; const keep = c.type === 'land' ? (lands < 5 ? 2 : -2) : cmc(c) <= lands + 2 ? 1 : -1; return [{ k: 'top', l: `Tieni in cima: ${n}`, s: keep }, { k: 'bot', l: f.x === 'surveil' ? `Nel cimitero: ${n}` : `Metti in fondo: ${n}`, s: -keep }] }, run: (t, f, k) => { const s = t.seats[f.i]; if (k === 'bot') { const n = s.lib.shift()!; if (f.x === 'surveil') s.gy.push(n); else s.lib.push(n) } } },
  discard: { text: 'Scegli la carta da scartare', opts: (t, f) => t.seats[f.i].hand.map((n, j) => ({ k: 'h' + j, l: n, s: spare(t, f.i, n) })), run: (t, f, k) => { discard(t, f.i, +k.slice(1)); if (f.then) t.q!.push(f.then) } },
  pay: { text: 'Vuoi pagare?', opts: (t, f) => f.x && !canPay(t.seats[f.i], parseCost(f.x)) || f.n && t.seats[f.i].life <= f.n ? [] : [{ k: 'y', l: f.x ? `Paga ${f.x}` : `Paga ${f.n} punti vita`, s: f.s ?? (f.n && t.seats[f.i].life < 12 ? -1 : 2) }], run: (t, f) => { if (f.x && !pay(t.seats[f.i], parseCost(f.x))) return; if (f.n) lose(t, f.i, f.n); if (f.then) t.q!.push(f.then) } },
  shock: { text: 'La terra entra tappata, a meno che non paghi 2 punti vita', opts: (t, f) => [{ k: 'y', l: 'Paga 2 punti vita', s: t.seats[f.i].life > 12 && t.active === f.i ? 1 : -1 }], run: (t, f) => { lose(t, f.i, 2); const g = findPerm(t, f.u!); if (g) g.p.tapped = false } },
  ringExile: { text: "Scegli l'artefatto o incantesimo da esiliare", opts: (t, f) => permOpts(t, p => is(p, 'Artifact|Enchantment') && !p.token, (p, o) => o !== f.i ? worth(p) : p.att === f.u && payoff(t, f.i) ? 30 : -5), run: (t, f, k) => { const g = at(t, k), w = findPerm(t, f.u!); if (!g || !w) return; if (!(g.p.cmd)) w.p.held = [...(w.p.held || []), { name: g.p.name, own: g.p.own ?? g.i }]; leave(t, g.p.uid, 'ex') } },
  control: { text: 'Scegli la creatura da controllare', opts: (t, f) => permOpts(t, (p, o) => isCreature(p) && !has(p, 'shroud') && !(o !== f.i && has(p, 'hexproof')), (p, o) => o === f.i ? -9 : value(p)), run: (t, f, k) => { const g = at(t, k)!; t.seats[g.i].bf = t.seats[g.i].bf.filter(x => x !== g.p); g.p.own ??= g.i; g.p.sick = true; g.p.sub = 'Vampire'; delete g.p.atk; delete g.p.blk; t.seats[f.i].bf.push(g.p); log(t, f.i, 'zone', `${t.seats[f.i].name} prende il controllo di ${pname(g.p)}.`) } },
  demon: { text: 'Scegli il Vampiro attaccante che diventa Demone', opts: (t, f) => permOpts(t, (p, o) => o === f.i && p.atk !== undefined && isV(p) && !is(p, 'Demon'), p => 50 - value(p)), run: (t, _f, k) => { const p = at(t, k)!.p; p.sub = ((p.sub || '') + ' Demon').trim(); p.n = 99 } },
  wipe: { run: (t) => { for (const i of t.seats.keys()) if (creatures(t.seats[i]).some(p => !p.token && (def(p)?.ci.length || 0) > 1)) draw(t, i); killAll(t, t.seats.flatMap(s => creatures(s).filter(p => !has(p, 'indestructible')).map(p => p.uid)), ' (Depopulate)') } },
  farewell: { text: 'Farewell: cosa esiliare?', opts: (t, f) => f.left!.map(m => ({ k: m, l: { Artifact: 'Tutti gli artefatti', Creature: 'Tutte le creature', Enchantment: 'Tutti gli incantesimi', gy: 'Tutti i cimiteri' }[m]!, s: m === 'gy' ? 0.5 : t.seats.reduce((a, s, o) => a + (o === f.i ? -1.5 : 1) * s.bf.filter(p => is(p, m)).reduce((b, p) => b + worth(p), 0), 0) })), run: (t, f, k) => {
    if (k === 'gy') for (const s of t.seats) { s.ex.push(...s.gy); s.gy = [] } else hold(() => { for (const s of t.seats) for (const p of s.bf.filter(p => is(p, k))) leave(t, p.uid, 'ex') })
    const left = f.left!.filter(x => x !== k); if (left.length) t.q!.unshift({ ...f, left, may: true })
  } },
  brutality: { text: 'Collective Brutality: scegli un modo', opts: (t, f) => f.left!.map(m => ({ k: m, l: { hand: "Guarda la mano di un avversario e fagli scartare un istantaneo o una stregoneria", hit: '-2/-2 a una creatura', drain: 'Un avversario perde 2 PV e tu ne guadagni 2' }[m]!, s: (m === 'drain' ? 3 : m === 'hit' ? (opponents(t, f.i).some(o => creatures(t.seats[o]).some(p => tg(p) <= 2)) ? 6 : 0) : 1) - (f.may ? 4 : 0) })), run: (t, f, k) => {
    if (f.may) t.q!.push({ op: 'discard', i: f.i })
    if (k === 'drain') Q(t, f.i, 'drain', { n: 2, g: 2, one: true }); else if (k === 'hit') Q(t, f.i, 'hit', { c: 'Collective Brutality', m: [{ k: 'shrink', f: 'Creature', n: 2 }] }); else Q(t, f.i, 'duress')
    const left = f.left!.filter(x => x !== k); if (left.length && t.seats[f.i].hand.length) t.q!.push({ ...f, left, may: true })
  } },
  duress: { text: 'Scegli la carta da far scartare', opts: (t, f) => opponents(t, f.i).flatMap(o => t.seats[o].hand.map((n, j) => ({ n, j })).filter(x => /Instant|Sorcery/.test(card(x.n)?.typeLine || '')).map(x => ({ k: `${o}.${x.j}`, l: `${x.n} · ${t.seats[o].name}`, s: 1 + cmc(card(x.n)!) }))), run: (t, _f, k) => { const [o, j] = k.split('.').map(Number); discard(t, o, j) } },
  henrika: { text: 'Henrika Domnathi: scegli un modo', opts: (_t, f) => f.left!.map(m => ({ k: m, l: { edict: 'Ogni giocatore sacrifica una creatura', draw: 'Peschi una carta e perdi 1 PV', flip: 'Trasforma Henrika' }[m]!, s: m === 'edict' ? 1 : m === 'draw' ? 3 : 2 })), run: (t, f, k) => {
    const g = findPerm(t, f.u!); if (g) g.p.n = (g.p.n || 0) | { edict: 1, draw: 2, flip: 4 }[k]!
    if (k === 'edict') t.seats.forEach((s, o) => { if (!s.lost && s.kind !== 'off') Q(t, o, 'edict') })
    if (k === 'draw') { Q(t, f.i, 'draw'); Q(t, f.i, 'lose', { n: 1 }) }
    if (k === 'flip' && g) flip(t, g.p, 'Henrika, Infernal Seer', 3, 4, ['flying', 'deathtouch', 'lifelink'])
  } },
  blink: { text: 'Esilia e fai rientrare un tuo permanente', opts: (t, f) => permOpts(t, (p, o) => o === f.i && !isLand(p) && !p.token && !f.left!.includes(p.name), p => scriptOf(p)?.etb || p.name === 'Baleful Strix' ? 3 : def(p)?.produces && p.tapped ? 0.5 : -1), run: (t, f, k) => {
    const g = at(t, k)!, n = g.p.name, o = g.p.own ?? g.i, cmd = g.p.cmd
    t.seats[g.i].bf = t.seats[g.i].bf.filter(x => x !== g.p); leaves(t, g.p, g.i)
    const p = newPerm(t, n, { cmd }); t.seats[o].bf.push(p); log(t, f.i, 'zone', `${n} viene esiliato e rientra in campo.`); enter(t, p, o); t.q!.push({ ...f, left: [...f.left!, n] })
  } },
  sorin6: { text: 'Sorin: distruggi una creatura e prendila', opts: (t, f) => permOpts(t, (p, o) => isCreature(p) && !(o !== f.i && has(p, 'hexproof')), (p, o) => o === f.i ? -9 : value(p)), run: (t, f, k) => {
    const g = at(t, k)!, n = g.p.name, o = g.p.own ?? g.i; leave(t, g.p.uid, 'gy')
    const j = t.seats[o].gy.lastIndexOf(n); if (!g.p.token && j >= 0) Q(t, f.i, 'rean', { r: { any: true }, pick: `g${o}.${j}` })
    if (f.n! > 1) t.q!.push({ ...f, n: f.n! - 1, may: true })
  } },
  abyss: { text: 'Peer into the Abyss: chi pesca metà grimorio e perde metà vita?', opts: (t, f) => t.seats.map((s, o) => ({ k: 's' + o, l: s.name, s: o === f.i ? (s.life > 12 ? 5 : -5) : -3 })).filter(x => !t.seats[+x.k.slice(1)].lost), run: (t, _f, k) => { const o = +k.slice(1), s = t.seats[o]; draw(t, o, Math.ceil(s.lib.length / 2)); lose(t, o, Math.ceil(s.life / 2)) } },
  lifelinkAll: { run: (t, f) => { for (const p of creatures(t.seats[f.i])) eot(p, 0, 0, ['lifelink']) } },
  unblock: { run: (t, f) => { const g = findPerm(t, f.u!); if (g) eot(g.p, 0, 0, ['unblockable']) } },
  mana: { run: (t, f) => { const s = t.seats[f.i]; s.pool = [...(s.pool || []), ...Array<string>(f.n ?? 1).fill(f.x!)]; log(t, f.i, 'info', `${s.name} aggiunge ${f.n ?? 1} mana.`) } },
}

const modeScore = (t: Table, f: Fx, fx: Fx[]) => fx.reduce((a, x) => a + (OPS[x.op].opts ? Math.max(-1, ...OPS[x.op].opts!(t, { ...x, i: f.i }).map(o => o.s)) : x.op === 'lose' ? -2 : 2.5), 0)

/* ---------- scripts ---------- */
const lord = (a: number, b: number, kw: KW[] = []): Script['stat'] => (_t, p, i, q, j) => i === j && q !== p && isV(q) ? [a, b, kw] : null
const drainOn: H<[Perm, number]> = (t, _p, i) => Q(t, i, 'drain', { n: 1, g: 1, one: true })
const tok = (kw: KW[] = [], e: [number, number] = [1, 1], n = 1): Partial<Fx> => ({ x: 'V', kw, e, n })
const has3 = (t: Table, i: number) => opponents(t, i).some(o => t.seats[o].ll)
const enemyCr = (t: Table, i: number) => opponents(t, i).some(o => creatures(t.seats[o]).length > 0)
const reanGood = (f: string, any = false) => (t: Table, i: number) => t.seats.some((s, o) => (any || o === i) && s.gy.some(n => card(n)?.type === 'creature' && new RegExp(f).test(card(n)!.typeLine)))
const flyV: Act = { l: 'Crea un Vampiro 2/2 volante', tap: true, run: (t, _p, i) => Q(t, i, 'token', tok(['flying'], [2, 2])), ai: () => 9 }
const SCRIPTS: Record<string, Script> = {
  /* commanders of the preconstructed decks */
  'Edgar Markov': { castZone: (t, i, c) => { if (/Vampire/.test(c.typeLine) && c.name !== 'Edgar Markov') Q(t, i, 'token', tok()) }, atk: (t, _p, i) => Q(t, i, 'counters') },
  'Glissa, the Traitor': { death: (t, _p, i, _d, o) => { if (o !== i) Q(t, i, 'regrow', { x: 'Artifact', may: true }) } },
  'Brago, King Eternal': { hit: (t, _p, i) => Q(t, i, 'blink', { left: [], may: true }) },
  'Zurgo Helmsmasher': { stat: (t, p, i, q) => q === p && t.active === i ? [0, 0, ['indestructible']] : null, death: (t, p, i, d) => { if (d.by?.includes(p.uid)) Q(t, i, 'counter', { u: p.uid }) } },
  'Krenko, Mob Boss': { acts: [{ l: 'Crea X Goblin 1/1', tap: true, run: (t, _p, i) => Q(t, i, 'token', { x: 'G', n: t.seats[i].bf.filter(p => is(p, 'Goblin')).length }), ai: () => 12 }] },
  "Atraxa, Praetors' Voice": { end: (t, _p, i) => { for (const q of t.seats[i].bf) { if (q.p1 > 0) q.p1++; if (q.loy) q.loy++ } for (const o of opponents(t, i)) if (t.seats[o].poison) t.seats[o].poison++; log(t, i, 'info', 'Atraxa prolifera.') } },
  'Lathril, Blade of the Elves': { hit: (t, p, i) => Q(t, i, 'token', { x: 'E', n: pw(p) }), acts: [{ l: 'Tappa dieci Elfi: ogni avversario perde 10 PV', tap: true, ok: (t, p, i) => t.seats[i].bf.filter(q => q !== p && !q.tapped && isCreature(q) && is(q, 'Elf')).length >= 10, run: (t, p, i) => { for (const q of cheapest(t.seats[i].bf.filter(q => q !== p && !q.tapped && isCreature(q) && is(q, 'Elf'))).slice(0, 10)) q.tapped = true; Q(t, i, 'drain', { n: 10, g: 10 }) }, ai: () => 30 }] },
  'Atlas, Sizable Stooge': { atk: (t, _p, i) => Q(t, i, 'gain', { n: creatures(t.seats[i]).filter(q => pw(q) >= 4).length }), blk: (t, _p, i) => Q(t, i, 'gain', { n: creatures(t.seats[i]).filter(q => pw(q) >= 4).length }) },
  'Azorius Skyguard': { stat: (_t, _p, i, q, j) => i !== j && isCreature(q) ? [-1, 0] : null },
  'Baleful Strix': { etb: (t, _p, i) => Q(t, i, 'draw') },
  /* vampires */
  'Blood Artist': { death: drainOn },
  'Cruel Celebrant': { death: (t, _p, i, _d, o) => { if (o === i) Q(t, i, 'drain', { n: 1, g: 1 }) } },
  'Bloodghast': { stat: (t, p, i, q) => q === p && opponents(t, i).some(o => t.seats[o].life <= 10) ? [0, 0, ['haste']] : null },
  'Bloodline Keeper': { acts: [flyV, { l: 'Trasforma (cinque Vampiri)', cost: '{B}', ok: (t, _p, i) => vamps(t, i).length >= 5, run: (t, p) => flip(t, p, 'Lord of Lineage', 5, 5, ['flying']), ai: () => 10 }] },
  'Lord of Lineage': { stat: lord(2, 2), acts: [flyV] },
  'Bloodline Necromancer': { etb: (t, _p, i) => Q(t, i, 'rean', { may: true, r: { f: 'Vampire|Wizard' } }) },
  'Bloodmad Vampire': { hit: (t, p, i) => Q(t, i, 'counter', { u: p.uid }) },
  'Bloodvial Purveyor': { cast: (t, _p, i, _c, j) => { if (j !== i) Q(t, j, 'blood') }, atk: (t, p) => eot(p, bloods(t, p.atk!).length, 0) },
  'Captivating Vampire': { stat: lord(1, 1), acts: [{ l: 'Tappa cinque Vampiri: controlla una creatura', ok: (t, _p, i) => vamps(t, i).filter(q => !q.tapped).length >= 5 && enemyCr(t, i), run: (t, _p, i) => { for (const q of cheapest(vamps(t, i).filter(q => !q.tapped)).slice(0, 5)) q.tapped = true; Q(t, i, 'control') }, ai: () => 8 }] },
  'Champion of Dusk': { etb: (t, _p, i) => { const n = vamps(t, i).length; Q(t, i, 'draw', { n }); Q(t, i, 'lose', { n }) } },
  'Clavileño, First of the Blessed': { atkAll: (t, _p, i) => Q(t, i, 'demon') },
  'Crossway Troublemakers': { stat: (_t, _p, i, q, j) => i === j && q.atk !== undefined && isV(q) ? [0, 0, ['deathtouch', 'lifelink']] : null, death: (t, _p, i, d, o) => { if (o === i && isV(d)) Q(t, i, 'pay', { n: 2, may: true, then: { op: 'draw', i } }) } },
  'Drana, Liberator of Malakir': { hit: (t, _p, i) => { for (const q of t.seats[i].bf) if (q.atk !== undefined) plus(q); recalc(t) } },
  'Drana, the Last Bloodchief': { atk: (t, p, i) => Q(t, i, 'rean', { by: p.atk, r: { nl: true, plus: 1, sub: 'Vampire' } }) },
  'Edgar, Charmed Groom': { stat: lord(1, 1), die: (t, p, i) => { const o = p.own ?? i, s = t.seats[o], j = s.gy.lastIndexOf(p.name); if (j < 0) return; s.gy.splice(j, 1); const q = newPerm(t, p.name, { sick: false }); s.bf.push(q); flip(t, q, "Edgar Markov's Coffin", 0, 0, [], false) } },
  "Edgar Markov's Coffin": { up: (t, p, i) => { Q(t, i, 'token', tok(['lifelink'])); p.n = (p.n || 0) + 1; if (p.n >= 3) { delete p.tf; p.n = 0; p.sick = false; log(t, i, 'info', 'La bara si riapre: torna Edgar, Charmed Groom.'); recalc(t) } } },
  'Falkenrath Forebear': { hit: (t, _p, i) => Q(t, i, 'blood') },
  'Falkenrath Pit Fighter': { acts: [{ l: 'Scarta e sacrifica un Vampiro: pesca due carte', cost: '{1}{R}', ok: (t, _p, i) => has3(t, i) && t.seats[i].hand.length > 0, run: (t, _p, i) => Q(t, i, 'discard', { then: { op: 'sac', i, x: 'Vampire', then: { op: 'draw', i, n: 2 } } }), ai: () => 0 }] },
  'Henrika Domnathi': { boc: (t, p, i) => { const left = ['edict', 'draw', 'flip'].filter((_, k) => !((p.n || 0) & (1 << k))); if (left.length) Q(t, i, 'henrika', { u: p.uid, left }) } },
  'Henrika, Infernal Seer': { acts: [{ l: '+1/+0 alle creature con volare, tocco letale o legame vitale', cost: '{1}{B}{B}', run: (t, _p, i) => { for (const q of creatures(t.seats[i])) if (has(q, 'flying') || has(q, 'deathtouch') || has(q, 'lifelink')) eot(q, 1, 0) }, ai: (t, _p, i) => t.phase === 'main1' ? creatures(t.seats[i]).length : 0 }] },
  'Indulgent Aristocrat': { acts: [{ l: 'Sacrifica una creatura: +1/+1 ai tuoi Vampiri', cost: '{2}', ok: (t, _p, i) => creatures(t.seats[i]).length > 0, run: (t, _p, i) => sacThen(t, i, 'Creature', { op: 'counters', i }), ai: (t, _p, i) => vamps(t, i).length >= 4 && creatures(t.seats[i]).some(q => q.token) ? 4 : 0 }] },
  'Indulging Patrician': { end: (t, _p, i) => { if ((t.seats[i].gl || 0) >= 3) Q(t, i, 'drain', { n: 3 }) } },
  'Leonin Relic-Warder': { etb: (t, p, i) => Q(t, i, 'ringExile', { u: p.uid, may: true }) },
  'Markov Baron': { stat: lord(1, 1) },
  'Markov Purifier': { end: (t, _p, i) => { if (t.seats[i].gl) Q(t, i, 'pay', { x: '{2}', may: true, then: { op: 'draw', i } }) } },
  'Markov Waltzer': { boc: (t, _p, i) => { for (let k = 0; k < 2; k++) Q(t, i, 'pump', { e: [1, 0], may: true }) } },
  'Nullpriest of Oblivion': { etb: (t, _p, i) => { if (t.seats[i].gy.some(n => card(n)?.type === 'creature')) Q(t, i, 'pay', { x: '{3}{B}', may: true, then: { op: 'rean', i, r: {} } }) } },
  'Oathsworn Vampire': { etb: (_t, p) => { p.tapped = true } },
  'Olivia, Crimson Bride': { atk: (t, p, i) => Q(t, i, 'rean', { r: { atk: p.atk, exi: true } }) },
  'Restless Bloodseeker': { end: (t, _p, i) => { if (t.seats[i].gl) Q(t, i, 'blood') }, acts: [{ l: 'Sacrifica due Sangue: trasforma', sorc: true, ok: (t, _p, i) => bloods(t, i).length >= 2, run: (t, p, i) => { for (const b of bloods(t, i).slice(0, 2)) leave(t, b.uid, 'gy'); flip(t, p, 'Bloodsoaked Reveler', 3, 3, []) }, ai: () => 6 }] },
  'Bloodsoaked Reveler': { end: (t, _p, i) => { if (t.seats[i].gl) Q(t, i, 'blood') }, acts: [{ l: 'Ogni avversario perde 2 PV, tu ne guadagni 2', cost: '{4}{B}', run: (t, _p, i) => Q(t, i, 'drain', { n: 2, g: 2 }), ai: () => 4 }] },
  'Stromkirk Captain': { stat: lord(1, 1, ['first']) },
  'Vampire Gourmand': { atk: (t, p, i) => Q(t, i, 'sac', { x: 'Creature', u: p.uid, may: true, s: 4, then: { op: 'draw', i } }) },
  'Vampire Scrivener': { gain: (t, p, i) => { if (t.active === i) plus(p) }, selfLose: (t, p, i) => { if (t.active === i) plus(p) } },
  'Vampire Socialite': { etb: (t, p, i) => { if (has3(t, i)) Q(t, i, 'counters', { u: p.uid }) }, enter: (t, _p, i, q) => { if (has3(t, i) && isV(q)) plus(q) } },
  'Viscera Seer': { acts: [{ l: 'Sacrifica una creatura: profetizza 1', ok: (t, _p, i) => creatures(t.seats[i]).length > 0, run: (t, _p, i) => sacThen(t, i, 'Creature', { op: 'scry', i }) }] },
  'Vito, Thorn of the Dusk Rose': { gain: (t, _p, i, n) => Q(t, i, 'drain', { n, one: true }), acts: [{ l: 'Le tue creature hanno legame vitale', cost: '{3}{B}{B}', run: (t, _p, i) => Q(t, i, 'lifelinkAll'), ai: (t, _p, i) => t.phase === 'main1' && creatures(t.seats[i]).length > 2 ? 5 : 0 }] },
  'Voldaren Bloodcaster': { death: (t, _p, i, d, o) => { if (o === i && !d.token) Q(t, i, 'blood') } },
  'Bloodbat Summoner': { boc: (t, _p, i) => { const b = bloods(t, i)[0]; if (b) { b.token = { name: 'Blood Bat', p: 2, t: 2, kw: ['flying', 'haste'] }; log(t, i, 'info', 'Una pedina Sangue diventa un Pipistrello 2/2.') } } },
  'Welcoming Vampire': { enter: (t, p, i, q) => { if (isCreature(q) && pw(q) <= 2 && oncePerTurn(t, p)) Q(t, i, 'draw') } },
  'Forerunner of the Legion': { etb: (t, _p, i) => Q(t, i, 'tutor', { c: 'Vampire', x: 'top', may: true }), enter: (t, _p, i, q) => { if (isV(q)) Q(t, i, 'pump', { e: [1, 1] }) } },
  /* other permanents */
  'Animate Dead': { need: reanGood('', true), etb: (t, p, i) => Q(t, i, 'rean', { r: { any: true, aura: p.uid } }), stat: (_t, p, _i, q) => p.att === q.uid ? [-1, 0] : null, leave: (t, p) => { if (p.att !== undefined && findPerm(t, p.att)) leave(t, p.att, 'gy', ' (Animate Dead)') } },
  'Exquisite Blood': { oppLose: (t, _p, i, n) => Q(t, i, 'gain', { n }) },
  'Sanguine Bond': { gain: (t, _p, i, n) => Q(t, i, 'drain', { n, one: true }) },
  'Grave Pact': { death: (t, _p, i, _d, o) => { if (o === i) for (const k of opponents(t, i)) Q(t, k, 'edict') } },
  'Stensia Masquerade': { stat: (_t, _p, i, q, j) => i === j && q.atk !== undefined ? [0, 0, ['first']] : null, hitAny: (t, _p, i, q) => { if (isV(q)) Q(t, i, 'counter', { u: q.uid }) } },
  "Tocasia's Welcome": { enter: (t, p, i, q) => { if (isCreature(q) && (q.token ? 0 : cmc(def(q)!)) <= 3 && oncePerTurn(t, p)) Q(t, i, 'draw') } },
  "Bolas's Citadel": { acts: [
    { l: 'Gioca la prima carta del grimorio (pagando vita)', ok: (t, _p, i) => { const s = t.seats[i], c = s.lib[0] ? card(s.lib[0]) : null; return !!c && (c.type === 'land' ? !s.landPlayed && t.active === i : s.life > cmc(c) && (t.active === i && /main/.test(t.phase) || c.type === 'instant')) }, run: (t, _p, i) => { const s = t.seats[i], c = card(s.lib[0])!; s.hand.push(s.lib.shift()!); if (c.type !== 'land') lose(t, i, cmc(c)); castFromHand(t, i, s.hand.length - 1, true) }, ai: (t, _p, i) => { const s = t.seats[i], c = card(s.lib[0]); return !c ? 0 : c.type === 'land' ? 12 : s.life - cmc(c) > 10 && (c.type === 'creature' || c.type === 'other') ? 8 : 0 } },
    { l: 'Sacrifica dieci permanenti: ogni avversario perde 10 PV', tap: true, ok: (t, p, i) => t.seats[i].bf.filter(q => !isLand(q) && q !== p).length >= 10, run: (t, p, i) => { const ps = cheapest(t.seats[i].bf.filter(q => !isLand(q) && q !== p)).slice(0, 10); hold(() => { for (const q of ps) leave(t, q.uid, 'gy') }); Q(t, i, 'drain', { n: 10 }) }, ai: (t, _p, i) => opponents(t, i).every(o => t.seats[o].life <= 10) ? 40 : 0 }] },
  'Mind Stone': { acts: [{ l: 'Sacrifica: pesca una carta', cost: '{1}', tap: true, run: (t, p, i) => { leave(t, p.uid, 'gy'); Q(t, i, 'draw') }, ai: (t, _p, i) => t.phase === 'main2' && t.seats[i].bf.filter(isLand).length >= 7 ? 2 : 0 }] },
  'Phyrexian Altar': { acts: [{ l: 'Sacrifica una creatura: un mana di qualsiasi colore', ok: (t, _p, i) => creatures(t.seats[i]).length > 0, run: (t, _p, i) => sacThen(t, i, 'Creature', { op: 'mana', i, x: 'WUBRG' }) }] },
  'Evolving Wilds': { acts: [{ l: 'Sacrifica: cerca una terra base', tap: true, run: (t, p, i) => { leave(t, p.uid, 'gy'); Q(t, i, 'tutor', { c: '^Basic', x: 'bf' }) }, ai: () => 12 }] },
  'Voldaren Estate': { acts: [{ l: 'Crea una pedina Sangue', tap: true, ok: (t, p, i) => manaTotal(t.seats[i]) - (p.tapped ? 0 : 1) >= Math.max(0, 5 - vamps(t, i).length), run: (t, _p, i) => { pay(t.seats[i], { g: Math.max(0, 5 - vamps(t, i).length) }); Q(t, i, 'blood') }, ai: (t) => t.phase === 'main2' ? 2 : 0 }] },
  'Ominous Asylum': { acts: [{ l: 'Sorveglia 1', cost: '{4}', tap: true, run: (t, _p, i) => Q(t, i, 'scry', { x: 'surveil' }) }] },
  'Temple of Malice': { etb: (t, _p, i) => Q(t, i, 'scry') },
  'Blood Crypt': { etb: (t, p, i) => { p.tapped = true; Q(t, i, 'shock', { u: p.uid, may: true }) } },
  'Sol Ring': {}, 'Arcane Signet': {}, 'Command Tower': {}, 'Vampire Nighthawk': {}, 'Bloodletter of Aclazotz': {},
  'Sorin, Lord of Innistrad': { etb: (_t, p) => { p.loy = 3 }, acts: [
    ['+1: Vampiro 1/1 con legame vitale', 1, (t: Table, i: number) => Q(t, i, 'token', tok(['lifelink'])), 6], ['−2: emblema, le tue creature prendono +1/+0', -2, (t: Table, i: number) => { t.seats[i].emb = (t.seats[i].emb || 0) + 1 }, 5], ['−6: distruggi fino a tre creature e prendile', -6, (t: Table, i: number) => Q(t, i, 'sorin6', { n: 3, may: true }), 20],
  ].map(([l, n, run, ai]): Act => ({ l: l as string, sorc: true, ok: (t, p) => p.used !== stamp(t) && (p.loy || 0) + (n as number) >= 0, run: (t, p, i) => { p.used = stamp(t); p.loy = (p.loy || 0) + (n as number); (run as (t: Table, i: number) => void)(t, i); if (p.loy <= 0) leave(t, p.uid, 'gy') }, ai: (t, _p, i) => n === -2 && creatures(t.seats[i]).length < 3 ? 1 : ai as number })) },
  /* spells */
  'Abrade': { spell: (t, i) => Q(t, i, 'hit', { c: 'Abrade', m: [{ k: 'dmg', f: 'Creature', n: 3 }, { k: 'destroy', f: 'Artifact' }] }) },
  'Bleed Dry': { spell: (t, i) => Q(t, i, 'hit', { c: 'Bleed Dry', m: [{ k: 'exile', f: 'Creature' }] }) },
  'Mortify': { spell: (t, i) => Q(t, i, 'hit', { c: 'Mortify', m: [{ k: 'destroy', f: 'Creature|Enchantment' }] }) },
  'Infernal Grasp': { spell: (t, i) => { Q(t, i, 'hit', { c: 'Infernal Grasp', m: [{ k: 'destroy', f: 'Creature' }] }); Q(t, i, 'lose', { n: 2 }) } },
  'Beseech the Queen': { spell: (t, i) => Q(t, i, 'tutor', { x: 'hand', n: t.seats[i].bf.filter(isLand).length }) },
  'Diabolic Tutor': { spell: (t, i) => Q(t, i, 'tutor', { x: 'hand' }) },
  'Collective Brutality': { spell: (t, i) => Q(t, i, 'brutality', { left: ['hand', 'hit', 'drain'] }) },
  'Dark Ritual': { spell: (t, i) => Q(t, i, 'mana', { x: 'B', n: 3 }), good: (t, i) => { const s = t.seats[i], m = manaTotal(s) - 1; return s.hand.some(n => { const c = card(n); return !!c && c.name !== 'Dark Ritual' && c.type === 'creature' && cmc(c) > m + 1 && cmc(c) <= m + 3 }) } },
  'Depopulate': { spell: (t, i) => Q(t, i, 'wipe'), good: (t, i) => opponents(t, i).reduce((a, o) => a + creatures(t.seats[o]).reduce((b, p) => b + value(p), 0), 0) > creatures(t.seats[i]).reduce((b, p) => b + value(p), 0) * 2 + 10 },
  "Edgar's Awakening": { spell: (t, i) => Q(t, i, 'rean', { r: {} }), need: reanGood(''), good: reanGood('') },
  'Farewell': { spell: (t, i) => Q(t, i, 'farewell', { left: ['Artifact', 'Creature', 'Enchantment', 'gy'] }), good: (t, i) => opponents(t, i).reduce((a, o) => a + t.seats[o].bf.filter(p => !isLand(p)).reduce((b, p) => b + worth(p), 0), 0) > t.seats[i].bf.filter(p => !isLand(p)).reduce((b, p) => b + worth(p), 0) * 2 + 10 },
  'Peer into the Abyss': { spell: (t, i) => Q(t, i, 'abyss'), good: (t, i) => t.seats[i].life > 14 },
  'Village Rites': { need: (t, i) => creatures(t.seats[i]).length > 0, spell: (t, i) => sacThen(t, i, 'Creature', { op: 'draw', i, n: 2 }), good: (t, i) => creatures(t.seats[i]).some(p => value(p) < 4) },
}
const cache = new Map<string, Script | null>()
const front = (n: string) => { let s = cache.get(n); if (s === undefined) cache.set(n, s = SCRIPTS[n] || SCRIPTS[n.split(' // ')[0]] || fromPlan(n)); return s }
/** A script built from the card's text (compile.ts). */
function fromPlan(n: string): Script | null {
  const c = card(n); if (!c || (c.name !== n && c.name.split(' // ')[0] !== n)) return null
  const pl: Plan = compile(c), z: Script = {}, put = (t: Table, i: number, fx: Job[], p?: Perm) => { for (const f of fx) Q(t, i, f.op, { ...f, u: f.u === -1 ? p?.uid : f.u, ...(f.op === 'choose' ? { u: p?.uid } : {}), c: f.op === 'hit' || f.op === 'choose' ? c.name : f.c, ...(f.then ? { then: { ...f.then, i, u: f.then.u === -1 ? p?.uid : f.then.u } } : {}) }) }
  if (pl.spell) z.spell = (t, i) => put(t, i, pl.spell!)
  const by = (ev: string) => pl.trigs.filter(x => x.ev === ev)
  for (const ev of ['etb', 'die', 'leave', 'atk', 'atkAll', 'blk', 'hit', 'up', 'boc', 'end', 'gain'] as const) { const ts = by(ev); if (ts.length) (z as Record<string, unknown>)[ev] = (t: Table, p: Perm, i: number) => { for (const x of ts) put(t, i, x.fx, p) } }
  if (pl.aura) { const e = z.etb; z.etb = (t, p, i) => { Q(t, i, 'attach', { u: p.uid }); e?.(t, p, i) } }
  const en = by('enter'), la = by('land'), de = by('death'), ca = by('cast')
  if (en.length || la.length) z.enter = (t, p, i, q) => { for (const x of en) if (is(q, x.f!)) put(t, i, x.fx, p); if (isLand(q)) for (const x of la) put(t, i, x.fx, p) }
  if (de.length) z.death = (t, p, i, d, o) => { for (const x of de) if (!(x.other && d === p) && !(x.mine && o !== i)) put(t, i, x.fx, p) }
  if (ca.length) z.cast = (t, p, i, s, j) => { if (j === i) for (const x of ca) if (new RegExp(x.f!).test(s.typeLine)) put(t, i, x.fx, p) }
  if (pl.stats.length) z.stat = (_t, p, i, q, j) => { let a = 0, b = 0, k: KW[] = [], hit = false; for (const s of pl.stats) if (s.on === 'att' ? p.att === q.uid : (s.on === 'mine') === (i === j) && !(s.other && p === q) && !(s.atk && q.atk === undefined) && (!s.f || is(q, s.f))) { hit = true; a += s.a; b += s.b; k = [...k, ...s.kw] } return hit ? [a, b, k] : null }
  if (pl.acts.length) z.acts = pl.acts.map((x: PAct): Act => ({ l: x.l, cost: x.cost, tap: x.tap, sorc: x.sorc, ok: (t, _p, i) => !(x.sac && x.sac !== 'self' && !creatures(t.seats[i]).length) && !(x.life && t.seats[i].life <= x.life) && !(x.disc && !t.seats[i].hand.length) && !x.fx.some(f => f.op === 'hit' && !f.may && !OPS.hit.opts!(t, { ...f, i } as Fx).length),
    run: (t, p, i) => { if (x.life) lose(t, i, x.life); if (x.disc) Q(t, i, 'discard'); if (x.sac === 'self') leave(t, p.uid, 'gy'); else if (x.sac) Q(t, i, 'sac', { x: 'Creature' }); put(t, i, x.fx, p) },
    ai: (t, p, i) => x.fx[0].op === 'attach' ? (p.att === undefined && creatures(t.seats[i]).length ? 4 : 0) : t.phase === 'main1' && !x.tap ? 0 : x.fx.some(f => OPS[f.op].opts && !f.may && Math.max(-1, ...OPS[f.op].opts!(t, { ...f, i, u: f.u === -1 ? p.uid : f.u } as Fx).map(o => o.s)) <= 0) ? 0 : x.s })) 
  return pl.spell || pl.trigs.length || pl.stats.length || pl.acts.length || pl.aura ? z : null
}
const BLOOD: Script = { acts: [{ l: 'Scarta una carta e sacrifica: pesca', cost: '{1}', tap: true, ok: (t, _p, i) => t.seats[i].hand.length > 0, run: (t, p, i) => { leave(t, p.uid, 'gy'); Q(t, i, 'discard', { then: { op: 'draw', i } }) }, ai: (t, _p, i) => t.phase === 'main2' && t.seats[i].hand.filter(n => card(n)?.type === 'land').length > 1 ? 2 : 0 }] }
const TOKENS: Record<string, Script> = { Blood: BLOOD,
  Food: { acts: [{ l: 'Sacrifica: guadagni 3 punti vita', cost: '{2}', tap: true, run: (t, p, i) => { leave(t, p.uid, 'gy'); Q(t, i, 'gain', { n: 3 }) }, ai: (t) => t.phase === 'main2' ? 1.1 : 0 }] },
  Clue: { acts: [{ l: 'Sacrifica: pesca una carta', cost: '{2}', run: (t, p, i) => { leave(t, p.uid, 'gy'); Q(t, i, 'draw') }, ai: (t) => t.phase === 'main2' ? 4 : 0 }] } }
const scriptOf = (p: Perm) => p.tf ? front(p.tf.name) : p.token ? (TOKENS[p.token.name] || null) : front(p.name)
/** Everything the card says happens by itself. */
export const scripted = (name: string) => { const c = card(name); return !!SCRIPTS[name] || !!SCRIPTS[name.split(' // ')[0]] || (!!c && compile(c).full && !c.name.includes(' // ')) }
/** A bot may cast this scripted card now, and it makes sense to. */
export function hasScript(c: CardDef, t: Table, i: number) { const s = front(c.name); return !!s?.spell && !(isRemoval(c) || isCounter(c) || c.effect?.kind === 'pump') && (!s.need || s.need(t, i)) && (s.good ? s.good(t, i) : worthCasting(t, i, spellFx(t, i, c))) }
const boardOf = (t: Table, i: number, f: string) => t.seats[i].bf.filter(p => is(p, f)).reduce((a, p) => a + worth(p), 0)
const worthCasting = (t: Table, i: number, fx: Fx[]) => fx.every(f => f.op === 'sweep' ? opponents(t, i).reduce((a, o) => a + boardOf(t, o, f.c || 'Creature'), 0) > boardOf(t, i, f.c || 'Creature') * 2 + 8 : f.op === 'buffAll' ? creatures(t.seats[i]).length > 2 : !OPS[f.op].opts || f.may || OPS[f.op].opts!(t, f).some(o => o.s > 0))
/** The whole text of this instant or sorcery is automatic. */
export const hasText = (c: CardDef) => !c.oracle || !!front(c.name)?.spell || isCounter(c) || (!!c.effect && c.sim === 0)
export const castable = (c: CardDef, t: Table, i: number) => { const s = front(c.name); return !s?.need || s.need(t, i) }
export const tapMana = (p: Perm) => p.name === 'Sol Ring' ? 2 : p.name === 'Phyrexian Altar' ? 0 : 1
export const isAttackForced = (p: Perm) => has(p, 'mustattack') || p.name === 'Zurgo Helmsmasher'

/* ---------- events ---------- */
let holding = 0, busy = false, mass = false
const hold = (f: () => void) => { holding++; try { f() } finally { holding-- } }
/** Run f without resolving anything in between; mass: death triggers were already collected. */
export function later(_t: Table, f: () => void, m = false) { const was = mass; mass ||= m; hold(f); mass = was }

export function recalc(t: Table) {
  const src: [Perm, number, NonNullable<Script['stat']>][] = []
  t.seats.forEach((s, i) => { for (const p of s.bf) { if (p.a) delete p.a; if (p.ak) delete p.ak; const f = scriptOf(p)?.stat; if (f) src.push([p, i, f]) } })
  t.seats.forEach((s, j) => {
    if (!src.length && !s.emb) return
    for (const q of s.bf) {
      if (!isCreature(q)) continue
      let a = s.emb || 0, b = 0, k: KW[] = []
      for (const [p, i, f] of src) { const r = f(t, p, i, q, j); if (r) { a += r[0]; b += r[1]; if (r[2]) k = [...k, ...r[2]] } }
      if (a || b) q.a = [a, b]; if (k.length) q.ak = k
    }
  })
}
export function enter(t: Table, p: Perm, i: number) {
  const s = t.seats[i], c = p.token || p.tf ? undefined : def(p)
  if (c && c.type !== 'land') { const n = compile(c).plus; if (n) plus(p, n) }
  if (c?.type === 'land') {
    const o = c.oracle.replace(/\([^)]*\)/g, ''), m = o.match(/(?:This land|.{3,40}) enters tapped(?: unless you control ([^.]*))?\./)
    if (m) {
      const others = s.bf.filter(q => q !== p && isLand(q)), u = m[1] || '', num = { one: 1, two: 2, three: 3 }[u.split(' ')[0] as 'two']
      const ok = !!u && (/opponents/.test(u) ? opponents(t, i).length >= 2 : /basic lands/.test(u) ? others.filter(q => /^Basic/.test(def(q)!.typeLine)).length >= 2 : /other lands/.test(u) ? (/or fewer/.test(u) ? others.length <= num : others.length >= (num || 2)) : others.some(q => [...u.matchAll(/\b(Plains|Island|Swamp|Mountain|Forest)\b/g)].some(x => def(q)!.typeLine.includes(x[1]))))
      if (!ok) p.tapped = true
    }
    const g = o.match(/When this land enters, you gain (\d+) life/); if (g) fire(t, p, i, () => Q(t, i, 'gain', { n: +g[1] }))
    if (s.gy.includes('Bloodghast')) { s.gy.splice(s.gy.indexOf('Bloodghast'), 1); const b = newPerm(t, 'Bloodghast'); s.bf.push(b); log(t, i, 'zone', 'Bloodghast torna in campo (terraferma).'); enter(t, b, i) }
  }
  const z = scriptOf(p)
  if (z?.etb) { if (c?.type === 'land' && p.name !== 'Temple of Malice') { const was = sink; sink = null; z.etb(t, p, i); sink = was } else fire(t, p, i, () => z.etb!(t, p, i)) }
  for (const q of [...s.bf]) { const f = q !== p && scriptOf(q)?.enter; if (f) fire(t, q, i, () => f(t, q, i, p)) }
  recalc(t)
}
/** Death triggers of p, collected while everything that dies with it is still there. Call the result once it has left. */
export function dies(t: Table, p: Perm, i: number): (() => void) | null {
  if (mass) return null
  const w = t.seats.flatMap((s, j) => s.bf.map(q => ({ q, j, f: scriptOf(q)?.death })).filter(x => x.f)), own = scriptOf(p)?.die, demon = p.n === 99
  const back = !p.token && !p.cmd && (has(p, 'undying') && p.p1 <= 0 ? 1 : has(p, 'persist') && p.p1 >= 0 ? -1 : 0)
  return () => {
    for (const x of w) fire(t, x.q, x.j, () => x.f!(t, x.q, x.j, p, i))
    if (demon) fire(t, p, i, () => { Q(t, i, 'draw'); Q(t, i, 'token', { x: 'D' }) })
    if (own) fire(t, p, i, () => own(t, p, i))
    if (back) { const o = p.own ?? i, j = t.seats[o].gy.lastIndexOf(p.name); if (j >= 0) { t.seats[o].gy.splice(j, 1); const q = newPerm(t, p.name, { p1: back }); t.seats[o].bf.push(q); log(t, o, 'zone', `${p.name} ritorna (${back > 0 ? 'immortale' : 'persistere'}).`); enter(t, q, o) } }
  }
}
export function leaves(t: Table, p: Perm, i: number) {
  { const f = scriptOf(p)?.leave; if (f) { if (p.name === 'Animate Dead') f(t, p, i); else fire(t, p, i, () => f(t, p, i)) } }
  for (const h of p.held || []) { const s = t.seats[h.own], j = s.ex.lastIndexOf(h.name); if (j >= 0) { s.ex.splice(j, 1); const q = newPerm(t, h.name); s.bf.push(q); log(t, h.own, 'zone', `${h.name} torna in campo.`); enter(t, q, h.own) } }
  for (const s of t.seats) for (const q of s.bf) if (q.att === p.uid) { delete q.att; if (!/Equipment/.test(typeOf(q))) leave(t, q.uid, 'gy') }
}
export function cast(t: Table, i: number, c: CardDef) {
  const s = t.seats[i]
  for (const x of s.cmds) { const f = x.zone && front(x.name)?.castZone; if (f) fire(t, x.name, i, () => f(t, i, c)) }
  t.seats.forEach((z, j) => { for (const p of z.bf) { const f = scriptOf(p); if (j === i && f?.castZone) fire(t, p, i, () => f.castZone!(t, i, c)); if (f?.cast) fire(t, p, j, () => f.cast!(t, p, j, c, i)); if (j === i && c.type !== 'creature' && has(p, 'prowess')) eot(p, 1, 1) } })
}
export function attack(t: Table, atk: Perm[]) {
  const i = t.active; if (!atk.length) return
  recalc(t)
  for (const p of [...atk]) { const f = scriptOf(p)?.atk; if (f) fire(t, p, i, () => f(t, p, i)) }
  for (const p of t.seats[i].bf) { const f = scriptOf(p)?.atkAll; if (f) fire(t, p, i, () => f(t, p, i, atk)) }
}
export function blocks(t: Table) { t.seats.forEach((s, i) => { for (const p of s.bf) { const f = p.blk !== undefined && scriptOf(p)?.blk; if (f) fire(t, p, i, () => f(t, p, i)) } }) }
export function combatHit(t: Table, p: Perm, i: number, _o: number, n: number) { if (n <= 0) return; const h = scriptOf(p)?.hit; if (h) fire(t, p, i, () => h(t, p, i)); for (const q of t.seats[i].bf) { const f = scriptOf(q)?.hitAny; if (f) fire(t, q, i, () => f(t, q, i, p)) } }
export function phase(t: Table, ph: PhaseT) {
  const k = ph === 'upkeep' ? 'up' : ph === 'combat' ? 'boc' : ph === 'end' ? 'end' : null; if (!k) return
  for (const p of [...t.seats[t.active].bf]) { const f = scriptOf(p)?.[k]; if (f) fire(t, p, t.active, () => f(t, p, t.active)) }
}

/* ---------- the stack ---------- */
const AIMED = new Set(['hit', 'pump', 'negate', 'control', 'ctr'])
const spellFx = (t: Table, i: number, c: CardDef, pick?: string) => c.type === 'instant' || c.type === 'sorcery' ? collect(() => spellOps(t, i, c, pick)) : []
/** A spell that needs a target and has none cannot be cast. */
export const noTarget = (t: Table, i: number, c: CardDef) => spellFx(t, i, c).some(f => ((f.op === 'hit' && !f.may) || f.op === 'negate') && !OPS[f.op].opts!(t, f).length)
export function putSpell(t: Table, i: number, c: CardDef, pick?: string, cmd?: number) {
  const it: Item = { id: t.uid++, i, kind: 'spell', name: c.name, fx: spellFx(t, i, c, pick), n: 1, ok: [], cmd }
  ;(t.stack ||= []).push(it)
  cast(t, i, c)
  it.fx.forEach((f, n) => { if (AIMED.has(f.op)) { if (f.op === 'negate') f.u = it.id; if (!f.pick) (t.q ||= []).push({ op: 'aim', i, u: it.id, n, c: c.name }) } })
}
/** Instants and flash cards a player could use right now. */
export const answers = (t: Table, k: number) => { const s = t.seats[k]; return s.hand.some(n => { const c = card(n); return !!c && (c.type === 'instant' || (c.type !== 'land' && !!c.kw?.includes('flash'))) && castable(c, t, k) && canPay(s, c.cost) && (c.type !== 'instant' || ((!!c.effect || !!front(c.name)?.spell || isCounter(c)) && !noTarget(t, k, c))) }) }
/** One step for the top item: the next player answers or passes; when all have passed it resolves. */
function advance(t: Table) {
  const top = t.stack!.at(-1)!, N = t.seats.length
  for (let d = 0; d < N; d++) {
    const k = (t.active + d) % N, s = t.seats[k]; if (s.lost || s.kind === 'off' || k === top.i || top.ok.includes(k)) continue
    if (s.kind === 'human') { if (s.skip !== stamp(t) && answers(t, k)) { t.prio = k; return } }
    else if (top.kind === 'spell' && worthCounter(t, k, top.i, card(top.name)!)) {
      const j = s.hand.findIndex(n => isCounter(card(n)) && canPay(s, card(n)!.cost)); if (j >= 0 && castFromHand(t, k, j, false, 'k' + top.id).ok) return
    }
    top.ok.push(k)
  }
  t.stack!.pop(); const below = t.stack!.at(-1); if (below) below.ok = []
  const s = t.seats[top.i]; if (s.lost) return
  t.q ||= []
  if (top.kind !== 'spell') { for (let k = 0; k < top.n; k++) t.q.push(...structuredCloneFx(top.fx)); return }
  const c = card(top.name)!
  if (c.type === 'instant' || c.type === 'sorcery') { t.q.push(...top.fx); s.gy.push(top.name); return }
  const p = newPerm(t, top.name, top.cmd !== undefined ? { cmd: true } : {}); s.bf.push(p); log(t, top.i, 'zone', `${top.name} entra in campo.`); enter(t, p, top.i)
}
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1)
const structuredCloneFx = (a: Fx[]) => a.map(f => ({ ...f }))
/** The table in play: one step of the stack. Returns false when there is nothing to do or somebody has to choose. */
export function tick(t: Table) { if (!t.stack?.length || t.ask || t.prio != null) return false; hold(() => advance(t)); flush(t); return true }
export function pass(t: Table, k: number, allTurn = false) { if (t.prio !== k) return; t.prio = null; t.stack?.at(-1)?.ok.push(k); if (allTurn) t.seats[k].skip = stamp(t) }
const who = (t: Table, k?: string) => !k ? '' : k[0] === 's' ? t.seats[+k.slice(1)]?.name : k[0] === 'k' ? t.stack?.find(x => x.id === +k.slice(1))?.name : k[0] === 'u' ? (() => { const g = findPerm(t, parseInt(k.slice(1))); return g ? pname(g.p) : '' })() : ''
export const targetName = (t: Table, it: Item) => it.fx.map(f => who(t, f.pick)).filter(Boolean).join(', ')
/** What an item will do, in a few words. */
export function describe(it: Item): string {
  if (it.label) return it.label
  const d = (f: Fx): string => { const n = (f.n ?? 1) * it.n; return ({ draw: `Pesca ${n}`, tok: f.tok ? `Crea ${n} ${f.tok.name}${f.tok.art ? '' : ` ${f.tok.p}/${f.tok.t}`}` : '', hit: (f.m || []).map(m => ({ destroy: 'Distrugge', exile: 'Esilia', dmg: `${m.n} danni`, shrink: `-${m.n}/-${m.n}`, face: `${m.n} danni`, bounce: 'Fa tornare in mano', tap: 'Tappa', untap: 'Stappa' })[m.k]).filter((x, k, a) => a.indexOf(x) === k).join(' o '), ctr: `${n} segnalini +1/+1`, ctrAll: 'Segnalini +1/+1 alle tue creature', sweep: 'Spazza il campo', mill: `Macina ${n}`, discOpp: 'Fa scartare', edictAll: 'Fa sacrificare una creatura', prolif: 'Prolifera', negate: 'Neutralizza una magia', choose: 'Scegli un modo', attach: 'Si assegna a una creatura', maybe: f.then ? d(f.then) : '', buffAll: f.e ? `Creature: ${sgn(f.e)}` : '', self: f.e ? cap1(sgn(f.e)) : '', gain: `Guadagna ${n} PV`, lose: `Perde ${n} PV`, drain: `${f.one ? 'Un avversario perde' : 'Ogni avversario perde'} ${n} PV${f.g ? ` e tu ne guadagni ${f.g * it.n}` : ''}`, token: `Crea ${n} pedin${n > 1 ? 'e' : 'a'}`, blood: `Crea ${n} Sangue`, counter: 'Segnalino +1/+1', counters: 'Segnalino +1/+1 su ogni tuo Vampiro', edict: 'Sacrifica una creatura', rean: 'Rianima una creatura', regrow: 'Riprende una carta dal cimitero', tutor: 'Cerca una carta', scry: 'Profetizza 1', pump: f.e ? `Una creatura ${sgn(f.e)}` : '', blink: 'Fa rientrare i tuoi permanenti', ringExile: 'Esilia un artefatto o incantesimo', control: 'Prende il controllo di una creatura', demon: 'Un Vampiro attaccante diventa Demone', henrika: 'Scegli un modo', pay: f.then ? `Puoi pagare: ${d(f.then).toLowerCase()}` : '', sac: f.then ? `Sacrifica: ${d(f.then).toLowerCase()}` : 'Sacrifica una creatura', discard: 'Scarta una carta', sorin6: 'Distrugge fino a tre creature e le prende', lifelinkAll: 'Legame vitale alle tue creature' } as Record<string, string>)[f.op] || '' }
  return [...new Set(it.fx.map(d).filter(Boolean))].join(', ')
}

/* ---------- resolution ---------- */
export function flush(t: Table) {
  if (busy || holding) return
  busy = true
  try {
    t.q ||= []; t.stack ||= []
    let g = 0
    for (; g < 4000 && !t.ask; g++) {
      if (t.seats.some(s => !s.lost && s.kind !== 'off' && (s.life <= 0 || s.poison >= 10))) checkLoss(t)
      const f = t.q.shift()
      if (f) { if (!t.seats[f.i].lost) step(t, f); continue }
      recalc(t)
      const dead = t.seats.flatMap(s => creatures(s).filter(p => tg(p) <= 0).map(p => p.uid)), gone = t.seats.flatMap(s => s.bf.filter(p => p.exi && !s.bf.some(q => isV(q) && /Legendary/.test(def(q)?.typeLine || ''))).map(p => p.uid))
      if (dead.length || gone.length) { for (const u of gone) leave(t, u, 'ex'); if (dead.length) killAll(t, dead); continue }
      if (t.tr?.length) {   // triggers: the active player's go on first; each player's resolve in the order they happened
        const N = t.seats.length, tr = t.tr.filter(x => !t.seats[x.i].lost).reverse().sort((a, b) => (a.i - t.active + N) % N - (b.i - t.active + N) % N)
        t.tr = []; t.stack.push(...tr); continue
      }
      if (t.live || !t.stack.length) break
      advance(t)
    }
    if (g >= 4000) { log(t, null, 'info', 'Ciclo di inneschi interrotto.'); t.q = []; t.stack = []; t.tr = [] }
  } finally { busy = false }
  checkLoss(t)
}
function step(t: Table, f: Fx) {
  const op = OPS[f.op], who = f.by ?? f.i
  if (!op.opts) return op.run(t, f, '')
  const o = op.opts(t, f); if (!o.length) { if (f.pick) log(t, f.i, 'info', `${f.c || 'Effetto'}: il bersaglio non è più legale.`); return }
  if (f.pick) { const k = o.find(x => x.k === f.pick); if (k) op.run(t, f, k.k); else log(t, f.i, 'info', `${f.c || 'Effetto'}: il bersaglio non è più legale.`); return }
  if (t.seats[who].kind === 'human') {
    if (o.length === 1 && !f.may) return op.run(t, f, o[0].k)
    t.ask = { i: who, text: op.text || '', may: !!f.may, opts: (o[0].k[0] === 'u' ? [...o].sort((a, b) => b.s - a.s) : o).map(({ k, l }) => ({ k, l })), fx: f }; return
  }
  const b = o.reduce((a, x) => x.s > a.s ? x : a); if (f.may && b.s <= 0) return
  op.run(t, f, b.k)
}
/** A player's choice for the pending question; null declines. */
export function answer(t: Table, k: string | null) { const a = t.ask; if (!a) return; t.ask = null; if (k !== null) OPS[a.fx.op].run(t, a.fx, k); flush(t) }

/** Queue what an instant or sorcery does. Returns whether its whole text is covered. */
export function spellOps(t: Table, i: number, c: CardDef, pick?: string) {
  const s = front(c.name), box = sink || (t.q ||= []), n = box.length, e = c.effect
  if (s?.spell) s.spell(t, i)
  else if (isCounter(c)) Q(t, i, 'negate', { c: c.name })
  else if (e) {
    if (e.kind === 'draw') Q(t, i, 'draw', { n: e.amount })
    else if (e.kind === 'gain') Q(t, i, 'gain', { n: e.amount })
    else if (e.kind === 'pump') Q(t, i, 'pump', { e: [e.amount, e.amount] })
    else if (e.kind === 'destroy') Q(t, i, 'hit', { c: c.name, m: [{ k: /Exile target/.test(c.oracle) ? 'exile' : 'destroy', f: 'Creature' }] })
    else Q(t, i, 'hit', { c: c.name, m: [...(e.target === 'opp' ? [] : [{ k: 'dmg' as const, f: 'Creature', n: e.amount }]), ...(e.target === 'any' || e.target === 'opp' ? [{ k: 'face' as const, n: e.amount }] : [])] })
  }
  if (pick && box[n]) box[n].pick = pick
  return !!s?.spell || isCounter(c) || (!!e && c.sim === 0)
}

/* ---------- activated abilities ---------- */
export interface Abil { k: string; l: string; s: number }
export function abilities(t: Table, i: number): Abil[] {
  const s = t.seats[i], out: Abil[] = [], main = t.active === i && (t.phase === 'main1' || t.phase === 'main2')
  if (s.lost || t.ask) return out   // during another player's item too: abilities can be used in response
  for (const p of s.bf) scriptOf(p)?.acts?.forEach((a, j) => {
    if (a.tap && (p.tapped || (isCreature(p) && p.sick && !has(p, 'haste')))) return
    if ((a.sorc && !main) || (a.ok && !a.ok(t, p, i))) return
    if (a.cost) { if (a.tap) p.tapped = true; const ok = canPay(s, parseCost(a.cost)); if (a.tap) p.tapped = false; if (!ok) return }
    out.push({ k: `${p.uid}.${j}`, l: `${pname(p)}: ${a.l}${p.name === "Bolas's Citadel" && !j ? `: ${s.lib[0]}` : ''}${a.cost ? ` (${a.cost})` : ''}`, s: a.ai?.(t, p, i) ?? 0 })
  })
  if (main && s.gl && s.gy.includes('Oathsworn Vampire') && canPay(s, parseCost('{1}{B}'))) out.push({ k: 'oath', l: 'Oathsworn Vampire: lancia dal cimitero ({1}{B})', s: 6 })
  if (s.gy.includes('Falkenrath Forebear') && bloods(t, i).length >= 2 && canPay(s, parseCost('{B}'))) out.push({ k: 'fore', l: 'Falkenrath Forebear: torna dal cimitero ({B}, due Sangue)', s: 5 })
  return out
}
export function activate(t: Table, i: number, k: string): boolean {
  const s = t.seats[i]; if (!abilities(t, i).some(a => a.k === k)) return false
  const fromGy = (n: string) => s.gy.splice(s.gy.indexOf(n), 1)
  if (k === 'oath') { pay(s, parseCost('{1}{B}')); fromGy('Oathsworn Vampire'); log(t, i, 'cast', `${s.name} lancia Oathsworn Vampire dal cimitero.`); putSpell(t, i, card('Oathsworn Vampire')!) }
  else if (k === 'fore') { pay(s, parseCost('{B}')); for (const b of bloods(t, i).slice(0, 2)) leave(t, b.uid, 'gy'); fromGy('Falkenrath Forebear'); const p = newPerm(t, 'Falkenrath Forebear'); s.bf.push(p); enter(t, p, i) }
  else {
    const [u, j] = k.split('.').map(Number), p = findPerm(t, u)!.p, a = scriptOf(p)!.acts![j]
    if (a.tap) p.tapped = true
    if (a.cost) pay(s, parseCost(a.cost))
    log(t, i, 'bot', `${s.name} attiva ${pname(p)}: ${a.l}.`); 
    const name = pname(p), fx = collect(() => a.run(t, p, i))
    if (JSON.stringify(fx).includes('"op":"mana"')) (t.q ||= []).push(...fx)   // mana abilities do not use the stack
    else if (fx.length) (t.stack ||= []).push({ id: t.uid++, i, kind: 'abil', name, label: a.l, fx, n: 1, ok: [], u })
  }
  t.n = (t.n || 0) + 1; if (t.prio === i) t.prio = null
  recalc(t); flush(t); return true
}
/** Rule-based bots use whatever ability looks good, best first. */
export function botActs(t: Table, i: number) { for (let g = 0; g < 8; g++) { const a = abilities(t, i).filter(a => a.s > 1).sort((a, b) => b.s - a.s)[0]; if (!a || !activate(t, i, a.k) || t.live) return } }
