/* Card effects: one check per mechanic, then every scripted card is played on random boards looking for crashes.
   Run: npm run test:effects */
import { readFileSync } from 'node:fs'
import { loadDB, findCard, CARDS } from '../src/cards'
import { type Table, type Perm, newTable, newPerm, genDeck, castFromHand, declareAttack, resolveCombat, enterPhase, findPerm, leave, killAll, pw, tg, has, canBlock, castCommander, canAttack } from '../src/table'
import { abilities, activate, answer, enter, flush, recalc, scripted, gain, tick, pass, answers } from '../src/effects'
const VAMPIRES: string[] = ["Edgar Markov", "Abrade", "Animate Dead", "Arcane Signet", "Beseech the Queen", "Bleed Dry", "Blood Artist", "Blood Crypt", "Bloodfell Caves", "Bloodghast", "Bloodletter of Aclazotz", "Bloodline Keeper", "Bloodline Necromancer", "Bloodmad Vampire", "Bloodvial Purveyor", "Bolas's Citadel", "Captivating Vampire", "Champion of Dusk", "Clavileño, First of the Blessed", "Collective Brutality", "Command Tower", "Crossway Troublemakers", "Cruel Celebrant", "Dark Ritual", "Depopulate", "Desolate Mire", "Diabolic Tutor", "Dragonskull Summit", "Drana, Liberator of Malakir", "Drana, the Last Bloodchief", "Edgar's Awakening", "Edgar, Charmed Groom", "Evolving Wilds", "Exquisite Blood", "Falkenrath Forebear", "Falkenrath Pit Fighter", "Farewell", "Grave Pact", "Henrika Domnathi", "Indulgent Aristocrat", "Indulging Patrician", "Infernal Grasp", "Isolated Chapel", "Leonin Relic-Warder", "Markov Baron", "Markov Purifier", "Markov Waltzer", "Mind Stone", "Mortify", "Mountain", "Nomad Outpost", "Nullpriest of Oblivion", "Oathsworn Vampire", "Olivia, Crimson Bride", "Ominous Asylum", "Path of Ancestry", "Peer into the Abyss", "Phyrexian Altar", "Plains", "Restless Bloodseeker", "Rugged Prairie", "Sanguine Bond", "Shadowblood Ridge", "Shattered Sanctum", "Smoldering Marsh", "Sol Ring", "Stensia Masquerade", "Stromkirk Captain", "Sundown Pass", "Swamp", "Tainted Peak", "Temple of Malice", "Tocasia's Welcome", "Uncharted Haven", "Vampire Gourmand", "Vampire Nighthawk", "Vampire Scrivener", "Vampire Socialite", "Village Rites", "Viscera Seer", "Vito, Thorn of the Dusk Rose", "Voldaren Bloodcaster", "Voldaren Estate", "Welcoming Vampire", "Sorin, Lord of Innistrad", "Forerunner of the Legion"]
Object.assign(globalThis, { window: globalThis, addEventListener() {}, dispatchEvent() {} })
;(0, eval)(readFileSync('cards.js', 'utf8'))
await loadDB()
const D = genDeck(findCard('Edgar Markov')!, 'edh').map(e => ({ name: e.card.name, n: e.n }))
const table = (n = 3, kind: 'bot' | 'human' = 'bot'): Table => {
  const t = newTable(Array.from({ length: n }, (_, i) => ({ name: 'P' + i, kind: i ? 'bot' : kind, profile: 'hard', cmds: ['Edgar Markov'], deck: D, deckName: '' })), 'edh', 3, 'x')
  t.started = true; t.active = 0; t.turn = 8; t.phase = 'main1'
  for (const s of t.seats) { s.ready = true; s.lib.push(...s.hand); s.hand = []; s.cmds = [] }
  return t
}
const put = (t: Table, i: number, n: string, x: Partial<Perm> = {}) => { if (!findCard(n)) throw Error(n); const p = newPerm(t, n, { sick: false, ...x }); t.seats[i].bf.push(p); recalc(t); return p }
const mana = (t: Table, i = 0, k = 4) => { for (let j = 0; j < k; j++) for (const n of ['Swamp', 'Plains', 'Mountain']) put(t, i, n) }
const cast = (t: Table, n: string, pick?: string) => { t.seats[0].hand.push(n); return castFromHand(t, 0, t.seats[0].hand.length - 1, false, pick) }
const toks = (t: Table, i = 0, n = 'Vampire') => t.seats[i].bf.filter(p => p.token?.name === n).length
const hitWith = (t: Table, p: Perm, o = 1) => { t.phase = 'combat'; p.atk = o; declareAttack(t); for (const s of t.seats) s.ready = true; resolveCombat(t) }
let bad = 0
const ok = (n: string, c: boolean, i: unknown = '') => { if (!c) { bad++; console.log('FAIL', n, JSON.stringify(i)) } }
const T = (n: string, f: () => void) => { try { f() } catch (e) { bad++; console.log('CRASH', n, (e as Error).stack?.split('\n').slice(0, 4).join(' | ')) } }

