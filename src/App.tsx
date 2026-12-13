import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Swords, Shield, Moon, Feather, Zap, Skull, ChevronsRight, HeartPulse, Rabbit, Eye, ArrowUpToLine, Sparkles,
  Heart, Crown, Info, Flame, Play, Pause, SkipForward, FastForward, Dices, Settings2, RotateCcw, Undo2, Copy,
  Bot, User, Layers, Hand, Plus, Minus, Pencil, X, BarChart3, Crown as CrownI,
} from 'lucide-react'
import {
  ARCHETYPES, CARDS, type CardDef, type CardType, type Color, COLORS, type Entry, type KW, KWS, KW_IT, TYPE_IT, colorsOf, costStr, effectText,
  parseCost, type EffectKind, type TargetKind, type Format, deckFor, cardById,
} from './cards'
import {
  type Game, type PlayerCfg, type Perm, type Phase, PHASES, PHASE_IT, type LogE, type Target, type SimStats, newGame, advance, runTurn, runGame, simulate,
  canCast, cast, legalTargets, needsTarget, canAttack, canBlock, find, avail, pw, tg, has,
  canCastCmd, castCmd, cmdCost, type Profile, PROFILE_IT, needsDecision, mulligan, keep, startAfterKeep,
} from './engine'

/* Perceptual system: stone-black ground, bone ink, blood accent for combat, two player hues (verdigris / rose). */
const MANA: Record<Color | 'C', { bg: string; fg: string; ring: string }> = {
  W: { bg: '#f3ead2', fg: '#3a2f1a', ring: '#c9b98d' },
  U: { bg: '#2f7bcc', fg: '#eef6ff', ring: '#6aa8ec' },
  B: { bg: '#2a2230', fg: '#e8dcf0', ring: '#7d6a8c' },
  R: { bg: '#d4402b', fg: '#fff2ec', ring: '#f07a63' },
  G: { bg: '#2f8a4e', fg: '#eafff0', ring: '#5fc283' },
  C: { bg: '#6d655e', fg: '#f4efe9', ring: '#9b928a' },
}
const PCOL = ['#4fb8a8', '#e07a93']
const KW_ICON: Record<KW, typeof Feather> = {
  flying: Feather, reach: ArrowUpToLine, first: Zap, double: Zap, deathtouch: Skull, trample: ChevronsRight,
  lifelink: HeartPulse, haste: Rabbit, vigilance: Eye,
}
const KW_AB: Record<KW, string> = { flying: 'Vol', reach: 'Rag', first: 'AI', double: 'DA', deathtouch: 'TL', trample: 'Trav', lifelink: 'LV', haste: 'Rap', vigilance: 'Cau' }

const arch = (id: string) => ARCHETYPES.find(a => a.id === id)!
const mkCfg = (name: string, a: string, bot: boolean, f: Format = 'standard', profile: Profile = 'balanced'): PlayerCfg =>
  ({ name, life: f === 'commander' ? 40 : 20, bot, archetype: a, library: deckFor(arch(a), f), hand: [], field: [], profile, commander: cardById(arch(a).commander)! })

/* Mana symbols from the Mana font (Andrew Gioia, OFL/MIT), loaded from jsDelivr. */
function Pip({ c, n, size = 15 }: { c: Color | 'C'; n?: number; size?: number }) {
  const cls = n !== undefined ? `ms-${Math.min(n, 20)}` : c === 'C' ? 'ms-c' : `ms-${c.toLowerCase()}`
  return <i className={`ms ms-cost ms-shadow ${cls}`} style={{ fontSize: size }} aria-label={n !== undefined ? String(n) : c} />
}
function Cost({ card }: { card: CardDef }) {
  if (card.type === 'land') return null
  return (
    <span className="flex gap-0.5">
      {card.cost.g > 0 && <Pip c="C" n={card.cost.g} />}
      {COLORS.flatMap(k => Array.from({ length: card.cost[k] || 0 }, (_, i) => <Pip key={k + i} c={k} />))}
    </span>
  )
}
const frame = (card: CardDef) => {
  const cs = colorsOf(card)
  if (!cs.length) return MANA.C.bg
  if (cs.length === 1) return MANA[cs[0]].bg
  return `linear-gradient(90deg, ${cs.map(c => MANA[c].bg).join(',')})`
}

/* ---------------- battlefield creature ---------------- */
function CreatureCard({ p, state, onClick, sub }: {
  p: Perm; onClick?: () => void; sub?: string
  state: { attacking: boolean; blocking: boolean; selected: boolean; targetable: boolean; actionable: boolean }
}) {
  const sick = p.sick && !has(p, 'haste')
  const ring = state.selected ? '0 0 0 2px #f5efe4' : state.attacking ? '0 0 0 2px #e5484d, 0 0 22px -4px #e5484d'
    : state.blocking ? '0 0 0 2px #5b9be0, 0 0 18px -6px #5b9be0' : state.targetable ? '0 0 0 2px #f0c35a' : 'none'
  return (
    <button type="button" onClick={onClick}
      className={`group relative flex h-[146px] w-[112px] shrink-0 flex-col overflow-hidden rounded-md border text-left transition-all duration-200 ease-out
        ${sick ? 'border-dashed border-violet-400/70' : 'border-stone-600/60'}
        ${p.tapped ? 'rotate-[7deg] opacity-55 saturate-50' : ''}
        ${state.actionable || state.targetable ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}
        ${state.targetable ? 'animate-pulse' : ''} bg-[#1d1815]`}
      style={{ boxShadow: ring }} aria-label={p.card.name}>
      <div className="h-1.5 w-full" style={{ background: frame(p.card) }} />
      <div className="flex items-start justify-between gap-1 px-1.5 pt-1">
        <span className="font-card line-clamp-2 text-[12px] font-bold leading-tight text-stone-100">{p.card.name}</span>
      </div>
      <div className="px-1.5 pt-0.5"><Cost card={p.card} /></div>
      <div className="mt-1 flex flex-wrap gap-1 px-1.5">
        {(p.card.kw || []).map(k => {
          const I = KW_ICON[k]
          return <span key={k} title={KW_IT[k]} className="inline-flex items-center gap-0.5 rounded-sm bg-stone-800 px-1 py-px text-[10.5px] font-semibold text-stone-200">
            <I className="h-3 w-3" />{KW_AB[k]}</span>
        })}
      </div>
      <div className="mt-auto flex items-end justify-between px-1.5 pb-1.5">
        <div className="flex flex-col gap-0.5 text-[10.5px] font-semibold uppercase tracking-wide">
          {state.attacking && <span className="flex items-center gap-0.5 text-red-400"><Swords className="h-3 w-3" />Attacca</span>}
          {state.blocking && <span className="flex items-center gap-0.5 text-sky-300"><Shield className="h-3 w-3" />Blocca</span>}
          {sick && <span className="flex items-center gap-0.5 normal-case tracking-normal text-violet-300"><Moon className="h-3 w-3" />Debolezza</span>}
          {p.tapped && <span className="normal-case tracking-normal text-stone-400">Tappata</span>}
        </div>
        <span className="rounded bg-stone-950/90 px-1.5 py-0.5 text-[15px] font-bold tabular-nums leading-none ring-1 ring-stone-600">
          <span className={p.pp ? 'text-emerald-300' : 'text-stone-100'}>{pw(p)}</span>
          <span className="text-stone-500">/</span>
          <span className={p.dmg ? 'text-red-400' : p.pt ? 'text-emerald-300' : 'text-stone-100'}>{tg(p) - p.dmg}</span>
        </span>
      </div>
      {sub && <div className="truncate bg-sky-900/70 px-1.5 py-0.5 text-[10.5px] text-sky-100">{sub}</div>}
      {p.dt && <Skull className="absolute right-1 top-5 h-4 w-4 text-red-400" />}
      {p.cmd && <span title="Comandante" className="absolute right-1 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-amber-300 text-stone-950"><CrownI className="h-3 w-3" /></span>}
    </button>
  )
}

function HandCard({ c, playable, onClick, active }: { c: CardDef; playable: boolean; onClick?: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={!playable}
      className={`relative flex h-[108px] w-[96px] shrink-0 flex-col overflow-hidden rounded-md border bg-[#211b17] text-left transition-all duration-150
        ${playable ? 'border-stone-400/70 hover:-translate-y-1 hover:border-stone-200' : 'border-stone-700/60 opacity-50'}
        ${active ? 'ring-2 ring-amber-300' : ''}`}>
      <div className="h-1.5 w-full" style={{ background: frame(c) }} />
      <div className="font-card px-1.5 pt-1 text-[11.5px] font-bold leading-tight text-stone-100 line-clamp-2">{c.name}</div>
      <div className="px-1.5 pt-0.5"><Cost card={c} /></div>
      <div className="mt-auto px-1.5 pb-1.5 text-[10.5px] leading-snug text-stone-400">
        {c.type === 'creature' ? <span className="font-semibold text-stone-200 tabular-nums">{c.power}/{c.toughness}{c.kw?.length ? ' · ' + c.kw.map(k => KW_AB[k]).join(' ') : ''}</span>
          : c.type === 'land' ? <span className="flex items-center gap-1">Terra <Pip c={c.produces!} /></span>
            : <span className="font-rules line-clamp-3 text-[12.5px] text-stone-300">{effectText(c)}</span>}
      </div>
    </button>
  )
}
const CardBack = () => (
  <div className="h-[108px] w-[76px] shrink-0 rounded-md border border-stone-700 bg-[repeating-linear-gradient(45deg,#2a1f1c_0_6px,#221a17_6px_12px)] shadow-inner" />
)

