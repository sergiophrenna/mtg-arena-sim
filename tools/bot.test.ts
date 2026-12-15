/* Positions with a known right answer for the master bot, plus legality, privacy and speed checks.
   Run: npm run test:bot */
import { readFileSync } from 'node:fs'
import { loadDB, findCard } from '../src/cards'
import { type Table, newTable, newPerm, genDeck, type Fmt, type Perm, log, pw } from '../src/table'
import { apply, job, jobCards, options, search, thinker, view } from '../src/search'

;Object.assign(globalThis, { window: globalThis, addEventListener() {}, dispatchEvent() {} })
;(0, eval)(readFileSync('cards.js', 'utf8'))
await loadDB()
const CMD = ['Rorix Bladewing', 'Glissa, the Traitor', 'Brago, King Eternal', 'Krenko, Mob Boss']
const deckOf = (n: string, f: Fmt) => genDeck(findCard(n)!, f).map(e => ({ name: e.card.name, n: e.n }))
const DECKS = CMD.map(n => deckOf(n, 'edh'))
const table = (players = 4, seed = 1): Table => {
  const t = newTable(Array.from({ length: players }, (_, i) => ({ name: 'P' + i, kind: i ? 'human' : 'bot', profile: 'master', cmds: [CMD[i]], deck: DECKS[i], deckName: '' })), 'edh', seed, 'x')
  t.started = true; t.active = 0; t.turn = 6; t.phase = 'main1'
  for (const s of t.seats) { s.ready = true; s.lib.push(...s.hand); s.hand = [] }
  return t
}
const put = (t: Table, i: number, n: string, x: Partial<Perm> = {}) => { if (!findCard(n)) throw Error(n); const p = newPerm(t, n, { sick: false, ...x }); t.seats[i].bf.push(p); return p }
const many = (t: Table, i: number, n: string, k: number, x: Partial<Perm> = {}) => Array.from({ length: k }, () => put(t, i, n, x))
const decide = (t: Table, me = 0, iters = 400, seed = 7) => { const j = job(t, me, 1e9); return search(j.v, me, j.decks, { ms: 1e9, iters, seed }) }
let bad = 0
const ok = (name: string, c: boolean, info: unknown = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(info)) }

{ const t = table(2); t.phase = 'combat'; t.seats[1].life = 12; many(t, 0, 'Craw Wurm', 2)
  const c = decide(t); ok('attacks for lethal on an empty board', c.act.k === 'atk' && c.act.m.length === 2, c) }
{ const t = table(4); t.phase = 'combat'; t.seats[2].life = 6; put(t, 0, 'Craw Wurm'); for (const i of [1, 3]) put(t, i, 'Craw Wurm')
  const c = decide(t); ok('finishes the open player at a table of four', c.act.k === 'atk' && c.act.m.length === 1 && c.act.m[0][1] === 2, c) }
{ const t = table(2); t.phase = 'combat'; t.seats[1].cmdDmg['0|Rorix Bladewing'] = 15; t.seats[0].cmds[0].zone = false
  const r = put(t, 0, 'Rorix Bladewing', { cmd: true }); many(t, 1, 'Craw Wurm', 2)
  const c = decide(t); ok('kills with commander damage in the air', c.act.k === 'atk' && c.act.m.some(m => m[0] === r.uid), c) }
{ const t = table(2); t.phase = 'combat'; t.seats[0].life = 5; t.seats[1].life = 40; put(t, 0, 'Craw Wurm'); put(t, 1, 'Craw Wurm'); t.seats[1].bf[0].tapped = true
  const c = decide(t); ok('stays home when the attack would lose the race', c.act.k === 'atk' && !c.act.m.length, c) }
{ const t = table(2); t.active = 1; t.phase = 'combat'; t.declared = true; t.seats[0].ready = false; t.seats[0].life = 6
  put(t, 0, 'Llanowar Elves'); put(t, 1, 'Craw Wurm', { atk: 0, tapped: true })
  ok('master defender is asked to block', thinker(t) === 0)
  const c = decide(t); ok('chump blocks to survive', c.act.k === 'blk' && c.act.m.length === 1, c) }
{ const t = table(2); t.active = 1; t.phase = 'combat'; t.declared = true; t.seats[0].ready = false; t.seats[0].life = 40
  put(t, 0, 'Serra Angel'); put(t, 1, 'Colossal Dreadmaw', { atk: 0, tapped: true })
  const c = decide(t); ok('does not throw a good creature away at high life', c.act.k === 'blk' && !c.act.m.length, c) }
{ const t = table(2); t.active = 1; t.phase = 'combat'; t.declared = true; t.seats[0].ready = false
  put(t, 0, 'Craw Wurm'); put(t, 1, 'Serra Angel'); t.seats[1].bf[0].atk = 0; const g = put(t, 1, 'Kalonian Tusker', { atk: 0, tapped: true })
  const c = decide(t); ok('takes a free block', c.act.k === 'blk' && c.act.m.length === 1 && c.act.m[0][1] === g.uid, c) }
{ const t = table(4); many(t, 0, 'Swamp', 3); t.seats[0].hand = ['Murder']; t.seats[0].landPlayed = true
  put(t, 1, 'Llanowar Elves'); const k = put(t, 2, 'Serra Angel'); put(t, 3, 'Typhoid Rats')
  const c = decide(t); ok('removal goes to the biggest threat', c.act.k === 'kill' && c.act.uid === k.uid, c) }
{ const t = table(2); many(t, 0, 'Mountain', 1); t.seats[0].hand = ['Lightning Bolt']; t.seats[0].landPlayed = true; t.seats[1].life = 3; put(t, 1, 'Craw Wurm')
  const c = decide(t); ok('burns the player out', c.act.k === 'burn', c) }
{ const t = table(2); many(t, 0, 'Forest', 6); t.seats[0].hand = ['Craw Wurm']; t.seats[0].cmds[0].zone = false; t.seats[0].landPlayed = true; t.phase = 'main2'
  const c = decide(t); ok('spends its mana on a body', c.act.k === 'cast', c) }
{ const t = table(2); t.seats[0].hand = ['Forest', 'Craw Wurm']; const c = decide(t); ok('plays its land', c.act.k === 'land', c) }