T('eminence', () => { const t = table(); mana(t); t.seats[0].cmds = [{ name: 'Edgar Markov', zone: true, casts: 0 }]; cast(t, 'Blood Artist'); ok('eminence makes a token', toks(t) === 1); castCommander(t, 0, 0); ok('not for himself', toks(t) === 1); const e = t.seats[0].bf.find(p => p.cmd)!; hitWith(t, e); ok('Edgar attack counters', e.p1 === 1 && t.seats[0].bf.find(p => p.name === 'Blood Artist')!.p1 === 1) })
T('lords', () => { const t = table(); const a = put(t, 0, 'Vampire Nighthawk'); put(t, 0, 'Stromkirk Captain'); put(t, 0, 'Captivating Vampire'); ok('two lords', pw(a) === 4 && tg(a) === 5 && has(a, 'first')); leave(t, t.seats[0].bf[1].uid, 'gy'); ok('lord gone', pw(a) === 3 && !has(a, 'first')) })
T('artist', () => { const t = table(); put(t, 0, 'Blood Artist'); put(t, 0, 'Cruel Celebrant'); const a = put(t, 1, 'Craw Wurm'), b = put(t, 0, 'Bloodghast'); killAll(t, [a.uid, b.uid]); flush(t); ok('drains', t.seats[0].life === 43 && t.seats[1].life + t.seats[2].life === 76, t.seats.map(s => s.life)) })
T('wipe', () => { const t = table(); mana(t); put(t, 0, 'Blood Artist'); for (let k = 0; k < 3; k++) put(t, 1, 'Craw Wurm'); cast(t, 'Depopulate'); ok('artist sees everything die', t.seats[0].life === 44 && !t.seats[1].bf.length, t.seats[0].life) })
T('loop', () => { const t = table(); put(t, 0, 'Exquisite Blood'); put(t, 0, 'Sanguine Bond'); gain(t, 0, 1); flush(t); ok('Exquisite Blood loop wins', t.seats[1].lost && t.seats[2].lost && !t.seats[0].lost) })
T('relic', () => { const t = table(); mana(t); put(t, 0, 'Blood Artist'); t.seats[0].gy = ['Leonin Relic-Warder']; cast(t, 'Animate Dead'); ok('Relic-Warder loop wins', t.seats[1].lost && t.seats[2].lost, [t.seats.map(s => s.life), t.log.slice(-6).map(l => l.m)]) })
T('letter', () => { const t = table(); put(t, 0, 'Bloodletter of Aclazotz'); put(t, 0, 'Cruel Celebrant'); leave(t, put(t, 0, 'Bloodghast').uid, 'gy'); ok('doubles', t.seats[1].life === 38 && t.seats[0].life === 41) })
T('pact', () => { const t = table(); put(t, 0, 'Grave Pact'); put(t, 1, 'Craw Wurm'); put(t, 2, 'Craw Wurm'); leave(t, put(t, 0, 'Bloodghast').uid, 'gy'); ok('edict', !t.seats[1].bf.length && !t.seats[2].bf.length) })
T('land', () => { const t = table(); t.seats[0].gy = ['Bloodghast']; cast(t, 'Bloodfell Caves'); ok('landfall, tapped, life', t.seats[0].bf.length === 2 && t.seats[0].bf[0].tapped && t.seats[0].life === 41); t.seats[0].landPlayed = false; cast(t, 'Smoldering Marsh'); ok('tapped without basics', t.seats[0].bf.at(-1)!.tapped); cast(t, 'Dragonskull Summit'); ok('untapped with a Swamp', !t.seats[0].bf.at(-1)!.tapped) })
T('groom', () => { const t = table(); const g = put(t, 0, 'Edgar, Charmed Groom'); g.name = findCard(g.name)!.name; leave(t, g.uid, 'gy'); const c = t.seats[0].bf[0]; ok('coffin', c?.tf?.name === "Edgar Markov's Coffin"); for (let k = 0; k < 3; k++) enterPhase(t, 'upkeep'); ok('three tokens and back', toks(t) === 3 && !c.tf) })
T('keeper', () => { const t = table(); mana(t); const k = put(t, 0, 'Bloodline Keeper'); ok('keeper ability', activate(t, 0, k.uid + '.0') && toks(t) === 1); for (let j = 0; j < 3; j++) put(t, 0, 'Vampire Nighthawk'); ok('flip', activate(t, 0, k.uid + '.1') && pw(k) === 5 && pw(t.seats[0].bf.at(-1)!) === 4) })
T('mana', () => { const t = table(); put(t, 0, 'Sol Ring'); put(t, 0, 'Swamp'); ok('Sol Ring pays two', cast(t, 'Mind Stone').ok && t.seats[0].bf.filter(p => p.tapped).length === 1); t.seats[0].bf = []; put(t, 0, 'Swamp'); cast(t, 'Dark Ritual'); ok('ritual', t.seats[0].pool?.length === 3 && cast(t, 'Vampire Nighthawk').ok && !t.seats[0].pool!.length) })
T('menace', () => { const t = table(); const a = put(t, 0, 'Nullpriest of Oblivion'), b = put(t, 1, 'Craw Wurm'); t.phase = 'combat'; a.atk = 1; t.seats[1].kind = 'human'; declareAttack(t); b.blk = a.uid; resolveCombat(t); ok('one blocker is not enough', t.seats[1].life === 38, t.seats[1].life) })
T('keywords', () => { const k = (n: string) => findCard(n)!.kw!; ok('flash', k('Snapcaster Mage').includes('flash')); ok('defender', k('Wall of Omens').includes('defender') && !canAttack(newPerm(table(), 'Wall of Omens', { sick: false }))); ok('hexproof', k('Slippery Bogle').includes('hexproof')); ok('indestructible', k('Darksteel Myr').includes('indestructible')); ok('ward', k('Tolarian Terror').includes('ward')); ok('undying', k('Young Wolf').includes('undying')); ok('not from granted text', !k('Lightning Greaves').includes('shroud')); const t = table(); ok('noblock', !canBlock(put(t, 0, 'Bloodghast'), put(t, 1, 'Craw Wurm'))); const y = put(t, 0, 'Young Wolf'); leave(t, y.uid, 'gy'); ok('undying returns', t.seats[0].bf.some(p => p.name === 'Young Wolf' && p.p1 === 1)); mana(t); const m = put(t, 1, 'Darksteel Myr'); cast(t, 'Infernal Grasp', 'u' + m.uid); ok('indestructible survives', !!findPerm(t, m.uid)) })
T('human', () => { const t = table(3, 'human'); mana(t); const a = put(t, 1, 'Craw Wurm'); put(t, 2, 'Serra Angel'); cast(t, 'Infernal Grasp'); ok('human is asked', t.ask?.opts.length === 2 && JSON.parse(JSON.stringify(t)).ask.fx.op === 'aim'); answer(t, 'u' + a.uid); ok('chosen target dies, then life', !findPerm(t, a.uid) && t.seats[0].life === 38 && !t.ask) })
T('seer tutor scry', () => { const t = table(3, 'human'); mana(t); cast(t, 'Diabolic Tutor'); ok('tutor list', (t.ask?.opts.length || 0) > 30); answer(t, t.ask!.opts[0].k); ok('tutored', t.seats[0].hand.length === 1) })
T('lathril', () => { const t = table(); const l = put(t, 0, 'Lathril, Blade of the Elves'); hitWith(t, l); ok('tokens', toks(t, 0, 'Elf Warrior') === 2); const k = put(t, 0, 'Krenko, Mob Boss'); activate(t, 0, k.uid + '.0'); ok('goblins', toks(t, 0, 'Goblin') === 1) })
T('drana', () => { const t = table(); const d = put(t, 0, 'Drana, Liberator of Malakir'), w = put(t, 0, 'Oathsworn Vampire'); w.atk = 1; hitWith(t, d); ok('first strike bonus counts', t.seats[1].life === 40 - 2 - 3, t.seats[1].life) })
T('sorin', () => { const t = table(); mana(t, 0, 5); cast(t, 'Sorin, Lord of Innistrad'); const s = t.seats[0].bf.at(-1)!; ok('+1 once a turn', activate(t, 0, s.uid + '.0') && s.loy === 4 && toks(t) === 1 && !abilities(t, 0).some(a => a.k.startsWith(s.uid + '.'))) })
T('control', () => { const t = table(); const w = put(t, 1, 'Craw Wurm'); const c = put(t, 0, 'Captivating Vampire'); for (let k = 0; k < 4; k++) put(t, 0, 'Vampire Nighthawk'); activate(t, 0, c.uid + '.0'); ok('steals', t.seats[0].bf.includes(w)); leave(t, w.uid, 'gy'); ok('back to its owner', t.seats[1].gy.includes('Craw Wurm')) })