/* ---------------- player zone ---------------- */
function Zone({ g, pi, top, ui }: {
  g: Game; pi: 0 | 1; top: boolean
  ui: {
    reveal: boolean; sel: number | null; targeting: { pi: 0 | 1; idx: number } | null; targets: Target[]
    bottomSel: number[]; onPerm: (uid: number, owner: 0 | 1) => void; onPlayer: (pi: 0 | 1) => void; onHand: (pi: 0 | 1, idx: number) => void; onCmd: (pi: 0 | 1) => void
  }
}) {
  const pl = g.p[pi]
  const [gyOpen, setGyOpen] = useState(false)
  const creatures = pl.bf.filter(x => x.card.type === 'creature')
  const lands = pl.bf.filter(x => x.card.type === 'land')
  const tot = avail(pl, false), av = avail(pl)
  const landGroups = useMemo(() => {
    const m = new Map<string, { card: CardDef; n: number; t: number }>()
    for (const l of lands) { const e = m.get(l.card.id) || { card: l.card, n: 0, t: 0 }; e.n++; if (l.tapped) e.t++; m.set(l.card.id, e) }
    return [...m.values()]
  }, [lands.map(l => l.uid + (l.tapped ? 't' : '')).join()])
  const blockerOf = (uid: number) => Object.entries(g.blocks).find(([, bs]) => bs.includes(uid))?.[0]
  const playerTarget = ui.targets.some(t => t.kind === 'player' && t.pi === pi)
  const isActive = g.active === pi
  const header = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" onClick={() => ui.onPlayer(pi)}
        className={`flex items-center gap-3 rounded-md px-2 py-1 transition-colors ${playerTarget ? 'animate-pulse cursor-pointer bg-amber-400/15 ring-2 ring-amber-300' : 'cursor-default'}`}>
        <span className="h-9 w-1.5 rounded-full" style={{ background: PCOL[pi] }} />
        <span className="flex flex-col items-start">
          <span className="flex items-center gap-1.5 text-[15px] font-semibold text-stone-100">
            {pl.name}
            <span className="inline-flex items-center gap-1 rounded-sm bg-stone-800 px-1.5 py-px text-[11px] font-semibold text-stone-300">
              {pl.bot ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}{pl.bot ? 'Bot' : 'Umano'}
            </span>
            {isActive && <span className="rounded-sm px-1.5 py-px text-[11px] font-bold text-stone-950" style={{ background: PCOL[pi] }}>di turno</span>}
          </span>
          <span className="text-[12px] text-stone-400">Mano {pl.hand.length} · Grimorio {pl.lib.length}</span>
        </span>
        <span className="flex items-center gap-1.5 pl-1">
          <Heart className="h-5 w-5" style={{ color: PCOL[pi], fill: PCOL[pi] + '33' }} />
          <span className={`font-display text-[34px] font-bold tabular-nums leading-none ${pl.life <= 5 ? 'text-red-400' : 'text-stone-50'}`}>{pl.life}</span>
        </span>
      </button>
      <div className="flex items-center gap-1.5" aria-label="Mana disponibile">
        {COLORS.filter(c => tot[c]).map(c => (
          <span key={c} className="flex items-center gap-1 rounded-full bg-stone-900 py-0.5 pl-0.5 pr-2 ring-1 ring-stone-700">
            <Pip c={c} /><span className="text-[13px] font-semibold tabular-nums text-stone-200">{av[c]}<span className="text-stone-500">/{tot[c]}</span></span>
          </span>
        ))}
        {!lands.length && <span className="text-[12px] text-stone-500">Nessuna terra</span>}
      </div>
      {g.format === 'commander' && (
        <div className="flex items-center gap-2">
          {pl.cz ? (
            <button type="button" onClick={() => ui.onCmd(pi)} disabled={pl.bot || !canCastCmd(g, pi)}
              className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] ring-1 transition-colors ${!pl.bot && canCastCmd(g, pi) ? 'bg-amber-300/15 text-amber-100 ring-amber-300 hover:bg-amber-300/25' : 'bg-stone-900 text-stone-300 ring-stone-700'}`}
              title="Zona di comando: clicca per lanciare il comandante">
              <CrownI className="h-3.5 w-3.5 text-amber-300" />
              <span className="font-card text-[12px] font-bold">{pl.cz.name.split(',')[0]}</span>
              <Cost card={{ ...pl.cz, cost: cmdCost(pl) }} />
            </button>
          ) : (
            <span className="flex items-center gap-1.5 rounded-md bg-stone-900 px-2.5 py-1.5 text-[12.5px] text-stone-400 ring-1 ring-stone-800"><CrownI className="h-3.5 w-3.5 text-amber-300" />In campo{pl.tax ? ` · tassa +${2 * pl.tax}` : ''}</span>
          )}
          <span title="Danni da comandante subiti" className={`rounded-md px-2 py-1.5 text-[12.5px] font-semibold tabular-nums ring-1 ${pl.cmdDmg >= 15 ? 'bg-red-950 text-red-300 ring-red-800' : 'bg-stone-900 text-stone-300 ring-stone-800'}`}>
            Danni comandante {pl.cmdDmg}/21</span>
        </div>
      )}
      <div className="relative ml-auto">
        <button type="button" onClick={() => setGyOpen(o => !o)}
          className="flex items-center gap-1.5 rounded-md bg-stone-900 px-2.5 py-1.5 text-[13px] text-stone-300 ring-1 ring-stone-700 hover:bg-stone-800">
          <Skull className="h-3.5 w-3.5" />Cimitero <b className="tabular-nums text-stone-100">{pl.gy.length}</b>
        </button>
        {gyOpen && (
          <div className="absolute right-0 z-30 mt-1 max-h-60 w-56 overflow-auto rounded-md border border-stone-700 bg-stone-900 p-2 text-[13px] shadow-xl">
            {pl.gy.length ? [...pl.gy].reverse().map((c, i) => <div key={i} className="flex items-center justify-between gap-2 py-0.5"><span>{c.name}</span><Cost card={c} /></div>)
              : <span className="text-stone-500">Vuoto</span>}
          </div>
        )}
      </div>
    </div>
  )
  const field = (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-[156px] flex-wrap items-center gap-2.5">
        {creatures.length ? creatures.map(x => {
          const bOf = blockerOf(x.uid)
          const attacking = g.attackers.includes(x.uid)
          const tgt = ui.targets.some(t => t.kind === 'perm' && t.uid === x.uid)
          const actionable = (g.phase === 'attackers' && !pl.bot && canAttack(g, x, pi)) ||
            (g.phase === 'blockers' && pi !== g.active && !pl.bot && !x.tapped) ||
            (g.phase === 'blockers' && attacking && ui.sel !== null)
          const nb = (g.blocks[x.uid] || []).length
          return <CreatureCard key={x.uid} p={x} onClick={() => ui.onPerm(x.uid, pi)}
            sub={bOf ? `→ ${find(g, +bOf)?.perm.card.name ?? ''}` : attacking && nb ? `bloccata da ${nb}` : undefined}
            state={{ attacking, blocking: !!bOf, selected: ui.sel === x.uid, targetable: tgt, actionable }} />
        }) : <span className="text-[13px] italic text-stone-500">Nessuna creatura sul campo</span>}
      </div>
      {!!landGroups.length && (
        <div className="flex flex-wrap gap-1.5">
          {landGroups.map(l => (
            <span key={l.card.id} className="flex items-center gap-1.5 rounded-sm bg-stone-900/80 px-2 py-1 text-[12.5px] text-stone-300 ring-1 ring-stone-800">
              <Pip c={l.card.produces!} />{l.card.name} ×{l.n}{l.t > 0 && <span className="text-stone-500">· {l.t} tappat{l.t > 1 ? 'e' : 'a'}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
  const hand = (
    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
      {pl.hand.length === 0 && <span className="text-[13px] italic text-stone-500">Mano vuota</span>}
      {(!pl.bot || ui.reveal) ? pl.hand.map((c, i) => (
        <HandCard key={i + c.id} c={c} playable={!pl.bot && (g.pregame ? pl.mull > 0 : canCast(g, pi, c))} onClick={() => ui.onHand(pi, i)}
          active={(ui.targeting?.pi === pi && ui.targeting.idx === i) || (g.pregame && ui.bottomSel.includes(i))} />
      )) : pl.hand.map((_, i) => <CardBack key={i} />)}
    </div>
  )
  return (
    <section className={`flex flex-col gap-3 px-4 py-4 sm:px-5 ${top ? '' : ''}`}
      style={{ background: `linear-gradient(${top ? '180deg' : '0deg'}, ${PCOL[pi]}12, transparent 60%)` }}>
      {top ? <>{header}{hand}{field}</> : <>{field}{hand}{header}</>}
    </section>
  )
}

/* ---------------- phase track ---------------- */
const SHORT: Record<Phase, string> = { beginning: 'Inizio', main1: 'Principale 1', attackers: 'Attaccanti', blockers: 'Bloccanti', first: 'Att. improvviso', damage: 'Danno', main2: 'Principale 2', end: 'Finale' }
function PhaseTrack({ g, prompt }: { g: Game; prompt: React.ReactNode }) {
  const idx = PHASES.indexOf(g.phase)
  return (
    <div className="border-y border-stone-800 bg-[#120f0d] px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-display text-[15px] font-bold text-stone-200">Turno {g.turn}</span>
        <span className="text-[13px]" style={{ color: PCOL[g.active] }}>{g.p[g.active].name}</span>
        <ol className="no-scrollbar flex w-full gap-1 overflow-x-auto sm:w-auto sm:flex-1">
          {PHASES.map((ph, i) => {
            const combat = ['attackers', 'blockers', 'first', 'damage'].includes(ph)
            const cur = i === idx
            return (
              <li key={ph} title={PHASE_IT[ph]}
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-1 text-[12px] font-semibold transition-colors
                  ${cur ? 'bg-stone-100 text-stone-950' : i < idx ? 'text-stone-500' : 'text-stone-400'}
                  ${combat && !cur ? 'bg-red-950/40' : ''}`}>
                {combat && <Swords className={`h-3 w-3 ${cur ? 'text-red-600' : 'text-red-400/70'}`} />}{SHORT[ph]}
              </li>
            )
          })}
        </ol>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-stone-300">{prompt}</div>
    </div>
  )
}