/* privacy: swapping every hidden card must not change the decision */
{ const mk = (h: string) => { const t = table(3, 5); many(t, 0, 'Forest', 5); t.seats[0].hand = ['Craw Wurm', 'Llanowar Elves', 'Kalonian Tusker']; put(t, 1, 'Serra Angel'); for (const i of [1, 2]) { t.seats[i].hand = Array(5).fill(h); t.seats[i].lib = Array(60).fill(h) }; return t }
  const a = mk('Murder'), b = mk('Island'); b.seats[0].lib.reverse(); b.rs = 99
  ok('view hides hands, libraries and own library order', JSON.stringify(view(a, 0)) === JSON.stringify(view(b, 0)) && !JSON.stringify(view(a, 0).seats.slice(1)).includes('Murder'))
  ok('same decision whatever is hidden', decide(a).key === decide(b).key) }

/* random boards: every option offered is legal, the real table is untouched, time is respected */
{ let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  let illegal = 0, touched = 0, slow = 0, fewest = 1e9, n = 0, weight = 0; const times: number[] = []
  for (let k = 0; k < 60; k++) {
    const t = table(2 + k % 3, k + 1)
    for (const s of t.seats) { const i = t.seats.indexOf(s); for (const z of s.lib.splice(0, 8 + Math.floor(rnd() * 14))) { const c = findCard(z)!; if (c.type !== 'instant' && c.type !== 'sorcery') put(t, i, z) } s.hand = s.lib.splice(0, 1 + Math.floor(rnd() * 7)); s.life = 5 + Math.floor(rnd() * 36) }
    const ph = k % 3
    if (ph === 1) t.phase = 'combat'
    if (ph === 2) { t.active = 1; t.phase = 'combat'; t.declared = true; t.seats[0].ready = false; for (const p of t.seats[1].bf) if (pw(p) > 0) p.atk = 0; if (thinker(t) < 0) continue }
    const before = JSON.stringify(t)
    for (const o of options(t, 0)) { const x = structuredClone(t); if (!apply(x, 0, o.a)) { illegal++; if (illegal < 4) console.log('     ', o.key) } }
    const j = job(t, 0, 120); weight = Math.max(weight, JSON.stringify(jobCards(j)).length)
    const t0 = performance.now(), c = search(j.v, 0, j.decks, { ms: 120 }), dt = performance.now() - t0
    if (options(t, 0).length > 1) { fewest = Math.min(fewest, c.iters); times.push(c.iters / dt * 900); n++ }
    if (dt > 400) slow++
    if (JSON.stringify(t) !== before) touched++
  }
  ok('options are legal', illegal === 0, illegal); ok('search leaves the table alone', touched === 0); ok('keeps to its time', slow <= 2, slow)
  times.sort((a, b) => a - b)
  console.log(`     ${n} boards, imagined games in 0.9 s: median ${Math.round(times[n >> 1])}, worst ${Math.round(times[0])}; message ${Math.round(weight / 1024)} KB`) }
{ const t = table(2); log(t, 0, 'info', 'x'); ok('log works again after a search', t.log.at(-1)!.m === 'x') }
process.exit(bad ? 1 : 0)