/* the stack, on a live table */
const run = (t: Table) => { let n = 0; while (tick(t) && n++ < 200); return n }
T('stack order', () => { const t = table(2); t.live = true; mana(t); t.seats[0].cmds = [{ name: 'Edgar Markov', zone: true, casts: 0 }]; cast(t, 'Blood Artist'); ok('spell waits under its trigger', t.stack!.length === 2 && t.stack![1].kind === 'trig' && !t.seats[0].bf.some(p => p.name === 'Blood Artist')); tick(t); ok('token first', toks(t) === 1 && t.stack!.length === 1); run(t); ok('then the spell', t.seats[0].bf.some(p => p.name === 'Blood Artist') && !t.stack!.length) })
T('human counters', () => { const t = table(2, 'human'); t.live = true; t.active = 1; mana(t, 1); for (let k = 0; k < 3; k++) put(t, 0, 'Island'); t.seats[0].hand = ['Counterspell']; t.seats[1].hand = ['Craw Wurm']; for (let k = 0; k < 6; k++) put(t, 1, 'Forest'); castFromHand(t, 1, 0); run(t); ok('asked to answer', t.prio === 0 && answers(t, 0)); ok('cast', castFromHand(t, 0, 0).ok); if (t.ask) answer(t, t.ask.opts[0].k); run(t); ok('countered', t.seats[1].gy.includes('Craw Wurm') && !t.seats[1].bf.some(p => p.name === 'Craw Wurm')) })
T('human passes', () => { const t = table(2, 'human'); t.live = true; t.active = 1; for (let k = 0; k < 6; k++) put(t, 1, 'Forest'); put(t, 0, 'Island'); put(t, 0, 'Island'); t.seats[0].hand = ['Counterspell']; t.seats[1].hand = ['Craw Wurm']; castFromHand(t, 1, 0); run(t); pass(t, 0); run(t); ok('resolves after passing', t.seats[1].bf.some(p => p.name === 'Craw Wurm')) })
T('bot counters', () => { const t = table(2); t.live = true; t.seats[0].kind = 'human'; for (let k = 0; k < 6; k++) put(t, 0, 'Forest'); put(t, 1, 'Island'); put(t, 1, 'Island'); t.seats[1].hand = ['Counterspell']; cast(t, 'Craw Wurm'); run(t); ok('bot counterspell', t.seats[0].gy.includes('Craw Wurm') && t.seats[1].gy.includes('Counterspell')) })
T('fizzle', () => { const t = table(2, 'human'); t.live = true; mana(t); const w = put(t, 1, 'Craw Wurm'); put(t, 1, 'Serra Angel'); cast(t, 'Murder'); answer(t, 'u' + w.uid); leave(t, w.uid, 'gy'); run(t); ok('illegal target does nothing', t.seats[1].bf.some(p => p.name === 'Serra Angel')) })
/* compiled text */
T('compiled', () => {
  const t = table(2); mana(t, 0, 8); for (let k = 0; k < 8; k++) { put(t, 0, 'Forest'); put(t, 0, 'Island') }
  cast(t, 'Elvish Visionary'); ok('etb draw', t.seats[0].hand.length === 1); cast(t, 'Glorious Anthem'); ok('anthem', pw(t.seats[0].bf.find(p => p.name === 'Elvish Visionary')!) === 2)
  const g = (cast(t, 'Bonesplitter'), t.seats[0].bf.at(-1)!), v = t.seats[0].bf.find(p => p.name === 'Elvish Visionary')!; activate(t, 0, abilities(t, 0).find(a => a.l.includes('Equipaggia'))!.k); ok('equip', g.att === v.uid && pw(v) === 4, pw(v)); leave(t, v.uid, 'gy'); ok('equipment stays', t.seats[0].bf.includes(g) && g.att === undefined)
  put(t, 1, 'Craw Wurm'); cast(t, 'Pacifism'); ok('aura on an enemy', t.seats[0].bf.at(-1)!.att === t.seats[1].bf[0].uid)
  cast(t, 'Strike It Rich'); ok('treasure', t.seats[0].bf.some(p => p.token?.name === 'Treasure')); const u = table(2); u.seats[0].bf = [newPerm(u, 'Treasure', { token: { name: 'Treasure', p: 0, t: 0, kw: [], art: true } })]; ok('treasure pays and goes', cast(u, 'Llanowar Elves').ok && !u.seats[0].bf.some(p => p.token))
})