/* ---------------- log ---------------- */
const LOG_ICON: Record<LogE['k'], typeof Info> = { phase: Layers, attack: Swords, block: Shield, damage: Flame, spell: Sparkles, life: Heart, death: Skull, info: Info, win: Crown }
function CombatLog({ log, names }: { log: LogE[]; names: string[] }) {
  const [filter, setFilter] = useState<'all' | 'combat' | 'spell'>('all')
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const shown = log.filter(l => filter === 'all' || l.k === 'phase' || l.k === 'win' ||
    (filter === 'combat' ? ['attack', 'block', 'damage', 'life', 'death'].includes(l.k) : ['spell', 'life', 'death'].includes(l.k)))
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: 'smooth' }) }, [log.length, filter])
  const copy = async () => {
    try { await navigator.clipboard.writeText(log.map(l => `[T${l.t} ${PHASE_IT[l.ph]}] ${l.s}`).join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* refused */ }
  }
  return (
    <aside className="flex min-h-[420px] flex-col border-stone-800 bg-[#110d0b] lg:h-[calc(100vh-128px)] lg:border-l">
      <div className="flex items-center gap-2 border-b border-stone-800 px-4 py-3">
        <h2 className="font-display text-[17px] font-bold text-stone-100">Cronaca</h2>
        <div className="ml-auto flex gap-0.5 rounded-md bg-stone-900 p-0.5 ring-1 ring-stone-800">
          {([['all', 'Tutto'], ['combat', 'Combattimento'], ['spell', 'Magie']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)}
              className={`rounded px-2 py-1 text-[12px] font-semibold ${filter === k ? 'bg-stone-200 text-stone-950' : 'text-stone-400 hover:text-stone-200'}`}>{l}</button>
          ))}
        </div>
        <button type="button" onClick={copy} title="Copia cronaca" className="grid h-8 w-8 place-items-center rounded-md text-stone-400 hover:bg-stone-800 hover:text-stone-100">
          {copied ? <span className="text-[11px]">OK</span> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <div ref={ref} className="flex-1 overflow-y-auto px-3 py-2 text-[13.5px] leading-snug">
        {shown.map((l, i) => {
          const I = LOG_ICON[l.k]
          if (l.k === 'phase') return (
            <div key={i} className="sticky top-0 z-10 -mx-3 mt-2 flex items-center gap-2 bg-[#110d0b]/95 px-3 py-1.5 backdrop-blur">
              <span className="h-px flex-1 bg-stone-800" />
              <span className="font-display text-[12.5px] font-bold" style={{ color: l.p !== null ? PCOL[l.p] : undefined }}>{l.s}</span>
              <span className="h-px flex-1 bg-stone-800" />
            </div>
          )
          const col = l.k === 'win' ? '#f0c35a' : l.k === 'damage' ? '#e5484d' : l.k === 'death' ? '#a8a29e' : l.p !== null ? PCOL[l.p] : '#78716c'
          return (
            <div key={i} className={`flex gap-2 rounded-sm py-1 pl-1 ${l.k === 'win' ? 'my-1 bg-amber-400/10 font-semibold text-amber-100' : ''}`}>
              <I className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: col }} />
              <span className={l.k === 'life' ? 'font-semibold tabular-nums text-stone-100' : l.k === 'info' ? 'text-stone-400' : 'text-stone-200'}>
                {l.s}
                {l.k !== 'win' && <span className="ml-1.5 text-[11px] text-stone-600">{SHORT[l.ph]}</span>}
              </span>
            </div>
          )
        })}
        {!shown.length && <p className="p-4 text-stone-500">La cronaca si riempie mentre la partita avanza.</p>}
      </div>
      <div className="flex gap-3 border-t border-stone-800 px-4 py-2 text-[12px] text-stone-500">
        {names.map((n, i) => <span key={i} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: PCOL[i] }} />{n}</span>)}
        <span className="flex items-center gap-1.5"><Flame className="h-3 w-3 text-red-500" />danno</span>
      </div>
    </aside>
  )
}

/* ---------------- setup ---------------- */
const blankCard = (): CardDef => ({ id: '', name: 'Nuova creatura', type: 'creature', cost: parseCost('2G'), power: 3, toughness: 3, kw: [] })
function CardEditor({ init, onSave, onCancel }: { init: CardDef; onSave: (c: CardDef) => void; onCancel: () => void }) {
  const [c, setC] = useState<CardDef>(init)
  const [cost, setCost] = useState(costStr(init.cost))
  const set = (p: Partial<CardDef>) => setC(x => ({ ...x, ...p }))
  const inp = 'h-10 rounded-md border border-stone-700 bg-stone-950 px-2.5 text-[16px] text-stone-100 outline-none focus:ring-2 focus:ring-red-500'
  const save = () => {
    const out: CardDef = { ...c, id: c.id || 'c' + Date.now().toString(36), cost: c.type === 'land' ? { g: 0 } : parseCost(cost) }
    if (out.type !== 'creature') { delete out.power; delete out.toughness; delete out.kw }
    if (out.type === 'land') { delete out.effect; out.produces ||= 'G' }
    if ((out.type === 'instant' || out.type === 'sorcery') && !out.effect) out.effect = { kind: 'damage', amount: 3, target: 'any' }
    onSave(out)
  }
  return (
    <div className="rounded-md border border-stone-700 bg-stone-900/70 p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="col-span-2 flex flex-col gap-1 text-[12px] text-stone-400">Nome
          <input className={inp} value={c.name} onChange={e => set({ name: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Tipo
          <select className={inp} value={c.type} onChange={e => set({ type: e.target.value as CardType, ...(e.target.value === 'creature' && c.power === undefined ? { power: 2, toughness: 2, kw: [] } : {}) })}>
            {(['creature', 'land', 'instant', 'sorcery'] as CardType[]).map(t => <option key={t} value={t}>{TYPE_IT[t]}</option>)}
          </select></label>
        {c.type === 'land' ? (
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Produce
            <select className={inp} value={c.produces || 'G'} onChange={e => set({ produces: e.target.value as Color })}>
              {COLORS.map(k => <option key={k} value={k}>{k}</option>)}
            </select></label>
        ) : (
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Costo (es. 2RR)
            <input className={inp} value={cost} onChange={e => setCost(e.target.value)} /></label>
        )}
      </div>
      {c.type === 'creature' && (
        <>
          <div className="mt-2 flex gap-2">
            <label className="flex flex-col gap-1 text-[12px] text-stone-400">Forza
              <input type="number" min={0} className={inp + ' w-24'} value={c.power ?? 0} onChange={e => set({ power: +e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-stone-400">Costituzione
              <input type="number" min={1} className={inp + ' w-24'} value={c.toughness ?? 1} onChange={e => set({ toughness: Math.max(1, +e.target.value) })} /></label>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {KWS.map(k => {
              const on = c.kw?.includes(k); const I = KW_ICON[k]
              return <button key={k} type="button" onClick={() => set({ kw: on ? c.kw!.filter(x => x !== k) : [...(c.kw || []), k] })}
                className={`flex h-9 items-center gap-1 rounded-md px-2.5 text-[13px] font-semibold ring-1 ${on ? 'bg-stone-100 text-stone-950 ring-stone-100' : 'bg-stone-950 text-stone-300 ring-stone-700'}`}>
                <I className="h-3.5 w-3.5" />{KW_IT[k]}</button>
            })}
          </div>
        </>
      )}
      {(c.type === 'instant' || c.type === 'sorcery') && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Effetto
            <select className={inp} value={c.effect?.kind || 'damage'} onChange={e => set({ effect: { amount: c.effect?.amount ?? 3, target: c.effect?.target ?? 'any', kind: e.target.value as EffectKind } })}>
              {([['damage', 'Danni'], ['destroy', 'Distruggi'], ['pump', 'Potenzia +N/+N'], ['gain', 'Guadagna vita'], ['draw', 'Pesca']] as const).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Valore
            <input type="number" min={0} className={inp} value={c.effect?.amount ?? 3} onChange={e => set({ effect: { kind: c.effect?.kind ?? 'damage', target: c.effect?.target ?? 'any', amount: +e.target.value } })} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Bersaglio
            <select className={inp} value={c.effect?.target || 'any'} onChange={e => set({ effect: { kind: c.effect?.kind ?? 'damage', amount: c.effect?.amount ?? 3, target: e.target.value as TargetKind } })}>
              {([['any', 'Qualsiasi'], ['creature', 'Creatura'], ['attacker', 'Creatura attaccante'], ['own', 'Tua creatura'], ['none', 'Nessuno']] as const).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-10 rounded-md px-3 text-[14px] text-stone-300 hover:bg-stone-800">Annulla</button>
        <button type="button" onClick={save} className="h-10 rounded-md bg-red-600 px-4 text-[14px] font-semibold text-white hover:bg-red-500">Salva carta</button>
      </div>
    </div>
  )
}

type ZoneKey = 'library' | 'hand' | 'field'
const ZONE_IT: Record<ZoneKey, string> = { library: 'Mazzo', hand: 'Mano iniziale', field: 'Campo iniziale' }
function PlayerSetup({ c, onChange, pool, onPool, idx, format }: { c: PlayerCfg; idx: number; format: Format; onChange: (c: PlayerCfg) => void; pool: CardDef[]; onPool: (c: CardDef) => void }) {
  const [editing, setEditing] = useState<{ card: CardDef; zone: ZoneKey } | null>(null)
  const [pick, setPick] = useState(pool[0]?.id || '')
  const [pickZone, setPickZone] = useState<ZoneKey>('library')
  const inp = 'h-10 rounded-md border border-stone-700 bg-stone-950 px-2.5 text-[16px] text-stone-100 outline-none focus:ring-2 focus:ring-red-500'
  const setZone = (z: ZoneKey, es: Entry[]) => onChange({ ...c, [z]: es.filter(e => e.n > 0) })
  const add = (z: ZoneKey, card: CardDef, n = 1) => {
    const es = [...c[z]]; const e = es.find(x => x.card.id === card.id)
    if (e) e.n += n; else es.push({ card, n }); setZone(z, es.map(x => ({ ...x })))
  }
  const saveCard = (card: CardDef) => {
    onPool(card)
    const rep = (es: Entry[]) => es.map(e => e.card.id === card.id ? { ...e, card } : e)
    const next = { ...c, library: rep(c.library), hand: rep(c.hand), field: rep(c.field) }
    if (![...c.library, ...c.hand, ...c.field].some(e => e.card.id === card.id)) next[editing!.zone] = [...next[editing!.zone], { card, n: 1 }]
    onChange(next); setEditing(null)
  }
  const count = (z: ZoneKey) => c[z].reduce((s, e) => s + e.n, 0)
  const [listText, setListText] = useState('')
  const [listMsg, setListMsg] = useState('')
  const importList = () => {
    const es: Entry[] = [], miss: string[] = []
    for (const line of listText.split(/\n/)) {
      const m = line.trim().match(/^(\d+)\s*x?\s+(.+)$/i); if (!m) continue
      const nm = m[2].trim().toLowerCase(), card = pool.find(p => p.name.toLowerCase() === nm)
      if (!card) { miss.push(m[2].trim()); continue }
      const e = es.find(x => x.card.id === card.id); if (e) e.n += +m[1]; else es.push({ card, n: +m[1] })
    }
    if (es.length) onChange({ ...c, library: es })
    setListMsg(`${es.reduce((a, e) => a + e.n, 0)} carte importate${miss.length ? `. Non riconosciute (creale con "Crea carta"): ${miss.join(', ')}` : ''}`)
  }
  const exportList = async () => { try { await navigator.clipboard.writeText(c.library.map(e => `${e.n} ${e.card.name}`).join('\n')); setListMsg('Lista copiata') } catch { setListMsg('Copia non consentita') } }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Nome
          <input className={inp} value={c.name} onChange={e => onChange({ ...c, name: e.target.value })} /></label>
        <div className="flex flex-col gap-1 text-[12px] text-stone-400">Controllo
          <div className="flex rounded-md bg-stone-950 p-0.5 ring-1 ring-stone-700">
            {[false, true].map(b => <button key={String(b)} type="button" onClick={() => onChange({ ...c, bot: b })}
              className={`flex h-9 items-center gap-1.5 rounded px-3 text-[14px] font-semibold ${c.bot === b ? 'bg-stone-100 text-stone-950' : 'text-stone-400'}`}>
              {b ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}{b ? 'Bot' : 'Umano'}</button>)}
          </div></div>
        <div className="flex flex-col gap-1 text-[12px] text-stone-400">Punti vita
          <div className="flex items-center gap-1">
            {[20, 30, 40].map(v => <button key={v} type="button" onClick={() => onChange({ ...c, life: v })}
              className={`h-10 rounded-md px-2.5 text-[14px] font-semibold ring-1 ${c.life === v ? 'bg-stone-100 text-stone-950 ring-stone-100' : 'bg-stone-950 text-stone-300 ring-stone-700'}`}>{v}</button>)}
            <input type="number" min={1} className={inp + ' w-20'} value={c.life} onChange={e => onChange({ ...c, life: Math.max(1, +e.target.value) })} aria-label="Punti vita personalizzati" />
          </div></div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1 text-[12px] text-stone-400">Comportamento del bot in combattimento
          <div className="flex rounded-md bg-stone-950 p-0.5 ring-1 ring-stone-700">
            {(['aggressive', 'balanced', 'defensive'] as Profile[]).map(pf => <button key={pf} type="button" onClick={() => onChange({ ...c, profile: pf })}
              className={`h-9 flex-1 rounded px-2 text-[14px] font-semibold ${c.profile === pf ? 'bg-stone-100 text-stone-950' : 'text-stone-400'}`}>{PROFILE_IT[pf]}</button>)}
          </div>
          <span className="text-[12px] leading-snug text-stone-500">{{
            aggressive: 'Attacca accettando scambi alla pari, non tiene bloccanti a casa, usa i Fulmini in faccia sotto i 10 PV.',
            balanced: 'Attacca solo se non perde la creatura gratis, blocca per scambi favorevoli, tiene difese se perde la corsa.',
            defensive: 'Attacca solo senza rischi, scambia volentieri, fa doppi blocchi e blocchi di sacrificio sopra i 5 PV di margine.',
          }[c.profile]}</span>
        </div>
        {format === 'commander' && (
          <label className="flex flex-col gap-1 text-[12px] text-stone-400">Comandante
            <select className={inp} value={c.commander?.id || ''} onChange={e => onChange({ ...c, commander: pool.find(p => p.id === e.target.value) || null })}>
              {pool.filter(p => p.type === 'creature').map(p => <option key={p.id} value={p.id}>{p.name} — {costStr(p.cost)} {p.power}/{p.toughness}</option>)}
            </select>
            <span className="text-[12px] leading-snug text-stone-500">Parte dalla zona di comando. Ogni rilancio costa 2 in più. Chi subisce 21 danni dallo stesso comandante perde.</span>
          </label>
        )}
      </div>
      <div>
        <div className="mb-1.5 text-[12px] text-stone-400">Archetipo preimpostato</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ARCHETYPES.map(a => (
            <button key={a.id} type="button" onClick={() => onChange({ ...c, archetype: a.id, library: deckFor(a, format), hand: [], field: [], commander: cardById(a.commander)! })}
              className={`flex flex-col items-start gap-1 rounded-md p-3 text-left ring-1 transition-colors ${c.archetype === a.id ? 'bg-stone-800 ring-stone-300' : 'bg-stone-950 ring-stone-800 hover:ring-stone-600'}`}>
              <span className="flex items-center gap-1.5 font-semibold text-stone-100">{a.colors.map(k => <Pip key={k} c={k} />)}{a.name}</span>
              <span className="text-[12.5px] text-stone-400">{a.blurb}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-md bg-stone-950/60 p-3 ring-1 ring-stone-800">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] text-stone-400">Aggiungi carta
          <select className={inp} value={pick} onChange={e => setPick(e.target.value)}>
            {pool.map(p => <option key={p.id} value={p.id}>{p.name} — {TYPE_IT[p.type]}{p.type === 'creature' ? ` ${p.power}/${p.toughness}` : ''}</option>)}
          </select></label>
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">In
          <select className={inp} value={pickZone} onChange={e => setPickZone(e.target.value as ZoneKey)}>
            {(Object.keys(ZONE_IT) as ZoneKey[]).map(z => <option key={z} value={z}>{ZONE_IT[z]}</option>)}
          </select></label>
        <button type="button" onClick={() => { const p = pool.find(x => x.id === pick); if (p) add(pickZone, p) }}
          className="flex h-10 items-center gap-1 rounded-md bg-stone-100 px-3 text-[14px] font-semibold text-stone-950 hover:bg-white"><Plus className="h-4 w-4" />Aggiungi</button>
        <button type="button" onClick={() => setEditing({ card: blankCard(), zone: pickZone })}
          className="flex h-10 items-center gap-1 rounded-md px-3 text-[14px] font-semibold text-stone-200 ring-1 ring-stone-600 hover:bg-stone-800"><Pencil className="h-4 w-4" />Crea carta</button>
      </div>
      <details className="rounded-md bg-stone-950/60 ring-1 ring-stone-800">
        <summary className="cursor-pointer px-3 py-2.5 text-[14px] font-semibold text-stone-200">Importa o esporta la lista del mazzo</summary>
        <div className="flex flex-col gap-2 px-3 pb-3">
          <textarea value={listText} onChange={e => setListText(e.target.value)} rows={6} placeholder={'4 Fulmine\n3 Goblin Guida\n9 Montagna'}
            className="rounded-md border border-stone-700 bg-stone-950 p-2.5 font-mono text-[14px] text-stone-100 outline-none focus:ring-2 focus:ring-red-500" />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={importList} className="h-10 rounded-md bg-stone-100 px-3 text-[14px] font-semibold text-stone-950 hover:bg-white">Sostituisci il mazzo</button>
            <button type="button" onClick={exportList} className="flex h-10 items-center gap-1.5 rounded-md px-3 text-[14px] font-semibold text-stone-200 ring-1 ring-stone-600 hover:bg-stone-800"><Copy className="h-4 w-4" />Copia lista attuale</button>
            <span className="text-[13px] text-stone-400">{listMsg}</span>
          </div>
          <p className="text-[12px] text-stone-500">Una carta per riga, formato "numero nome". Si riconoscono le carte del catalogo e quelle create da te.</p>
        </div>
      </details>
      {editing && <CardEditor key={editing.card.id + idx} init={editing.card} onSave={saveCard} onCancel={() => setEditing(null)} />}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {(Object.keys(ZONE_IT) as ZoneKey[]).map(z => (
          <div key={z} className="rounded-md bg-stone-950/60 ring-1 ring-stone-800">
            <div className="flex items-center justify-between border-b border-stone-800 px-3 py-2 text-[13px] font-semibold text-stone-200">
              {ZONE_IT[z]}<span className="tabular-nums text-stone-500">{count(z)}</span></div>
            <div className="max-h-72 overflow-y-auto">
              {c[z].map(e => (
                <div key={e.card.id} className="flex items-center gap-1.5 border-b border-stone-900 px-2 py-1.5 text-[13px]">
                  <span className="h-6 w-1 shrink-0 rounded-full" style={{ background: frame(e.card) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-stone-100">{e.card.name}</span>
                    <span className="block truncate text-[11.5px] text-stone-500">
                      {e.card.type === 'creature' ? `${e.card.power}/${e.card.toughness} ${(e.card.kw || []).map(k => KW_AB[k]).join(' ')}` : e.card.type === 'land' ? 'Terra' : effectText(e.card)}
                    </span>
                  </span>
                  <Cost card={e.card} />
                  <button type="button" aria-label="Modifica" onClick={() => setEditing({ card: e.card, zone: z })} className="grid h-8 w-8 place-items-center rounded text-stone-400 hover:bg-stone-800"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label="Meno" onClick={() => setZone(z, c[z].map(x => x.card.id === e.card.id ? { ...x, n: x.n - 1 } : x))} className="grid h-8 w-8 place-items-center rounded text-stone-300 hover:bg-stone-800"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-5 text-center tabular-nums text-stone-100">{e.n}</span>
                  <button type="button" aria-label="Più" onClick={() => add(z, e.card)} className="grid h-8 w-8 place-items-center rounded text-stone-300 hover:bg-stone-800"><Plus className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {!c[z].length && <p className="px-3 py-3 text-[12.5px] text-stone-500">{z === 'library' ? 'Mazzo vuoto' : z === 'hand' ? 'Vuota: si pescano 7 carte dal mazzo' : 'Vuoto: la partita parte da zero'}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- sim results ---------------- */
function SimPanel({ s, names, archs, format }: { s: SimStats; names: string[]; archs: string[]; format: Format }) {
  const pa = Math.round(s.wins[0] / s.n * 100), pb = Math.round(s.wins[1] / s.n * 100), pd = 100 - pa - pb
  const lead = s.wins[0] === s.wins[1] ? null : s.wins[0] > s.wins[1] ? 0 : 1
  const maxT = Math.max(...s.turns), hist = Array.from({ length: maxT }, (_, i) => s.turns.filter(t => t === i + 1).length)
  const hmax = Math.max(...hist, 1)
  return (
    <div className="flex flex-col gap-5">
      <p className="font-display text-[22px] font-bold leading-tight text-stone-50">
        {lead === null ? `Equilibrio perfetto su ${s.n} partite` : `${names[lead]} vince il ${lead ? pb : pa}% delle partite`}
      </p>
      <div>
        <div className="flex h-10 overflow-hidden rounded-md text-[14px] font-bold text-stone-950">
          {pa > 0 && <div className="flex items-center px-2" style={{ width: pa + '%', background: PCOL[0] }}>{pa}%</div>}
          {pd > 0 && <div className="flex items-center justify-center bg-stone-600 text-stone-100" style={{ width: pd + '%' }}>{pd > 6 ? pd + '%' : ''}</div>}
          {pb > 0 && <div className="flex items-center justify-end px-2" style={{ width: pb + '%', background: PCOL[1] }}>{pb}%</div>}
        </div>
        <div className="mt-1.5 flex justify-between text-[13px] text-stone-400">
          <span>{names[0]} · {archs[0]} · {s.wins[0]} vittorie</span>
          <span>{s.draws ? `${s.draws} pareggi` : ''}</span>
          <span>{s.wins[1]} vittorie · {archs[1]} · {names[1]}</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[[s.avgTurns.toFixed(1), 'round medi per partita'], [s.avgLife.toFixed(1), 'PV medi del vincitore'], [Math.round(s.firstWins / Math.max(1, s.n - s.draws) * 100) + '%', 'vittorie di chi inizia']].map(([v, l]) => (
          <div key={l} className="rounded-md bg-stone-950 p-3 ring-1 ring-stone-800">
            <div className="font-display text-[26px] font-bold tabular-nums text-stone-50">{v}</div>
            <div className="text-[12.5px] text-stone-400">{l}</div>
          </div>
        ))}
      </div>
      <div>
        <div className="mb-2 text-[13px] text-stone-400">Durata delle partite (round)</div>
        <div className="flex h-28 items-end gap-1">
          {hist.map((h, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className="w-full rounded-t-sm bg-red-500/80" style={{ height: (h / hmax) * 88 + 'px' }} title={`${h} partite`} />
              <span className="text-[11px] tabular-nums text-stone-500">{i + 1}</span>
            </div>
          ))}
        </div>
      </div>
      <CardStats s={s} name={names[0]} />
      {format === 'commander' && <p className="text-[14px] text-stone-300"><CrownI className="mr-1 inline h-4 w-4 text-amber-300" />{s.cmdKills} partite su {s.n} chiuse con 21 danni da comandante.</p>}
      <p className="text-[12px] text-stone-500">Entrambi i lati giocati dal bot, ciascuno col suo profilo di combattimento, chi inizia si alterna, mazzi mescolati con seed diversi.</p>
    </div>
  )
}

type Rec = { t: number; me: string; opp: string; format: Format; res: 'V' | 'S' | 'P'; rounds: number; reason: string; first: boolean; mull: number }
const REC_KEY = 'mtgsim-record-v1'
function RecordPanel({ rec, onClear }: { rec: Rec[]; onClear: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [copied, setCopied] = useState(false)
  const groups = new Map<string, Rec[]>()
  for (const r of rec) { const k = `${r.me}|${r.opp}|${r.format}`; groups.set(k, [...(groups.get(k) || []), r]) }
  const csv = () => ['data,mio mazzo,avversario,formato,esito,round,inizio,mulligan', ...rec.map(r => [new Date(r.t).toLocaleString('it-IT'), r.me, r.opp, r.format, r.res, r.rounds, r.first ? 'io' : 'bot', r.mull].join(','))].join('\n')
  if (!rec.length) return <p className="text-[14px] text-stone-400">Nessuna partita registrata. Ogni partita che giochi contro il bot finisce qui, divisa per matchup.</p>
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {[...groups.entries()].map(([k, rs]) => {
          const [me, opp, f] = k.split('|'); const v = rs.filter(r => r.res === 'V').length, sc = rs.filter(r => r.res === 'S').length, p = rs.length - v - sc
          const pct = v / rs.length, onPlay = rs.filter(r => r.first), onDraw = rs.filter(r => !r.first)
          const wr = (x: Rec[]) => x.length ? Math.round(x.filter(r => r.res === 'V').length / x.length * 100) + '%' : '–'
          return (
            <div key={k} className="rounded-md bg-stone-950/60 p-3 ring-1 ring-stone-800">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[14.5px] font-semibold text-stone-100">{me} <span className="font-normal text-stone-500">contro</span> {opp}</span>
                {f === 'commander' && <span className="flex items-center gap-1 text-[12px] text-amber-200"><CrownI className="h-3 w-3" />Commander</span>}
                <span className="ml-auto font-display text-[22px] font-bold tabular-nums text-stone-50">{Math.round(pct * 100)}%</span>
              </div>
              <div className="mt-2 flex h-3 overflow-hidden rounded-sm bg-stone-800">
                <div style={{ width: v / rs.length * 100 + '%', background: PCOL[0] }} /><div className="bg-stone-500" style={{ width: p / rs.length * 100 + '%' }} /><div style={{ width: sc / rs.length * 100 + '%', background: PCOL[1] }} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 text-[12.5px] tabular-nums text-stone-400">
                <span>{v}V · {sc}S{p ? ` · ${p}P` : ''}</span><span>iniziando {wr(onPlay)} ({onPlay.length})</span><span>pescando {wr(onDraw)} ({onDraw.length})</span>
                <span>{(rs.reduce((a, r) => a + r.rounds, 0) / rs.length).toFixed(1)} round medi</span>
              </div>
            </div>
          )
        })}
      </div>
      <div>
        <div className="mb-1.5 text-[13px] text-stone-400">Ultime partite</div>
        <div className="max-h-56 overflow-y-auto rounded-md ring-1 ring-stone-800">
          {rec.slice(0, 50).map(r => (
            <div key={r.t} className="flex items-center gap-3 border-b border-stone-900 px-3 py-1.5 text-[13px]">
              <span className={`w-5 text-center font-bold ${r.res === 'V' ? 'text-emerald-300' : r.res === 'S' ? 'text-red-300' : 'text-stone-400'}`}>{r.res}</span>
              <span className="min-w-0 flex-1 truncate text-stone-200">{r.me} – {r.opp}</span>
              <span className="tabular-nums text-stone-500">{r.rounds} round · {r.first ? 'inizio' : 'pesco'}{r.mull ? ` · mull ${r.mull}` : ''}</span>
              <span className="hidden tabular-nums text-stone-600 sm:inline">{new Date(r.t).toLocaleDateString('it-IT')}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(csv()); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* refused */ } }}
          className="flex h-10 items-center gap-1.5 rounded-md px-3 text-[14px] font-semibold text-stone-200 ring-1 ring-stone-600 hover:bg-stone-800"><Copy className="h-4 w-4" />{copied ? 'Copiato' : 'Copia come CSV'}</button>
        {confirm ? <>
          <span className="self-center text-[13px] text-stone-300">Cancellare {rec.length} partite?</span>
          <button type="button" onClick={() => { onClear(); setConfirm(false) }} className="h-10 rounded-md bg-red-700 px-3 text-[14px] font-semibold text-white">Sì, azzera</button>
          <button type="button" onClick={() => setConfirm(false)} className="h-10 rounded-md px-3 text-[14px] text-stone-300 hover:bg-stone-800">No</button>
        </> : <button type="button" onClick={() => setConfirm(true)} className="h-10 rounded-md px-3 text-[14px] text-stone-400 hover:bg-stone-800">Azzera registro</button>}
      </div>
      <p className="text-[12px] text-stone-500">Il registro resta salvato in questo browser.</p>
    </div>
  )
}
const BASICS = new Set(['Pianura', 'Isola', 'Palude', 'Montagna', 'Foresta'])
function CardStats({ s, name }: { s: SimStats; name: string }) {
  const base = s.wins[0] / s.n
  const rows = s.cards.filter(c => !BASICS.has(c.name) && c.drawn >= 5)
  if (!rows.length) return null
  return (
    <div>
      <div className="mb-2 text-[13px] text-stone-400">Vittorie di {name} quando pesca la carta (media del mazzo {Math.round(base * 100)}%)</div>
      <div className="flex flex-col gap-1">
        {rows.map(c => {
          const r = c.won / c.drawn, d = Math.round((r - base) * 100)
          return (
            <div key={c.name} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3.5rem_4.5rem] items-center gap-2 text-[13px]">
              <span className="font-card truncate text-[12px] font-bold text-stone-200">{c.name}</span>
              <div className="relative h-4 rounded-sm bg-stone-900">
                <div className="h-4 rounded-sm" style={{ width: r * 100 + '%', background: d >= 0 ? PCOL[0] : '#9c5a5a' }} />
                <div className="absolute top-[-2px] h-5 w-px bg-stone-300" style={{ left: base * 100 + '%' }} />
              </div>
              <span className="text-right font-semibold tabular-nums text-stone-100">{Math.round(r * 100)}%</span>
              <span className={`text-right tabular-nums ${d > 0 ? 'text-emerald-300' : d < 0 ? 'text-red-300' : 'text-stone-500'}`}>{d > 0 ? '+' : ''}{d} · {c.drawn}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-1.5 text-[12px] text-stone-500">La riga verticale è la media. A destra: scarto dalla media e numero di partite in cui la carta è stata pescata. Terre base escluse.</p>
    </div>
  )
}
function MatchupTable({ rows, onPick, current }: { rows: { name: string; s: SimStats }[]; onPick: (s: SimStats) => void; current: SimStats | null }) {
  const tot = rows.reduce((a, r) => a + r.s.wins[0], 0), n = rows.reduce((a, r) => a + r.s.n, 0)
  return (
    <div className="rounded-md bg-stone-950/60 p-3 ring-1 ring-stone-800">
      <div className="mb-2 flex items-baseline justify-between text-[13px] text-stone-400"><span>Matchup (clicca per i dettagli)</span><span>Totale <b className="font-display text-[18px] text-stone-50">{Math.round(tot / n * 100)}%</b></span></div>
      {rows.map(r => {
        const p = r.s.wins[0] / r.s.n
        return (
          <button key={r.name} type="button" onClick={() => onPick(r.s)}
            className={`grid w-full grid-cols-[minmax(0,10rem)_minmax(0,1fr)_3.5rem_5rem] items-center gap-2 rounded px-1.5 py-1.5 text-left text-[13.5px] ${current === r.s ? 'bg-stone-800' : 'hover:bg-stone-900'}`}>
            <span className="truncate text-stone-200">contro {r.name}</span>
            <div className="h-4 rounded-sm bg-stone-900"><div className="h-4 rounded-sm" style={{ width: p * 100 + '%', background: p >= .5 ? PCOL[0] : PCOL[1] }} /></div>
            <span className="text-right font-semibold tabular-nums text-stone-100">{Math.round(p * 100)}%</span>
            <span className="text-right tabular-nums text-stone-500">{r.s.avgTurns.toFixed(1)} round</span>
          </button>
        )
      })}
    </div>
  )
}

function Modal({ open, onClose, title, wide, children }: { open: boolean; onClose: () => void; title: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" className={`relative w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'} rounded-lg border border-stone-700 bg-[#171310] shadow-2xl shadow-black`}>
        <div className="flex items-center gap-3 border-b border-stone-800 px-5 py-3.5">
          <div className="flex-1">{title}</div>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid h-9 w-9 place-items-center rounded-md text-stone-400 hover:bg-stone-800 hover:text-stone-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-col gap-4 p-5">{children}</div>
      </div>
    </div>
  )
}

/* ---------------- app ---------------- */
export default function App() {
  const [cfg, setCfg] = useState<PlayerCfg[]>([mkCfg('Tu', 'red', false), mkCfg('Bot', 'golgari', true)])
  const [format, setFormat] = useState<Format>('standard')
  const [draftFormat, setDraftFormat] = useState<Format>('standard')
  const [draft, setDraft] = useState<PlayerCfg[]>(cfg)
  const [seed, setSeed] = useState(1913)
  const [shuffleOn, setShuffleOn] = useState(true)
  const [starter, setStarter] = useState<0 | 1>(0)
  const [custom, setCustom] = useState<CardDef[]>([])
  const pool = useMemo(() => [...CARDS.map(c => custom.find(x => x.id === c.id) || c), ...custom.filter(x => !CARDS.some(c => c.id === x.id))], [custom])
  const gRef = useRef<Game>(newGame(cfg, seed, { shuffle: shuffleOn, starter, format }))
  const hist = useRef<Game[]>([])
  const [, setTick] = useState(0)
  const bump = () => setTick(t => t + 1)
  const g = gRef.current
  const [mode, setMode] = useState<'play' | 'watch'>('play')
  const [skipping, setSkipping] = useState(false)
  const [bottomSel, setBottomSel] = useState<number[]>([])
  const [recOpen, setRecOpen] = useState(false)
  const [record, setRecord] = useState<Rec[]>(() => { try { return JSON.parse(localStorage.getItem(REC_KEY) || '[]') } catch { return [] } })
  const recorded = useRef(new WeakSet<Game>())
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(450)
  const [sel, setSel] = useState<number | null>(null)
  const [targeting, setTargeting] = useState<{ pi: 0 | 1; idx: number } | null>(null)
  const [reveal, setReveal] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [setupTab, setSetupTab] = useState<0 | 1 | 2>(0)
  const [sim, setSim] = useState<SimStats | null>(null)
  const [simRunning, setSimRunning] = useState(false)
  const [labOpen, setLabOpen] = useState(false)
  const [labN, setLabN] = useState(200)
  const [labScope, setLabScope] = useState<'current' | 'gauntlet'>('current')
  const [matrix, setMatrix] = useState<{ name: string; s: SimStats }[] | null>(null)
  const [progress, setProgress] = useState('')

  const snap = () => { hist.current.push(structuredClone(g)); if (hist.current.length > 60) hist.current.shift() }
  const act = (f: () => void) => { snap(); f(); setSel(null); setTargeting(null); bump() }
  const undo = () => { const p = hist.current.pop(); if (p) { gRef.current = p; setSel(null); setTargeting(null); setPlaying(false); setSkipping(false); bump() } }
  const restart = (c = cfg, s = seed, f = format, st = starter) => { gRef.current = newGame(c, s, { shuffle: shuffleOn, starter: st, format: f }); hist.current = []; setSel(null); setTargeting(null); setPlaying(false); setSkipping(false); setBottomSel([]); bump() }

  const humans = ([0, 1] as const).filter(i => !g.p[i].bot)
  const decision = () => humans.some(i => needsDecision(gRef.current, i))
  useEffect(() => {
    if (!skipping) return
    const id = setInterval(() => {
      const gg = gRef.current
      if (gg.winner !== null || gg.pregame || humans.some(i => needsDecision(gg, i))) { setSkipping(false); return }
      advance(gg, false); bump()
    }, Math.max(120, speed / 2))
    return () => clearInterval(id)
  }, [skipping, speed])
  // record finished human games
  useEffect(() => {
    if (g.winner === null || recorded.current.has(g) || !humans.length) return
    recorded.current.add(g)
    const me = humans[0], opp = (1 - me) as 0 | 1
    const dn = (c: PlayerCfg) => arch(c.archetype).name + (JSON.stringify(c.library.map(e => [e.card.id, e.n])) === JSON.stringify(deckFor(arch(c.archetype), format).map(e => [e.card.id, e.n])) ? '' : ' (modificato)')
    const r: Rec = { t: Date.now(), me: dn(cfg[me]), opp: dn(cfg[opp]), format, res: g.winner === 'draw' ? 'P' : g.winner === me ? 'V' : 'S', rounds: Math.ceil(g.turn / 2), reason: g.reason, first: g.starter === me, mull: g.p[me].mull }
    setRecord(rs => { const n = [r, ...rs].slice(0, 500); try { localStorage.setItem(REC_KEY, JSON.stringify(n)) } catch { /* storage off */ } return n })
  })
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => {
      if (gRef.current.winner !== null) { setPlaying(false); return }
      advance(gRef.current, true); bump()
    }, speed)
    return () => clearInterval(id)
  }, [playing, speed])

  const targets: Target[] = targeting ? legalTargets(g, targeting.pi, g.p[targeting.pi].hand[targeting.idx]) : []
  const onHand = (pi: 0 | 1, idx: number) => {
    if (g.pregame) { if (!g.p[pi].bot && g.p[pi].mull) setBottomSel(b => b.includes(idx) ? b.filter(x => x !== idx) : b.length < g.p[pi].mull ? [...b, idx] : b); return }
    const c = g.p[pi].hand[idx]
    if (g.p[pi].bot || !c || !canCast(g, pi, c)) return
    if (needsTarget(c)) { setTargeting(t => t && t.pi === pi && t.idx === idx ? null : { pi, idx }); return }
    act(() => cast(g, pi, idx))
  }
  const tryTarget = (t: Target) => {
    if (!targeting) return false
    if (!targets.some(x => JSON.stringify(x) === JSON.stringify(t))) return false
    act(() => cast(g, targeting.pi, targeting.idx, t)); return true
  }
  const onCmd = (pi: 0 | 1) => { if (!g.p[pi].bot && canCastCmd(g, pi)) act(() => castCmd(g, pi)) }
  const onPlayer = (pi: 0 | 1) => { tryTarget({ kind: 'player', pi }) }
  const onPerm = (uid: number, owner: 0 | 1) => {
    if (targeting) { tryTarget({ kind: 'perm', uid }); return }
    const x = find(g, uid)?.perm; if (!x || g.winner !== null) return
    const di = (1 - g.active) as 0 | 1
    if (g.phase === 'attackers' && owner === g.active && !g.p[owner].bot && canAttack(g, x, owner)) {
      snap(); g.attackers = g.attackers.includes(uid) ? g.attackers.filter(u => u !== uid) : [...g.attackers, uid]; bump(); return
    }
    if (g.phase === 'blockers' && owner === di && !g.p[di].bot && !x.tapped) {
      const cur = Object.entries(g.blocks).find(([, bs]) => bs.includes(uid))
      if (cur) { snap(); g.blocks[+cur[0]] = g.blocks[+cur[0]].filter(u => u !== uid); setSel(null); bump(); return }
      setSel(s => s === uid ? null : uid); return
    }
    if (g.phase === 'blockers' && owner === g.active && sel !== null && g.attackers.includes(uid)) {
      const b = find(g, sel)?.perm
      if (b && canBlock(b, x)) { snap(); (g.blocks[uid] ||= []).push(sel); setSel(null); bump() }
    }
  }

  const doStep = () => act(() => advance(g, false))
  const doPass = () => { act(() => advance(g, false)); if (!decision()) setSkipping(true) }
  const doMull = () => { const hi = humans[0]; act(() => mulligan(g, hi)); setBottomSel([]) }
  const doKeep = () => { const hi = humans[0]; act(() => { keep(g, hi, [...bottomSel]); startAfterKeep(g) }); setBottomSel([]); setTimeout(() => { if (!humans.some(i => needsDecision(gRef.current, i))) setSkipping(true) }, 0) }
  const rematch = () => {
    const loser = g.winner === 0 ? 1 : g.winner === 1 ? 0 : (1 - g.starter) as 0 | 1
    const s2 = Math.floor(Math.random() * 99999); setSeed(s2); setStarter(loser as 0 | 1); restart(cfg, s2, format, loser as 0 | 1)
  }
  const setPlayMode = (m: 'play' | 'watch') => {
    setMode(m); setPlaying(false); setSkipping(false)
    const c = cfg.map((x, i) => i === 0 ? { ...x, bot: m === 'watch' } : x); setCfg(c)
    g.p[0].bot = m === 'watch'
    if (m === 'watch' && g.pregame) startAfterKeep(g)
    bump()
  }
  const doTurn = () => act(() => runTurn(g))
  const doGame = () => act(() => runGame(g))
  const runLab = () => {
    setSimRunning(true); setSim(null); setMatrix(null)
    if (labScope === 'current') {
      setProgress(`${labN} partite in corso…`)
      setTimeout(() => { setSim(simulate(cfg, labN, seed, shuffleOn, format)); setSimRunning(false); setProgress('') }, 30)
      return
    }
    const out: { name: string; s: SimStats }[] = []
    const step = (i: number) => {
      if (i >= ARCHETYPES.length) { setMatrix(out); setSim(out[0].s); setSimRunning(false); setProgress(''); return }
      const a = ARCHETYPES[i]
      setProgress(`Contro ${a.name} (${i + 1}/${ARCHETYPES.length})…`)
      setTimeout(() => {
        const opp: PlayerCfg = { ...cfg[1], name: a.name, archetype: a.id, library: deckFor(a, format), hand: [], field: [], commander: cardById(a.commander)! }
        out.push({ name: a.name, s: simulate([cfg[0], opp], labN, seed, shuffleOn, format) })
        step(i + 1)
      }, 30)
    }
    step(0)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (setupOpen || (e.target as HTMLElement).closest('input,select,textarea')) return
      if (e.key === 'Escape') { setTargeting(null); setSel(null) }
      if (e.key === ' ' && mode === 'play' && !g.pregame && g.winner === null) { e.preventDefault(); doPass() }
      if (e.key === 'ArrowRight' && mode === 'play') { e.preventDefault(); doStep() }
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo() }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })

  // prompt line
  const di = (1 - g.active) as 0 | 1
  const A = g.p[g.active], D = g.p[di]
  let prompt: React.ReactNode
  const hp = humans[0]
  if (g.winner !== null) prompt = <>
    <span className="flex items-center gap-2 font-semibold text-amber-200"><Crown className="h-4 w-4" />{g.winner === 'draw' ? 'Pareggio' : `${g.p[g.winner].name} vince`} al round {Math.ceil(g.turn / 2)}{g.reason === 'commander' ? ' (danni da comandante)' : ''}.</span>
    <button type="button" onClick={rematch} className="flex h-9 items-center gap-1.5 rounded-md bg-red-600 px-3 text-[14px] font-semibold text-white hover:bg-red-500"><RotateCcw className="h-4 w-4" />Rivincita</button>
    {humans.length > 0 && <button type="button" onClick={() => setRecOpen(true)} className="flex h-9 items-center gap-1.5 rounded-md px-3 text-[14px] text-stone-200 ring-1 ring-stone-600 hover:bg-stone-800"><BarChart3 className="h-4 w-4" />Registro</button>}</>
  else if (g.pregame && hp !== undefined) prompt = <>
    <span><b className="text-amber-200">Mano iniziale{g.p[hp].mull ? ` (mulligan ${g.p[hp].mull})` : ''}:</b> {g.p[hp].mull ? `scegli ${g.p[hp].mull} cart${g.p[hp].mull > 1 ? 'e' : 'a'} da mettere in fondo (${bottomSel.length}/${g.p[hp].mull}), poi Tieni.` : `${g.p[hp].hand.filter(c => c.type === 'land').length} terre su ${g.p[hp].hand.length}. Tieni o prendi mulligan.`} {g.starter === hp ? 'Inizi tu.' : 'Inizia il bot.'}</span>
    <button type="button" onClick={doKeep} disabled={bottomSel.length !== g.p[hp].mull} className="flex h-9 items-center gap-1.5 rounded-md bg-red-600 px-3 text-[14px] font-semibold text-white hover:bg-red-500 disabled:opacity-40">Tieni</button>
    <button type="button" onClick={doMull} disabled={g.p[hp].mull >= 6} className="flex h-9 items-center gap-1.5 rounded-md px-3 text-[14px] text-stone-200 ring-1 ring-stone-600 hover:bg-stone-800 disabled:opacity-40">Mulligan</button></>
  else if (skipping) prompt = <span className="text-stone-400">{A.name}: {PHASE_IT[g.phase].toLowerCase()}… <button type="button" onClick={() => setSkipping(false)} className="ml-2 rounded px-2 py-0.5 text-[13px] ring-1 ring-stone-600 hover:bg-stone-800">Ferma qui</button></span>
  else if (targeting) prompt = <>
    <span className="font-semibold text-amber-200">Scegli il bersaglio per {g.p[targeting.pi].hand[targeting.idx]?.name}</span>
    <span className="text-stone-400">(creature o ritratti evidenziati)</span>
    <button type="button" onClick={() => setTargeting(null)} className="ml-1 flex h-8 items-center gap-1 rounded-md px-2 text-[13px] ring-1 ring-stone-600 hover:bg-stone-800"><X className="h-3.5 w-3.5" />Annulla</button></>
  else if (g.phase === 'attackers' && !A.bot) prompt = <span><b className="text-red-300">{A.name}:</b> clicca le creature per dichiararle attaccanti ({g.attackers.length} selezionate), poi Passa.</span>
  else if (g.phase === 'blockers' && !D.bot) prompt = <span><b className="text-sky-300">{D.name}:</b> {sel !== null ? "ora clicca l'attaccante da bloccare." : 'seleziona un tuo bloccante, poi l’attaccante. Puoi lanciare istantanei prima del danno.'}</span>
  else if ((g.phase === 'main1' || g.phase === 'main2') && !A.bot) prompt = <span><b style={{ color: PCOL[g.active] }}>{A.name}:</b> gioca una terra e lancia magie cliccando le carte in mano evidenziate.</span>
  else if (g.phase === 'blockers' && !A.bot) prompt = <span>{D.name} ha dichiarato i blocchi. Puoi lanciare istantanei (es. potenziamenti) prima del danno.</span>
  else prompt = <span className="text-stone-400">{PHASE_IT[g.phase]} — {mode === 'watch' ? 'decide il bot' : 'niente da decidere, premi Passa'}.</span>

  const switchFormat = (f: Format) => {
    setDraftFormat(f)
    setDraft(d => d.map(c => ({ ...c, life: f === 'commander' ? 40 : 20, library: deckFor(arch(c.archetype), f), commander: c.commander || cardById(arch(c.archetype).commander)! })))
  }
  const btn = 'flex h-10 items-center gap-1.5 rounded-md px-3 text-[14px] font-semibold transition-colors disabled:opacity-40'
  const closeSim = useCallback(() => setLabOpen(false), [])
  const closeRec = useCallback(() => setRecOpen(false), [])
  const closeSetup = useCallback(() => setSetupOpen(false), [])
  const openSetup = () => { setDraft(cfg.map(c => ({ ...c }))); setDraftFormat(format); setSetupTab(0); setSetupOpen(true) }
  const applySetup = () => { setMode(draft[0].bot ? 'watch' : 'play'); setCfg(draft); setFormat(draftFormat); restart(draft, seed, draftFormat); setSetupOpen(false); setSim(null) }

  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center gap-3 border-b border-stone-800 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-red-700 text-white shadow-lg shadow-red-900/40"><Swords className="h-5 w-5" /></span>
          <div>
            <h1 className="font-display text-[20px] font-extrabold leading-none tracking-tight text-stone-50">Arena di combattimento</h1>
            <p className="mt-0.5 text-[12.5px] text-stone-400">{format === 'commander' ? 'Commander · ' : ''}{arch(cfg[0].archetype).name} contro {arch(cfg[1].archetype).name} · seed {seed}</p>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-md bg-stone-900 p-0.5 ring-1 ring-stone-700" role="tablist">
            {([['play', 'Gioca contro il bot'], ['watch', 'Bot contro bot']] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setPlayMode(k)}
                className={`h-9 rounded px-3 text-[14px] font-semibold ${mode === k ? 'bg-stone-100 text-stone-950' : 'text-stone-400 hover:text-stone-200'}`}>{l}</button>
            ))}
          </div>
          <button type="button" onClick={openSetup} className={btn + ' text-stone-200 ring-1 ring-stone-700 hover:bg-stone-800'}><Settings2 className="h-4 w-4" />Setup</button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-stone-800 bg-[#14100e] px-4 py-2.5 sm:px-5">
        {mode === 'play' ? (
          <>
            <button type="button" onClick={doPass} disabled={g.winner !== null || g.pregame || skipping} title="Spazio" className={btn + ' bg-red-600 text-white hover:bg-red-500'}><FastForward className="h-4 w-4" />Passa</button>
            <button type="button" onClick={doStep} disabled={g.winner !== null || g.pregame || skipping} title="Freccia destra" className={btn + ' text-stone-200 ring-1 ring-stone-700 hover:bg-stone-800'}><SkipForward className="h-4 w-4" />Una fase</button>
            <label className="flex items-center gap-2 text-[13px] text-stone-400">Ritmo del bot
              <input type="range" min={150} max={1500} step={50} value={1650 - speed} onChange={e => setSpeed(1650 - +e.target.value)} className="w-20 accent-red-500" /></label>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setPlaying(p => !p)} disabled={g.winner !== null} className={btn + ' bg-red-600 text-white hover:bg-red-500'}>
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? 'Pausa' : 'Riproduci'}</button>
            <label className="flex items-center gap-2 text-[13px] text-stone-400">Velocità
              <input type="range" min={150} max={1500} step={50} value={1650 - speed} onChange={e => setSpeed(1650 - +e.target.value)} className="w-24 accent-red-500" /></label>
            <button type="button" onClick={doTurn} disabled={g.winner !== null} className={btn + ' text-stone-200 ring-1 ring-stone-700 hover:bg-stone-800'}><FastForward className="h-4 w-4" />Esegui turno</button>
            <button type="button" onClick={doGame} disabled={g.winner !== null} className={btn + ' text-stone-200 ring-1 ring-stone-700 hover:bg-stone-800'}><Crown className="h-4 w-4" />Fino alla fine</button>
          </>
        )}
        <button type="button" onClick={() => setRecOpen(true)} className={btn + ' text-stone-200 ring-1 ring-stone-700 hover:bg-stone-800'}><BarChart3 className="h-4 w-4" />Registro <span className="tabular-nums text-stone-400">{record.length}</span></button>
        <button type="button" onClick={() => setLabOpen(true)} className={btn + ' text-stone-300 hover:bg-stone-800'}><Bot className="h-4 w-4" />Simula bot vs bot</button>
        <span className="mx-1 hidden h-6 w-px bg-stone-800 sm:block" />
        <button type="button" onClick={undo} disabled={!hist.current.length} title="Annulla (Ctrl+Z)" className={btn + ' text-stone-300 hover:bg-stone-800'}><Undo2 className="h-4 w-4" />Annulla</button>
        <button type="button" onClick={() => restart()} className={btn + ' text-stone-300 hover:bg-stone-800'}><RotateCcw className="h-4 w-4" />Ricomincia</button>
        <button type="button" onClick={() => { const s = Math.floor(Math.random() * 99999); setSeed(s); restart(cfg, s) }} className={btn + ' text-stone-300 hover:bg-stone-800'}><Dices className="h-4 w-4" />Nuova partita</button>
        <button type="button" onClick={() => setReveal(r => !r)} className={btn + ` ml-auto ${reveal ? 'text-amber-200' : 'text-stone-400'} hover:bg-stone-800`}><Hand className="h-4 w-4" />{reveal ? 'Mani scoperte' : 'Mani coperte'}</button>
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col lg:h-[calc(100vh-128px)] lg:overflow-y-auto">
          <Zone g={g} pi={1} top ui={{ reveal, sel, targeting, targets, bottomSel, onPerm, onPlayer, onHand, onCmd }} />
          <PhaseTrack g={g} prompt={prompt} />
          <Zone g={g} pi={0} top={false} ui={{ reveal, sel, targeting, targets, bottomSel, onPerm, onPlayer, onHand, onCmd }} />
        </div>
        <CombatLog log={g.log} names={g.p.map(p => p.name)} />
      </main>

      <Modal open={recOpen} onClose={closeRec} wide title={<h2 className="font-display text-[22px] font-bold text-stone-50">Registro delle tue partite</h2>}>
        <RecordPanel rec={record} onClear={() => { setRecord([]); try { localStorage.removeItem(REC_KEY) } catch { /* storage off */ } }} />
      </Modal>
      <Modal open={labOpen} onClose={closeSim} wide title={<div>
        <h2 className="font-display text-[22px] font-bold text-stone-50">Simulazione bot contro bot</h2>
        <p className="text-[13px] text-stone-400">{cfg[0].name} · {arch(cfg[0].archetype).name}{format === 'commander' ? ' · Commander' : ''} · bot {PROFILE_IT[cfg[0].profile].toLowerCase()} · seed {seed}</p></div>}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 text-[12px] text-stone-400">Partite
            <div className="flex rounded-md bg-stone-950 p-0.5 ring-1 ring-stone-700">
              {[100, 200, 500, 1000].map(n => <button key={n} type="button" onClick={() => setLabN(n)}
                className={`h-9 rounded px-3 text-[14px] font-semibold tabular-nums ${labN === n ? 'bg-stone-100 text-stone-950' : 'text-stone-400'}`}>{n}</button>)}
            </div></div>
          <div className="flex flex-col gap-1 text-[12px] text-stone-400">Avversari
            <div className="flex rounded-md bg-stone-950 p-0.5 ring-1 ring-stone-700">
              {([['current', `Solo ${cfg[1].name}`], ['gauntlet', 'Tutti gli archetipi']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setLabScope(k)}
                className={`h-9 rounded px-3 text-[14px] font-semibold ${labScope === k ? 'bg-stone-100 text-stone-950' : 'text-stone-400'}`}>{l}</button>)}
            </div></div>
          <button type="button" onClick={runLab} disabled={simRunning} className={btn + ' bg-red-600 text-white hover:bg-red-500'}><Play className="h-4 w-4" />{simRunning ? progress || 'Simulo…' : 'Avvia test'}</button>
          <button type="button" onClick={() => { closeSim(); openSetup() }} className={btn + ' text-stone-300 hover:bg-stone-800'}><Settings2 className="h-4 w-4" />Modifica mazzi</button>
        </div>
        {matrix && <MatchupTable rows={matrix} onPick={s => setSim(s)} current={sim} />}
        {sim && <SimPanel s={sim} format={format} names={[cfg[0].name, matrix?.find(m => m.s === sim)?.name ?? cfg[1].name]} archs={[arch(cfg[0].archetype).name, matrix?.find(m => m.s === sim)?.name ?? arch(cfg[1].archetype).name]} />}
        {!sim && !simRunning && <p className="text-[14px] text-stone-400">Ogni partita è giocata per intero dai bot con i rispettivi profili, alternando chi inizia. Il risultato mostra le percentuali di vittoria, la durata e quanto vince {cfg[0].name} nelle partite in cui pesca ciascuna carta.</p>}
      </Modal>

      <Modal open={setupOpen} onClose={closeSetup} wide title={<h2 className="font-display text-[22px] font-bold text-stone-50">Setup della partita</h2>}>
          <div className="flex gap-1 border-b border-stone-800">
            {[draft[0].name, draft[1].name, 'Regole e seed'].map((l, i) => (
              <button key={i} type="button" onClick={() => setSetupTab(i as 0 | 1 | 2)}
                className={`-mb-px flex h-10 items-center gap-2 border-b-2 px-3 text-[14px] font-semibold ${setupTab === i ? 'border-red-500 text-stone-50' : 'border-transparent text-stone-400 hover:text-stone-200'}`}>
                {i < 2 && <span className="h-2 w-2 rounded-full" style={{ background: PCOL[i] }} />}{l}</button>
            ))}
          </div>
          {setupTab < 2 ? (
            <PlayerSetup key={setupTab} idx={setupTab} format={draftFormat} c={draft[setupTab]} pool={pool}
              onPool={card => setCustom(cs => [...cs.filter(x => x.id !== card.id), card])}
              onChange={c => setDraft(d => d.map((x, i) => i === setupTab ? c : x))} />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1 text-[12px] text-stone-400 sm:col-span-3">Formato
                <div className="grid grid-cols-2 gap-2">
                  {([['standard', 'Standard / Modern', '20 PV, mazzi da 24 carte'], ['commander', 'Commander', '40 PV, mazzi da 48, comandante, danni da comandante e tassa']] as const).map(([k, l, d]) => (
                    <button key={k} type="button" onClick={() => switchFormat(k)}
                      className={`flex flex-col items-start gap-0.5 rounded-md p-3 text-left ring-1 ${draftFormat === k ? 'bg-stone-800 ring-stone-300' : 'bg-stone-950 ring-stone-800 hover:ring-stone-600'}`}>
                      <span className="flex items-center gap-1.5 text-[15px] font-semibold text-stone-100">{k === 'commander' && <CrownI className="h-4 w-4 text-amber-300" />}{l}</span>
                      <span className="text-[12.5px] text-stone-400">{d}</span>
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-stone-500">Cambiare formato ricarica i mazzi degli archetipi e imposta i punti vita.</span>
              </div>
              <label className="flex flex-col gap-1 text-[12px] text-stone-400">Seed (stesso seed = stessa partita)
                <input type="number" className="h-10 rounded-md border border-stone-700 bg-stone-950 px-2.5 text-[16px] text-stone-100" value={seed} onChange={e => setSeed(+e.target.value || 0)} /></label>
              <div className="flex flex-col gap-1 text-[12px] text-stone-400">Mazzi
                <button type="button" onClick={() => setShuffleOn(s => !s)} className={`h-10 rounded-md text-[14px] font-semibold ring-1 ${shuffleOn ? 'bg-stone-100 text-stone-950 ring-stone-100' : 'bg-stone-950 text-stone-300 ring-stone-700'}`}>
                  {shuffleOn ? 'Mescolati (probabilistico)' : 'Ordine fisso (deterministico)'}</button></div>
              <div className="flex flex-col gap-1 text-[12px] text-stone-400">Inizia
                <div className="flex gap-1">{[0, 1].map(i => <button key={i} type="button" onClick={() => setStarter(i as 0 | 1)}
                  className={`h-10 flex-1 rounded-md text-[14px] font-semibold ring-1 ${starter === i ? 'bg-stone-100 text-stone-950 ring-stone-100' : 'bg-stone-950 text-stone-300 ring-stone-700'}`}>{draft[i].name}</button>)}</div></div>
              <p className="text-[13px] leading-relaxed text-stone-400 sm:col-span-3">
                Con il campo iniziale puoi ricreare un board state preciso: quelle creature entrano senza debolezza da evocazione. Se la mano iniziale ha meno di 7 carte, il resto si pesca dal mazzo.
                Il primo giocatore salta la pescata del turno 1. Limite di 60 turni, poi pareggio.
              </p>
            </div>
          )}
          <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 rounded-b-lg border-t border-stone-800 bg-[#171310] px-5 py-3">
            <button type="button" onClick={() => setSetupOpen(false)} className={btn + ' text-stone-300 hover:bg-stone-800'}>Chiudi</button>
            <button type="button" onClick={applySetup} className={btn + ' bg-red-600 text-white hover:bg-red-500'}>Applica e nuova partita</button>
          </div>
      </Modal>
    </div>
  )
}