/* every card of the sample, for a bot and for a human answering at random */
const START = ['Glissa, the Traitor', 'Rorix Bladewing', 'Brago, King Eternal', 'Zurgo Helmsmasher', 'Krenko, Mob Boss', "Atraxa, Praetors' Voice", 'Lathril, Blade of the Elves', 'Atlas, Sizable Stooge', 'Azorius Skyguard', 'Baleful Strix', 'Ashen Monstrosity']
let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const left: string[] = []
for (const n of [...new Set([...VAMPIRES, ...START])]) {
  const c = findCard(n)!; if (!scripted(c.name) && c.oracle && c.sim > 0 && c.type !== 'land') left.push(n)
  for (const kind of ['bot', 'human'] as const) for (let k = 0; k < 3; k++) T(n + ' ' + kind, () => {
    const t = table(3, kind); mana(t, 0, 6); const reply = () => { for (let g = 0; t.ask && g < 60; g++) { const o = t.ask.opts; answer(t, t.ask.may && rnd() < 0.3 ? null : o[Math.floor(rnd() * o.length)].k) } if (t.ask) t.ask = null }
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 6; j++) { const m = VAMPIRES[Math.floor(rnd() * VAMPIRES.length)], d = findCard(m)!; if (d.type === 'creature' || d.type === 'other') { const p = put(t, i, d.name); if (rnd() < 0.3) { enter(t, p, i); flush(t); reply() } } else t.seats[i].gy.push(d.name) } t.seats[i].gy.push('Vampire Nighthawk'); t.seats[i].hand.push('Swamp', 'Blood Artist') }
    cast(t, c.name); reply()
    for (const a of abilities(t, 0)) { activate(t, 0, a.k); reply() }
    for (const ph of ['upkeep', 'combat'] as const) { enterPhase(t, ph); reply() }
    for (const p of t.seats[0].bf) if (canAttack(p)) p.atk = 1
    declareAttack(t); reply(); resolveCombat(t); reply(); enterPhase(t, 'end'); reply()
    const ids = t.seats.flatMap(s => s.bf.map(p => p.uid)); if (new Set(ids).size !== ids.length) throw Error('duplicate permanent')
    if (t.q?.length) throw Error('stuck queue')
  })
}
/* a wide sample of automatically read cards */
const auto = CARDS.filter(c => c.legal && c.type !== 'land' && c.sim > 0 && !c.name.includes(' // ') && scripted(c.name))
for (let k = 0; k < auto.length; k += 3) { const c = auto[k]; T(c.name, () => {
  const t = table(3, k % 2 ? 'human' : 'bot'); mana(t, 0, 5); for (let j = 0; j < 5; j++) { put(t, 0, 'Forest'); put(t, 0, 'Island') }
  const reply = () => { for (let g = 0; t.ask && g < 60; g++) { const o = t.ask.opts; answer(t, t.ask.may && rnd() < 0.3 ? null : o[Math.floor(rnd() * o.length)].k) } if (t.ask) throw Error('endless question') }
  for (let i = 0; i < 3; i++) { put(t, i, 'Craw Wurm'); put(t, i, 'Serra Angel'); put(t, i, 'Mind Stone'); t.seats[i].gy.push('Blood Artist', 'Murder'); t.seats[i].hand.push('Swamp', 'Blood Artist') }
  cast(t, c.name); reply(); for (const p of t.seats[0].bf) p.sick = false
  for (const a of abilities(t, 0).slice(0, 6)) { activate(t, 0, a.k); reply() }
  for (const ph of ['upkeep', 'combat'] as const) { enterPhase(t, ph); reply() }
  for (const p of t.seats[0].bf) if (canAttack(p)) p.atk = 1
  declareAttack(t); reply(); resolveCombat(t); reply(); enterPhase(t, 'end'); reply()
  if (t.q?.length || t.stack?.length) throw Error('stuck')
}) }
console.log(`${auto.length} cards read automatically`)
console.log(bad ? `${bad} failed` : 'effects ok', '· without script:', left.join(', ') || 'none')
process.exit(bad ? 1 : 0)
