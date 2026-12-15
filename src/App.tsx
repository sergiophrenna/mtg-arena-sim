import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Swords, Shield, Moon, Feather, Zap, Skull, ChevronsRight, HeartPulse, Rabbit, Eye, ArrowUpToLine, Heart, Crown, Bot, User,
  Hourglass, Ghost, ShieldBan, ShieldCheck, Flame, Footprints, Bug, Undo2, Settings2, X, Plus, Minus, Shuffle, Layers, Hand, Maximize2, Copy, ScrollText, Sparkles, Droplet, Users, Wand2,
  SkipForward, BookOpen, Archive, Check, Ban, Play, Pause, RotateCcw, Search, ImageIcon, MoreVertical, ChevronRight, Upload,
} from 'lucide-react'
import { PlayPage, DecksPage, Builder, buildStarters, type StartSeat } from './pages'
import { DeckView } from './deckview'
import { thinker, apply as applyAct } from './search'
import { think } from './think'
import { type Item, abilities, activate, answer, answers, describe, pass, scripted, targetName, tick } from './effects'
import { type Deck, listDecks, saveDeck, deleteDeck, newId } from './decks'
import {
  type CardDef, type Color, COLORS, type KW, KWS, KW_IT, SIM_IT, cmc, findCard, searchCards, loadDB, DB_META, fetchCardOnline, ARCHETYPES,
} from './cards'
import {
  type Table, type Seat, type Perm, type SeatCfg, type Fmt, type BotProfile, FMT, PH, PH_IT, BOT_IT, newTable, keepHand, mulligan, draw,
  castFromHand, castCommander, createToken, nextPhase, declareAttack, resolveCombat, leave, findPerm, checkLoss, botStep, aiBlock, canBlock,
  avail, cmdCost, def, isCreature, isLand, pw, tg, kws, has, pname, card, log, winner, cmdLegalIssues, genDeck,
} from './table'

/* Visual system: slate black ground, translucent anthracite panels, hairline gold frames, WUBRG badges. */
export const GOLD = '#C89B3C'
export const SEATC = ['#C89B3C', '#6E9BE8', '#D0675F', '#5DB384']
const KW_ICON: Record<KW, typeof Feather> = { flying: Feather, reach: ArrowUpToLine, first: Zap, double: Zap, deathtouch: Skull, trample: ChevronsRight, lifelink: HeartPulse, haste: Rabbit, vigilance: Eye,
  flash: Hourglass, menace: Users, defender: Shield, hexproof: ShieldBan, shroud: ShieldBan, ward: ShieldBan, indestructible: ShieldCheck, prowess: Flame, infect: Bug, undying: RotateCcw, persist: RotateCcw, fear: Ghost, intimidate: Ghost, shadow: Ghost, horsemanship: Footprints, skulk: Footprints, unblockable: Footprints, noblock: Ban, mustattack: Swords }
export const panel = 'rounded-lg border border-[#C89B3C]/25 bg-[#181B20]/80 backdrop-blur'
export const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13.5px] font-medium transition-colors disabled:opacity-35 disabled:pointer-events-none'
export const btnGold = btn + ' bg-[#C89B3C] text-[#0D0F12] hover:bg-[#d8ac4d]'
export const btnLine = btn + ' border border-[#C89B3C]/35 text-stone-200 hover:bg-[#C89B3C]/10'
export const btnGhost = btn + ' text-stone-300 hover:bg-white/5'

export function Pip({ c, n, size = 14 }: { c: Color | 'C'; n?: number; size?: number }) {
  const cls = n !== undefined ? `ms-${Math.min(n, 20)}` : c === 'C' ? 'ms-c' : `ms-${c.toLowerCase()}`
  return <i className={`ms ms-cost ms-shadow ${cls}`} style={{ fontSize: size }} aria-label={n !== undefined ? String(n) : c} />
}
export function Cost({ c, size = 14, tax = 0 }: { c: CardDef; size?: number; tax?: number }) {
  if (c.type === 'land') return null
  const g = c.cost.g + tax
  return (
    <span className="inline-flex gap-0.5">
      {g > 0 && <Pip c="C" n={g} size={size} />}
      {(c.cost.h || []).map((h, i) => <i key={i} className={`ms ms-cost ms-shadow ms-${h.toLowerCase()}`} style={{ fontSize: size }} />)}
      {COLORS.flatMap(k => Array.from({ length: c.cost[k] || 0 }, (_, i) => <Pip key={k + i} c={k} size={size} />))}
    </span>
  )
}
export const Identity = ({ ci, size = 13 }: { ci: Color[]; size?: number }) => <span className="inline-flex gap-0.5">{ci.length ? ci.map(k => <Pip key={k} c={k} size={size} />) : <Pip c="C" size={size} />}</span>
const frameBg = (c?: CardDef) => {
  const M: Record<string, string> = { W: '#efe6cc', U: '#3a7fd0', B: '#3b3242', R: '#cf4a34', G: '#2f8a52' }
  const cs = c ? (c.type === 'land' ? (c.produces || []).filter(x => x !== 'C') : c.ci) : []
  if (!cs.length) return '#8a8178'
  if (cs.length > 2) return GOLD
  return cs.length === 1 ? M[cs[0]] : `linear-gradient(90deg, ${M[cs[0]]}, ${M[cs[1]]})`
}
/* versione scelta per ogni carta (id Scryfall della stampa), raccolta dai mazzi salvati */
export const ART: Record<string, string> = {}
export const imgUrl = (name: string, v: 'small' | 'normal' | 'art_crop' = 'normal', id = ART[name]) => id
  ? `https://api.scryfall.com/cards/${id}?format=image&version=${v}`
  : `https://api.scryfall.com/cards/named?format=image&version=${v}&exact=${encodeURIComponent(name)}`
/* Scryfall rifiuta le richieste quando sono troppe insieme (429): riprova con pausa crescente prima di passare al solo testo */
export const retryImg = (e: React.SyntheticEvent<HTMLImageElement>, fail: (v: boolean) => void) => {
  const i = e.currentTarget, k = +(i.dataset.r || 0)
  if (k >= 4) return fail(false)
  i.dataset.r = String(k + 1)
  setTimeout(() => { i.src = i.src.replace(/&r=\d+$/, '') + '&r=' + (k + 1) }, 800 * (k + 1) + Math.random() * 800)
}

/* ---------------- card tile ---------------- */
export function CardTile({ p, name, size, onClick, selected, images, badge, dim }: {
  p?: Perm; name: string; size: 'sm' | 'md' | 'lg'; onClick?: () => void; selected?: boolean; images: boolean; badge?: React.ReactNode; dim?: boolean
}) {
  const c = p ? def(p) : card(name)
  const [imgOk, setImgOk] = useState(true)
  const W = { sm: 'w-[62px] h-[86px]', md: 'w-[92px] h-[128px]', lg: 'w-[108px] h-[150px]' }[size]
  const sick = p && p.sick && isCreature(p) && !has(p, 'haste')
  const showImg = images && imgOk && !p?.token && !!c
  const P = p ? pw(p) : c?.power, T = p ? tg(p) - p.dmg : c?.toughness
  const isC = p ? isCreature(p) : c?.type === 'creature'
  const title = p?.token ? `Pedina ${p.token.name} ${p.token.p}/${p.token.t}` : c ? `${c.name}\n${c.typeLine}\n\n${c.oracle}\n\n${scripted(c.name) ? 'Effetti automatici' : SIM_IT[c.sim]}` : name
  return (
    <button type="button" onClick={onClick} aria-label={title.split('\n')[0]} data-card={p?.token ? undefined : name}
      className={`group relative shrink-0 ${W} overflow-hidden rounded-[7px] text-left transition-all duration-300 ease-out ${p ? 'wb-enter' : ''} ${p?.atk !== undefined ? 'wb-attack' : ''}
        ${p?.tapped ? 'rotate-[9deg] opacity-60' : ''} ${dim ? 'opacity-40' : ''}
        ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}
        ${selected ? 'ring-2 ring-[#f2d28a] ring-offset-2 ring-offset-[#0D0F12]' : ''}
        ${p?.atk !== undefined ? 'shadow-[0_0_0_2px_#e5484d,0_0_18px_-4px_#e5484d]' : p?.blk !== undefined ? 'shadow-[0_0_0_2px_#6E9BE8]' : ''}`}>
      {showImg ? (
        <img src={imgUrl(name, size === 'sm' ? 'small' : 'normal')} alt={name} loading="lazy" onError={e => retryImg(e, setImgOk)} className="h-full w-full object-cover" />
      ) : (
        <div className={`flex h-full flex-col border bg-[#1d1f24] ${sick ? 'border-dashed border-violet-300/60' : 'border-[#C89B3C]/40'} rounded-[7px]`}>
          <div className="h-1 w-full" style={{ background: p?.token ? '#9aa0a8' : frameBg(c) }} />
          <div className={`font-card px-1 pt-0.5 font-bold leading-tight text-stone-100 ${size === 'sm' ? 'text-[9.5px] line-clamp-2' : 'text-[11px] line-clamp-2'}`}>{p ? pname(p) : name}</div>
          {c && size !== 'sm' && <div className="px-1 pt-0.5"><Cost c={c} size={11} /></div>}
          {size !== 'sm' && <div className="truncate px-1 pt-0.5 text-[9.5px] text-stone-400">{p?.token ? 'Pedina' : c?.typeLine.split(' — ')[0]}</div>}
          <div className="mt-auto flex flex-wrap gap-0.5 px-1">
            {(p ? kws(p) : c?.kw || []).slice(0, size === 'sm' ? 2 : 4).map(k => { const I = KW_ICON[k]; return <I key={k} className="h-3 w-3 text-stone-300" /> })}
          </div>
          {!isC && c?.type === 'land' && <div className="px-1 pb-1"><span className="inline-flex gap-0.5">{(c.produces || []).map(m => <Pip key={m} c={m} size={11} />)}</span></div>}
        </div>
      )}
      {isC && <span className="absolute bottom-1 right-1 rounded bg-[#0D0F12]/90 px-1 text-[11.5px] font-bold tabular-nums leading-[16px] ring-1 ring-[#C89B3C]/50">
        <span className={p?.p1 ? 'text-emerald-300' : 'text-stone-100'}>{P}</span><span className="text-stone-500">/</span><span className={p?.dmg ? 'text-red-400' : p?.p1 ? 'text-emerald-300' : 'text-stone-100'}>{T}</span></span>}
      {p?.p1 ? <span className="absolute left-1 top-1/2 rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">+{p.p1}</span> : null}
      {p?.cmd && <span className="absolute right-1 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#C89B3C] text-[#0D0F12]"><Crown className="h-2.5 w-2.5" /></span>}
      {sick && <Moon className="absolute left-1 bottom-1 h-3 w-3 text-violet-300" />}
      {!!p?.loy && <span className="absolute bottom-1 right-1 rounded-sm bg-[#0D0F12] px-1 text-[12px] font-bold text-stone-100 ring-1 ring-[#C89B3C]/60">{p.loy}</span>}
      {c && c.sim > 0 && !scripted(c.name) && !p?.token && <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${c.sim === 1 ? 'bg-amber-300' : 'bg-stone-500'}`} />}
      {badge}
    </button>
  )
}

/* ---------------- commander plate ---------------- */
function CommanderPlate({ t, i, ctl, onAct, compact }: { t: Table; i: number; ctl: boolean; onAct: (label: string, hidden: boolean, fn: (t: Table) => void) => void; compact?: boolean }) {
  const s = t.seats[i]
  const sources = t.seats.flatMap((o, k) => k === i || o.kind === 'off' ? [] : o.cmds.map(c => ({ k, name: c.name })))
  const thr = FMT[t.fmt].cmd
  return (
    <div className={`flex flex-wrap items-start gap-2 ${compact ? '' : ''}`}>
      {s.cmds.map((slot, k) => {
        const c = card(slot.name)
        return (
          <div key={k} className="flex items-center gap-2 rounded-md border border-[#C89B3C]/40 bg-[#0D0F12]/70 px-2 py-1.5">
            <Crown className="h-3.5 w-3.5 shrink-0" style={{ color: GOLD }} />
            <div className="min-w-0">
              <div className="font-card max-w-[150px] truncate text-[12px] font-bold text-stone-100" title={c?.oracle}>{slot.name}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                {slot.zone ? 'Zona di comando' : 'In campo'}
                {c && <Cost c={c} size={11} tax={slot.casts * 2} />}
              </div>
            </div>
            <div className="flex items-center rounded border border-[#C89B3C]/30" title="Tassa del comandante (lanci dalla zona)">
              <button type="button" disabled={!ctl || !slot.casts} onClick={() => onAct('Tassa −2', false, x => { x.seats[i].cmds[k].casts-- })} className="grid h-6 w-5 place-items-center text-stone-400 hover:text-stone-100 disabled:opacity-30"><Minus className="h-3 w-3" /></button>
              <span className="px-1 text-[11.5px] font-semibold tabular-nums" style={{ color: GOLD }}>+{slot.casts * 2}</span>
              <button type="button" disabled={!ctl} onClick={() => onAct('Tassa +2', false, x => { x.seats[i].cmds[k].casts++ })} className="grid h-6 w-5 place-items-center text-stone-400 hover:text-stone-100 disabled:opacity-30"><Plus className="h-3 w-3" /></button>
            </div>
            {slot.zone && ctl && !compact && (
              <button type="button" className={btnGold + ' h-7 px-2 text-[12px]'} onClick={() => onAct(`Lancia ${slot.name}`, false, x => {
                const r = castCommander(x, i, k)
                if (!r.ok) { castCommander(x, i, k, true) }
              })}>Lancia</button>
            )}
          </div>
        )
      })}
      {sources.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="Danni da comandante subiti">
          {sources.map(src => {
            const key = `${src.k}|${src.name}`, n = s.cmdDmg[key] || 0
            return (
              <div key={key} title={`Danni da ${src.name} (${t.seats[src.k].name}) · soglia ${thr}`}
                className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11.5px] ${n >= thr - 5 ? 'border-red-500/60 bg-red-950/40' : 'border-white/10 bg-[#0D0F12]/60'}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: SEATC[src.k] }} />
                <span className="max-w-[96px] truncate text-stone-400">{src.name.split(',')[0]}</span>
                {ctl && <button type="button" onClick={() => onAct('Danno comandante −1', false, x => { x.seats[i].cmdDmg[key] = Math.max(0, n - 1) })} className="text-stone-500 hover:text-stone-100"><Minus className="h-3 w-3" /></button>}
                <span className="min-w-[1.5em] text-center font-semibold tabular-nums text-stone-100">{n}</span>
                {ctl && <button type="button" onClick={() => onAct('Danno comandante +1', false, x => { x.seats[i].cmdDmg[key] = n + 1; x.seats[i].life--; checkLoss(x) })} className="text-stone-500 hover:text-stone-100"><Plus className="h-3 w-3" /></button>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ---------------- seat header (life, poison, mana) ---------------- */
function SeatHeader({ t, i, ctl, onAct, onExpand, you, me }: { t: Table; i: number; ctl: boolean; onAct: (label: string, hidden: boolean, fn: (t: Table) => void) => void; onExpand?: () => void; you: boolean; me?: string }) {
  const s = t.seats[i], av = avail(s)
  const life = (d: number) => onAct(`PV ${d > 0 ? '+' : ''}${d}`, false, x => { x.seats[i].life += d; checkLoss(x) })
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="h-8 w-1 rounded-full" style={{ background: SEATC[i] }} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-card truncate text-[14px] font-bold text-stone-50">{s.name}</span>
          {s.kind === 'bot' ? <span className="inline-flex items-center gap-1 rounded-sm bg-white/5 px-1.5 text-[10.5px] text-stone-400"><Bot className="h-3 w-3" />{BOT_IT[s.profile]}</span> : you ? <span className="rounded-sm px-1.5 text-[10.5px] font-semibold text-[#0D0F12]" style={{ background: GOLD }}>tu</span> : null}
          {t.active === i && t.started && <span className="rounded-sm border px-1 text-[10.5px]" style={{ borderColor: GOLD, color: GOLD }}>di turno</span>}
          {s.lost && <span className="rounded-sm bg-red-900/60 px-1 text-[10.5px] text-red-200">eliminato</span>}
          {me && s.kind === 'human' && s.owner !== me && <button type="button" onClick={() => onAct(`Si siede al posto di ${s.name}`, false, x => { for (const o of x.seats) if (o.owner === me) o.owner = null; x.seats[i].owner = me })} className="rounded-sm border border-[#C89B3C]/50 px-1.5 text-[10.5px]" style={{ color: GOLD }}>{s.owner ? 'Prendi il posto' : 'Siediti qui'}</button>}
        </div>
        <div className="text-[11.5px] text-stone-400 tabular-nums">Mano {s.hand.length} · Grimorio {s.lib.length} · Cimitero {s.gy.length} · Esilio {s.ex.length}</div>
      </div>
      <div className="flex items-center gap-1">
        {ctl && <button type="button" onClick={() => life(-1)} onContextMenu={e => { e.preventDefault(); life(-5) }} className="grid h-7 w-7 place-items-center rounded-full border border-white/10 text-stone-300 hover:bg-white/5" aria-label="Perdi 1 PV"><Minus className="h-3.5 w-3.5" /></button>}
        <span key={s.life} className={`wb-life font-display min-w-[2.2ch] text-center text-[28px] font-bold tabular-nums leading-none ${s.life <= 10 ? 'text-red-400' : 'text-stone-50'}`}>{s.life}</span>
        {ctl && <button type="button" onClick={() => life(1)} onContextMenu={e => { e.preventDefault(); life(5) }} className="grid h-7 w-7 place-items-center rounded-full border border-white/10 text-stone-300 hover:bg-white/5" aria-label="Guadagna 1 PV"><Plus className="h-3.5 w-3.5" /></button>}
      </div>
      <div className="flex items-center gap-1 rounded-full border border-emerald-500/30 px-1.5 py-0.5 text-[12px] text-emerald-200" title="Segnalini veleno (10 = sconfitta)">
        <Droplet className="h-3.5 w-3.5" />
        {ctl && <button type="button" onClick={() => onAct('Veleno −1', false, x => { x.seats[i].poison = Math.max(0, s.poison - 1) })}><Minus className="h-3 w-3" /></button>}
        <span className="tabular-nums">{s.poison}</span>
        {ctl && <button type="button" onClick={() => onAct('Veleno +1', false, x => { x.seats[i].poison++; checkLoss(x) })}><Plus className="h-3 w-3" /></button>}
      </div>
      <div className="flex items-center gap-1">
        {([...COLORS, 'C'] as const).filter(k => av[k]).map(k => <span key={k} className="inline-flex items-center gap-0.5 text-[11.5px] tabular-nums text-stone-300"><Pip c={k} size={12} />{av[k]}</span>)}
      </div>
      {onExpand && <button type="button" onClick={onExpand} className="ml-auto grid h-8 w-8 place-items-center rounded-md text-stone-400 hover:bg-white/5 hover:text-stone-100" aria-label="Espandi il tavolo"><Maximize2 className="h-4 w-4" /></button>}
    </div>
  )
}

/* ---------------- board of one seat ---------------- */
function Board({ t, i, size, images, sel, onPerm }: { t: Table; i: number; size: 'sm' | 'md'; images: boolean; sel: number | null; onPerm: (uid: number, i: number) => void }) {
  const s = t.seats[i]
  const cr = s.bf.filter(isCreature), lands = s.bf.filter(p => !isCreature(p) && isLand(p)), other = s.bf.filter(p => !isCreature(p) && !isLand(p))
  const blockName = (p: Perm) => { if (p.blk === undefined) return null; const f = findPerm(t, p.blk); return f ? pname(f.p) : null }
  const row = (ps: Perm[], sz: 'sm' | 'md') => ps.map(p => (
    <CardTile key={p.uid} p={p} name={p.name} size={sz} images={images} selected={sel === p.uid} onClick={() => onPerm(p.uid, i)}
      badge={p.atk !== undefined ? <span className="absolute inset-x-0 top-0 truncate bg-red-600/90 px-1 text-[9.5px] font-semibold text-white">→ {t.seats[p.atk].name}</span>
        : p.blk !== undefined ? <span className="absolute inset-x-0 top-0 truncate bg-sky-700/90 px-1 text-[9.5px] font-semibold text-white">blocca {blockName(p)}</span> : undefined} />
  ))
  const landGroups = useMemo(() => {
    const m = new Map<string, Perm[]>(); for (const l of lands) m.set(l.name, [...(m.get(l.name) || []), l]); return [...m.entries()]
  }, [lands.map(l => l.uid + (l.tapped ? 't' : '')).join()])
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex flex-wrap items-end gap-2 ${size === 'sm' ? 'min-h-[92px]' : 'min-h-[134px]'}`}>
        {cr.length ? row(cr, size) : <span className="self-center text-[12.5px] italic text-stone-600">Nessuna creatura</span>}
      </div>
      {(other.length > 0 || landGroups.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {size === 'md' && row(other, 'sm')}
          {size === 'sm' && other.map(p => (
            <button key={p.uid} type="button" onClick={() => onPerm(p.uid, i)} data-card={p.token ? undefined : p.name}
              className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${p.tapped ? 'border-white/5 text-stone-500' : 'border-white/15 text-stone-300'} ${sel === p.uid ? 'ring-1 ring-[#f2d28a]' : ''}`}>{pname(p)}</button>
          ))}
          {landGroups.map(([n, ps]) => {
            const c = card(n), untapped = ps.filter(p => !p.tapped)
            return (
              <button key={n} type="button" onClick={() => onPerm((untapped[0] || ps[0]).uid, i)} data-card={n}
                className={`flex items-center gap-1 rounded-sm border border-white/10 bg-[#0D0F12]/60 px-1.5 py-0.5 text-[11.5px] text-stone-300 hover:border-[#C89B3C]/40 ${ps.some(p => sel === p.uid) ? 'ring-1 ring-[#f2d28a]' : ''}`}>
                <span className="inline-flex gap-0.5">{(c?.produces || []).slice(0, 3).map(m => <Pip key={m} c={m} size={11} />)}</span>
                <span className="max-w-[110px] truncate">{n}</span>
                <span className="tabular-nums text-stone-500">{untapped.length}/{ps.length}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ---------------- reading a card, and the item being resolved ---------------- */
function BigCard({ name, images, w }: { name: string; images: boolean; w: number }) {
  const c = card(name), [ok, setOk] = useState(true)
  if (images && ok && c) return <img src={imgUrl(name)} alt={name} onError={e => retryImg(e, setOk)} className="rounded-[12px]" style={{ width: w }} />
  return (
    <div className="flex flex-col overflow-hidden rounded-[12px] border border-[#C89B3C]/60 bg-[#181B20] text-left" style={{ width: w, minHeight: w * 1.2 }}>
      <div className="h-2" style={{ background: c ? frameBg(c) : '#9aa0a8' }} />
      <div className="flex items-start justify-between gap-2 px-3 pt-2"><span className="font-card text-[16px] font-bold leading-tight text-stone-50">{name}</span>{c && c.type !== 'land' && <Cost c={c} size={14} />}</div>
      <div className="px-3 pt-1 text-[12px] text-stone-400">{c?.typeLine || 'Pedina'}</div>
      <div className="font-rules flex-1 whitespace-pre-line px-3 py-2 text-[13px] leading-snug text-stone-200">{c?.oracle}</div>
      {c?.type === 'creature' && <div className="self-end px-3 pb-2 text-[16px] font-bold text-stone-50">{c.power}/{c.toughness}</div>}
    </div>
  )
}
/** The table goes dark and only the card on top of the stack stays lit. */
function Spotlight({ t, images }: { t: Table; images: boolean }) {
  const top: Item | undefined = t.ask ? undefined : t.stack?.at(-1); if (!top) return null
  const rest = t.stack!.slice(0, -1).reverse(), tgt = targetName(t, top), answering = t.prio != null
  return (
    <div className={`pointer-events-none fixed inset-0 z-40 flex justify-center px-4 ${answering ? 'items-start pt-16' : 'wb-dim items-center bg-black/75'}`}>
      <div key={top.id} className="wb-spot flex max-w-[92vw] flex-col items-center gap-2">
        <div className="wb-glow rounded-[12px]"><BigCard name={top.name} images={images} w={answering ? 170 : 230} /></div>
        <div className="rounded-md bg-[#0D0F12]/95 px-3 py-2 text-center text-[13.5px] text-stone-200 ring-1 ring-white/10">
          <span className="font-semibold" style={{ color: SEATC[top.i] }}>{t.seats[top.i].name}</span> {top.kind === 'spell' ? 'lancia' : top.kind === 'trig' ? 'innesca' : 'attiva'} <b className="text-stone-50">{top.name}</b>{top.n > 1 ? ` ×${top.n}` : ''}{tgt && <> → <b className="text-stone-50">{tgt}</b></>}
          {top.kind !== 'spell' && <div className="text-stone-400">{describe(top)}</div>}
          {answering && <div className="mt-1 font-semibold text-stone-50">Vuoi rispondere? Gioca una carta o passa.</div>}
        </div>
        {rest.length > 0 && <div className="flex max-w-[420px] flex-wrap justify-center gap-1 text-[11.5px] text-stone-400">In attesa: {rest.slice(0, 5).map(x => <span key={x.id} className="rounded-sm bg-[#0D0F12]/95 px-1.5 ring-1 ring-white/10">{x.name}{x.n > 1 ? ` ×${x.n}` : ''}</span>)}{rest.length > 5 && `+${rest.length - 5}`}</div>}
      </div>
    </div>
  )
}
/** Rest the pointer on a card, or hold a finger on it, to read it large. */
function Reader({ images }: { images: boolean }) {
  const [at, setAt] = useState<{ name: string; left: boolean } | null>(null)
  useEffect(() => {
    let id = 0, cur: Element | null = null
    const arm = (e: PointerEvent, ms: number) => { const el = (e.target as Element).closest?.('[data-card]') || null; if (el === cur) return; clearTimeout(id); cur = el; setAt(null); if (el) id = window.setTimeout(() => setAt({ name: el.getAttribute('data-card')!, left: e.clientX > innerWidth / 2 }), ms) }
    const over = (e: PointerEvent) => { if (e.pointerType === 'mouse') arm(e, 350) }
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') off(); else { cur = null; arm(e, 350) } }
    const off = () => { clearTimeout(id); setAt(null) }
    const up = (e: PointerEvent) => { if (e.pointerType !== 'mouse') { off(); cur = null } }
    document.addEventListener('pointerover', over); document.addEventListener('pointerdown', down); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up); window.addEventListener('keydown', off)
    return () => { clearTimeout(id); document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', down); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); window.removeEventListener('keydown', off) }
  }, [])
  if (!at) return null
  return <div className={`wb-read pointer-events-none fixed top-1/2 z-[60] -translate-y-1/2 drop-shadow-2xl ${at.left ? 'left-4' : 'right-4'}`}><BigCard name={at.name} images={images} w={260} /></div>
}

/* ---------------- modals ---------------- */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" className={`relative w-full ${wide ? 'max-w-6xl' : 'max-w-2xl'} rounded-xl border border-[#C89B3C]/40 bg-[#14171b] shadow-2xl`}>
        <div className="flex items-center gap-3 border-b border-[#C89B3C]/20 px-5 py-3">
          <div className="flex-1">{title}</div>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid h-9 w-9 place-items-center rounded-md text-stone-400 hover:bg-white/5"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-col gap-4 p-5">{children}</div>
      </div>
    </div>
  )
}

function CardSearch({ onPick, commander, placeholder }: { onPick: (c: CardDef) => void; commander?: boolean | 'edh' | 'pdh'; placeholder: string }) {
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false)
  const res = useMemo(() => q.length >= 2 ? searchCards(q, { commander, limit: 25 }) : [], [q, commander])
  return (
    <div className="relative min-w-[200px] flex-1">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-stone-500" />
        <input value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} placeholder={placeholder}
          className="h-9 w-full rounded-md border border-white/10 bg-[#0D0F12] pl-8 pr-2 text-[15px] text-stone-100 outline-none focus:border-[#C89B3C]" />
      </div>
      {open && res.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-md border border-[#C89B3C]/30 bg-[#181B20] shadow-2xl">
          {res.map(c => (
            <button key={c.id} type="button" onClick={() => { onPick(c); setQ(''); setOpen(false) }} title={c.oracle}
              className="flex w-full items-center gap-2 border-b border-white/5 px-2.5 py-1.5 text-left text-[13px] hover:bg-white/5">
              <span className="min-w-0 flex-1"><span className="block truncate text-stone-100">{c.name}</span><span className="block truncate text-[11px] text-stone-500">{c.typeLine}</span></span>
              <Identity ci={c.ci} size={11} /><Cost c={c} size={12} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- setup ---------------- */
export function pdhDefaults(): string[] {
  const out: string[] = []
  for (const ci of [['B', 'G'], ['R'], ['W', 'U'], ['U', 'B']]) {
    const c = searchCards('a', { commander: 'pdh', limit: 400 }).concat(searchCards('e', { commander: 'pdh', limit: 400 }))
      .filter(x => x.type === 'creature' && x.ci.length === ci.length && ci.every(k => x.ci.includes(k as Color)) && x.sim < 2)
      .sort((a, b) => ((b.power ?? 0) + (b.toughness ?? 0) + (b.kw?.length ?? 0) * 2) - ((a.power ?? 0) + (a.toughness ?? 0) + (a.kw?.length ?? 0) * 2))[0]
    if (c && !out.includes(c.name)) out.push(c.name)
  }
  return out
}
/* ---------------- room (multiplayer) ---------------- */
type Room = { emit: (topic: string, data: unknown) => void; on: (topic: string, fn: (d: unknown, from?: unknown) => void) => void; presence: (p: unknown) => void; onPeers: (fn: (peers: { you?: boolean; state?: { id?: string; name?: string } }[]) => void) => void }
declare global { interface Window { claude?: { use: (n: string) => Promise<unknown> } } }
const ME = Math.random().toString(36).slice(2, 10)

/* ---------------- app ---------------- */
/* Fonts the viewer loads from their own device: kept only in this browser, never published with the page. */
const FONT_KEY = 'wb-fonts-v1'
async function applyFont(name: string, b64: string) {
  try {
    const bin = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
    const sc = /small\s*caps/i.test(name), italic = /italic/i.test(name)
    const face = new FontFace(sc ? 'Beleren SC' : 'Beleren', bin.buffer, { weight: '700', style: italic ? 'italic' : 'normal' })
    await face.load(); document.fonts.add(face)
  } catch { /* unreadable font */ }
}
export async function loadLocalFonts(files?: FileList | null) {
  let saved: Record<string, string> = {}
  try { saved = JSON.parse(localStorage.getItem(FONT_KEY) || '{}') } catch { saved = {} }
  if (files) for (const f of Array.from(files)) {
    const buf = new Uint8Array(await f.arrayBuffer()); let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    saved[f.name] = btoa(s)
  }
  try { localStorage.setItem(FONT_KEY, JSON.stringify(saved)) } catch { /* storage full or off */ }
  for (const [n, b] of Object.entries(saved)) await applyFont(n, b)
  return Object.keys(saved).length
}

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => { loadDB().then(() => setReady(true)); loadLocalFonts() }, [])
  if (!ready) return (
    <div className="grid min-h-screen place-items-center bg-[#0D0F12] text-center">
      <div><Crown className="mx-auto h-8 w-8" style={{ color: GOLD }} /><p className="font-display mt-3 text-[22px] font-bold text-stone-100">WizBattler</p><p className="mt-1 text-[14px] text-stone-400">Carico il database delle carte…</p></div>
    </div>
  )
  return <TableApp />
}

function TableApp() {
  const readRoute = () => { const h = location.hash.slice(1); return ['gioca', 'mazzi', 'builder', 'tavolo', 'deck'].includes(h) ? h : 'gioca' }
  const [route, setRoute] = useState(readRoute)
  useEffect(() => { const f = () => setRoute(readRoute()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  const nav = (r: string) => { if (location.hash.slice(1) !== r) location.hash = r; setRoute(r) }
  const [decks, setDecks] = useState<Deck[]>([])
  const [where, setWhere] = useState('browser')
  const starters = useMemo(() => buildStarters(pdhDefaults()), [])
  const [editing, setEditing] = useState<Deck | null>(null)
  const [viewing, setViewing] = useState<Deck | null>(null)
  const reload = () => listDecks().then(r => { for (const d of [...r.decks].reverse()) Object.assign(ART, d.art || {}); setDecks(r.decks); setWhere(r.where) })
  useEffect(() => { reload() }, [])
  const [t, setT] = useState<Table | null>(null)
  const tRef = useRef<Table | null>(null); tRef.current = t
  const hist = useRef<Table[]>([])
  const [view, setView] = useState(0)
  const [sel, setSel] = useState<{ kind: 'perm'; uid: number } | { kind: 'hand'; idx: number } | null>(null)
  const [expand, setExpand] = useState<number | null>(null)
  const [oppSel, setOppSel] = useState(1)
  const [menuOpen, setMenuOpen] = useState(false)
  const [deckMenu, setDeckMenu] = useState(false)
  const [endOpen, setEndOpen] = useState(true)
  const fontInput = useRef<HTMLInputElement>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [zone, setZone] = useState<{ seat: number; z: 'gy' | 'ex' | 'lib' | 'top'; n?: number } | null>(null)
  const [tokenOpen, setTokenOpen] = useState(false)
  const [images, setImages] = useState(false)
  const [bottomSel, setBottomSel] = useState<number[]>([])
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(900)
  const [toast, setToast] = useState('')
  const room = useRef<Room | null>(null)
  const [peers, setPeers] = useState<{ id: string; name: string }[]>([])
  const peersRef = useRef(peers); peersRef.current = peers
  const [myName, setMyName] = useState('Tu')

  /* detect whether Scryfall images can load here (they cannot inside the claude.ai viewer) */
  useEffect(() => { const im = new Image(); im.onload = () => setImages(true); let n = 0; im.onerror = () => { if (++n < 4) setTimeout(() => { im.src = imgUrl('Island', 'small') + '&r=' + n }, 1500 * n); else setImages(false) }; im.src = imgUrl('Island', 'small') }, [])

  /* multiplayer room */
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const r = (await window.claude?.use('room')) as Room | null
        if (!r || !alive) return
        room.current = r
        r.presence({ id: ME, name: myName })
        r.onPeers(ps => setPeers(ps.map(p => ({ id: p.state?.id || '', name: p.state?.name || '?' })).filter(p => p.id)))
        r.on('state', d => { const x = d as Table; if (!x || typeof x.v !== 'number') return; const cur = tRef.current; if (!cur || x.v > cur.v || (x.v === cur.v && x.by < cur.by)) { hist.current.push(x); hist.current = hist.current.slice(-250); if (!cur) setRoute('tavolo'); setT(x) } })
        r.on('hello', () => { const cur = tRef.current; if (cur && isHost()) r.emit('state', cur) })
        r.emit('hello', { id: ME })
      } catch { /* room unavailable: local table */ }
    })()
    return () => { alive = false }
  }, [])
  useEffect(() => { room.current?.presence({ id: ME, name: myName }) }, [myName])
  const isHost = () => { const ids = [ME, ...peersRef.current.map(p => p.id)].sort(); return ids[0] === ME }
  const online = peers.length > 1

  const publish = useCallback((x: Table) => { hist.current.push(x); hist.current = hist.current.slice(-250); setT(x); room.current?.emit('state', x) }, [])
  /** Every change goes through act: clone, mutate, bump version, broadcast. */
  const act = useCallback((label: string, hidden: boolean, fn: (x: Table) => void, record = true) => {
    const cur = tRef.current; if (!cur) return
    const x: Table = structuredClone(cur)
    fn(x)
    x.v = cur.v + 1; x.by = ME
    if (record) x.last = { by: ME, label, hidden, prevV: cur.v }
    publish(x)
  }, [publish])

  const ctl = (i: number) => !!t && t.seats[i].kind === 'human' && (!online || t.seats[i].owner === ME || !t.seats[i].owner)
  const otherHumans = (x: Table) => x.seats.some((s, i) => s.kind === 'human' && !s.lost && i !== view && (online ? s.owner && s.owner !== ME : true))

  /* start */
  const lastStart = useRef<{ seats: StartSeat[]; fmt: Fmt } | null>(null)
  /* win/loss record of the deck the player brought (own decks only) */
  const myDeck = useRef<{ id: string; seed: number; done: boolean }>({ id: '', seed: 0, done: true })
  useEffect(() => {
    const m = myDeck.current; if (!t || m.done || !m.id || !t.started) return
    const w = winner(t); if (w === null) return
    m.done = true
    const d = decks.find(x => x.id === m.id && !x.starter); if (!d) return
    saveDeck({ ...d, w: (d.w || 0) + (w === 0 ? 1 : 0), l: (d.l || 0) + (w === 0 ? 0 : 1) }).then(reload)
  }, [t, decks])
  const start = (seats?: StartSeat[], fmt?: Fmt) => {
    const cfg = seats && fmt ? { seats, fmt } : lastStart.current; if (!cfg) return
    lastStart.current = cfg
    const seed = Math.floor(Math.random() * 1e9)
    const x = newTable(cfg.seats.map(z => ({ name: z.name, kind: z.kind, profile: z.profile, cmds: z.deck.cmds, deck: z.deck.cards, deckName: z.deck.name })), cfg.fmt, seed, ME)
    x.seats.forEach((s, i) => { if (s.kind === 'human' && i === 0) s.owner = ME })
    hist.current = []
    myDeck.current = { id: cfg.seats[0]?.kind === 'human' ? cfg.seats[0].deck.id : '', seed, done: false }
    x.live = true
    publish(x); setView(0); setSel(null); setBottomSel([]); nav('tavolo')
  }
  /* The clock of the game (host only): resolves the stack, walks the automatic phases and plays the bots, one visible step at a time. */
  const chain = useRef(0)
  useEffect(() => {
    if (!t || !t.started || t.ask || t.prio != null || winner(t) !== null || !isHost()) return
    const A = t.seats[t.active], bot = A.kind === 'bot', top = t.stack?.at(-1)
    const later = (ms: number, fn: (x: Table) => void | boolean, own = false) => {
      const id = setTimeout(() => {
        const cur = tRef.current; if (!cur || cur.v !== t.v) return
        const x: Table = structuredClone(cur); if (fn(x) === false) return
        x.v = cur.v + 1; x.by = ME; if (!own) x.last = null
        publish(x)
      }, ms)
      return () => clearTimeout(id)
    }
    if (top) {
      if (paused && t.seats[top.i].kind === 'bot') return
      const k = chain.current++     // long chains of triggers speed up
      return later(Math.max(90, (top.kind === 'spell' ? (t.seats[top.i].kind === 'bot' ? 2 : 1.1) : 1.3) * speed / (1 + Math.max(0, k - 3) * 0.25)), x => tick(x), t.seats[top.i].kind === 'human')
    }
    chain.current = 0
    const atk = t.phase === 'combat' && t.declared ? A.bf.filter(p => p.atk !== undefined) : []
    if (t.phase === 'combat' && t.declared) {
      // defenders with nothing to block with and nothing to cast are not asked
      const idle = t.seats.findIndex((s, i) => s.kind === 'human' && !s.ready && atk.some(a => a.atk === i) && !s.bf.some(b => atk.some(a => a.atk === i && canBlock(b, a))) && !answers(t, i))
      if (idle >= 0) return later(speed, x => { x.seats[idle].ready = true })
      if (!bot && !t.seats.some((s, i) => !s.ready && atk.some(a => a.atk === i)) && !answers(t, t.active)) return later(speed, x => resolveCombat(x), true)
    }
    if (!bot) {
      if (t.phase === 'untap' || t.phase === 'upkeep' || t.phase === 'draw') return later(t.phase === 'draw' ? 500 : 280, x => nextPhase(x))
      if (t.fin === t.active && !(t.phase === 'combat' && t.declared)) return later(140, x => nextPhase(x))
    }
    if (paused) return
    const who = thinker(t)
    if (who >= 0) {   // master bot: search first, then play the chosen move
      let off = false
      const pace = new Promise(r => setTimeout(r, speed))
      ;(async () => {
        const a = await think(t, who, 900).catch(() => null)
        await pace
        const cur = tRef.current; if (off || !cur || cur.v !== t.v || cur.by !== t.by) return
        const x: Table = structuredClone(cur)
        if (!a || !applyAct(x, who, a)) { if (x.active === who) botStep(x); else { aiBlock(x, who); x.seats[who].ready = true } }
        x.v = cur.v + 1; x.by = ME; if (x.active === who) x.last = null
        publish(x)
      })()
      return () => { off = true }
    }
    if (!bot) return
    return later(atk.length ? speed * 1.7 : /main|combat/.test(t.phase) ? speed : speed * 0.45, x => botStep(x))
  }, [t, paused, speed])

  /* undo */
  const prevOf = (v: number) => [...hist.current].reverse().find(h => h.v === v)
  const doRevert = (x: Table, prevV: number, label: string) => {
    const prev = prevOf(prevV); if (!prev) return
    const y: Table = structuredClone(prev)
    y.v = x.v + 1; y.by = ME; y.last = null; y.undo = null
    log(y, null, 'undo', `Annullato: ${label}.`)
    publish(y)
  }
  const canUndo = !!t?.last && t.last.by === ME && !!prevOf(t.last.prevV) && !t.undo
  const undo = () => {
    if (!t?.last) return
    if (t.last.hidden && otherHumans(t)) act('richiesta annullamento', false, x => { x.undo = { by: ME, label: t.last!.label, prevV: t.last!.prevV, votes: [] } }, false)
    else doRevert(t, t.last.prevV, t.last.label)
  }
  useEffect(() => { if (t?.undo && t.undo.by === ME && t.undo.votes.length) doRevert(t, t.undo.prevV, t.undo.label) }, [t])

  /* keyboard */
  const primary = useRef<{ go: (() => void) | null; next: (() => void) | null }>({ go: null, next: null })
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return
      if ((e.key === ' ' || e.key === 'Enter') && tRef.current && !document.querySelector('[role=dialog]')) {
        const f = e.key === ' ' ? primary.current.go : primary.current.next
        if (e.key === ' ' || f) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.() }
        if (!e.repeat) f?.()
      }
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && canUndo) { e.preventDefault(); undo() }
      if (e.key === 'Escape') setSel(null)
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 3500); return () => clearTimeout(id) }, [toast])

  const header = (
    <header className="flex flex-wrap items-center gap-3 border-b border-[#C89B3C]/20 px-4 py-2.5">
      <Crown className="h-5 w-5" style={{ color: GOLD }} />
      <span className="font-display text-[19px] font-bold tracking-tight text-stone-50">WizBattler</span>
      <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" multiple className="hidden" onChange={async e => { const n = await loadLocalFonts(e.target.files); setToast(`${n} font caricati in questo browser`); e.target.value = '' }} />
      <button type="button" onClick={() => fontInput.current?.click()} className="order-last ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] text-stone-400 hover:bg-white/5" title="Usa un font installato da te (es. Beleren): resta solo in questo browser"><Upload className="h-3.5 w-3.5" />Font titoli</button>
      <nav className="ml-2 flex gap-1">
        {([['gioca', 'Gioca'], ['mazzi', 'Mazzi'], ...(t ? [['tavolo', 'Tavolo']] : [])] as [string, string][]).map(([r, l]) =>
          <button key={r} type="button" onClick={() => nav(r)} className={`h-8 rounded-md px-3 text-[13.5px] font-medium ${route === r || (r === 'mazzi' && (route === 'builder' || route === 'deck')) ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-300 hover:bg-white/5'}`}>{l}</button>)}
      </nav>
    </header>
  )
  const newDeck = (): Deck => ({ id: newId(), name: 'Nuovo mazzo', fmt: (sessionStorage.getItem('wb-fmt') as Fmt) || 'edh', cmds: [], cards: [], updated: 0 })
  if (route !== 'tavolo' || !t) return (
    <div className="min-h-screen bg-[#0D0F12] text-stone-200">
      {header}
      {route === 'deck' && !viewing && (setTimeout(() => nav('mazzi'), 0), null)}
      {route === 'deck' && viewing && (() => { const own = decks.some(x => x.id === viewing.id && !x.starter); return <DeckView key={viewing.id} deck={viewing} images={images} mine={own} backLabel="Torna ai mazzi" onBack={() => nav('mazzi')}
        onEdit={own ? () => { setEditing(viewing); nav('builder') } : undefined}
        onCopy={own ? undefined : async () => { const c = await saveDeck({ ...viewing, id: newId(), name: viewing.name + ' (mio)', starter: false }); await reload(); setEditing(c); nav('builder') }}
        onArt={own ? async (name, id) => { const art = { ...(viewing.art || {}) }; if (id) art[name] = id; else { delete art[name]; delete ART[name] } const s = await saveDeck({ ...viewing, art }); setViewing(s); await reload() } : undefined}
        onPlay={() => { try { sessionStorage.setItem('wb-fmt', viewing.fmt); sessionStorage.setItem('wb-pick', viewing.id) } catch { /* */ } nav('gioca') }} /> })()}
      {route === 'mazzi' && <DecksPage decks={decks} starters={starters} images={images} where={where} onView={d => { setViewing(d); window.scrollTo(0, 0); nav('deck') }}
        onEdit={d => { setEditing(d); nav('builder') }} onNew={() => { setEditing(newDeck()); nav('builder') }}
        onPlay={d => { try { sessionStorage.setItem('wb-fmt', d.fmt); sessionStorage.setItem('wb-pick', d.id) } catch { /* storage off */ } nav('gioca') }}
        onDelete={async d => { await deleteDeck(d.id); reload() }}
        onCopy={async d => { const c = await saveDeck({ ...d, id: newId(), name: d.name + ' (mio)', starter: false }); await reload(); setEditing(c); nav('builder') }} />}
      {route === 'builder' && <Builder key={editing?.id || 'new'} initial={editing || newDeck()} images={images}
        onSave={async d => { const s = await saveDeck({ ...d, v: (d.v || 0) + 1 }); setEditing(s); await reload() }} onBack={() => nav('mazzi')}
        onDelete={async d => { await deleteDeck(d.id); await reload(); nav('mazzi') }} />}
      {(route === 'gioca' || (route === 'tavolo' && !t)) && <PlayPage decks={decks} starters={starters} images={images} onNav={r => { if (r === 'builder') setEditing(newDeck()); nav(r) }} onStart={(s, f) => start(s, f)}
        roomInfo={online ? `Stanza attiva: ${peers.map(p => p.name).join(', ')}. Chi apre la pagina vede la partita e può sedersi a un posto libero.` : 'Per giocare in più persone aprite questa pagina da più dispositivi (condivisa come Contributor). Da soli, il tavolo resta su questo schermo.'} />}
    </div>
  )
  const OLD_SETUP = (
    null
  )
  void OLD_SETUP

  const mine = online ? t.seats.findIndex(s => s.owner === ME) : -1
  if (mine >= 0 && mine !== view) setTimeout(() => setView(mine), 0)
  const me = t.seats[view]
  const W = winner(t)
  const youCtl = ctl(view)
  const opps = t.seats.map((_, i) => i).filter(i => i !== view && t.seats[i].kind !== 'off')
  const selPerm = sel?.kind === 'perm' ? findPerm(t, sel.uid) : null
  const selHand = sel?.kind === 'hand' ? me.hand[sel.idx] : null

  /* ---- interactions ---- */
  const onPerm = (uid: number, i: number) => {
    const f = findPerm(t, uid); if (!f) return
    // blocking: select own creature, then click an attacker
    if (t.phase === 'combat' && t.declared && selPerm && selPerm.i === view && ctl(view) && f.p.atk === view && isCreature(selPerm.p)) {
      if (canBlock(selPerm.p, f.p)) { act(`Blocca ${pname(f.p)}`, false, x => { findPerm(x, selPerm.p.uid)!.p.blk = uid }); setSel(null) }
      else setToast(`${pname(selPerm.p)} non può bloccare ${pname(f.p)}`)
      return
    }
    if (i === view && ctl(view) && isLand(f.p) && !(sel?.kind === 'perm' && sel.uid === uid)) {
      act(`${f.p.tapped ? 'Stappa' : 'Tappa'} ${f.p.name}`, false, x => { const p = findPerm(x, uid)!.p; p.tapped = !p.tapped }); return
    }
    setSel(s => s?.kind === 'perm' && s.uid === uid ? null : { kind: 'perm', uid })
  }
  const onHand = (idx: number) => {
    if (!t.started && me.mull > 1) { setBottomSel(b => b.includes(idx) ? b.filter(x => x !== idx) : b.length < me.mull - 1 ? [...b, idx] : b); return }
    setSel(s => s?.kind === 'hand' && s.idx === idx ? null : { kind: 'hand', idx })
  }
  const cast = (free: boolean) => {
    if (sel?.kind !== 'hand') return
    const nm = me.hand[sel.idx], cd = card(nm)
    const main = t.active === view && !t.stack?.length && (t.phase === 'main1' || t.phase === 'main2')
    if (!free && cd && !main && cd.type !== 'instant' && !cd.kw?.includes('flash')) { setToast(`${nm} si gioca solo nella tua fase principale (non ha lampo)`); return }
    let res = { ok: false }
    act(free ? `Metti in campo ${nm}` : `Lancia ${nm}`, false, x => { res = castFromHand(x, view, sel.idx, free) })
    setTimeout(() => { if (!res.ok) setToast(`Non puoi lanciare ${nm}: mana insufficiente o nessun bersaglio`) }, 0)
    setSel(null)
  }
  const handTo = (to: 'gy' | 'ex' | 'bottom' | 'top') => {
    if (sel?.kind !== 'hand') return
    const nm = me.hand[sel.idx]
    act(`${nm}: ${to}`, to === 'bottom' || to === 'top', x => { const s = x.seats[view]; s.hand.splice(sel.idx, 1); if (to === 'gy') s.gy.push(nm); else if (to === 'ex') s.ex.push(nm); else if (to === 'top') s.lib.unshift(nm); else s.lib.push(nm); log(x, view, 'zone', `${s.name} ${{ gy: 'scarta', ex: 'esilia', top: 'mette in cima al grimorio', bottom: 'mette in fondo al grimorio' }[to]} ${to === 'gy' || to === 'ex' ? nm : 'una carta'}.`) })
    setSel(null)
  }
  const permDo = (label: string, fn: (p: Perm, x: Table) => void, hidden = false) => { if (!selPerm) return; const uid = selPerm.p.uid; act(label, hidden, x => { const f = findPerm(x, uid); if (f) fn(f.p, x) }) }

  /* ---- phase controls ---- */
  const humanTurn = t.seats[t.active].kind === 'human'
  const canAdvance = t.started && humanTurn && ctl(t.active) && W === null && !t.ask && !(t.phase === 'combat' && t.declared)
  const attackers = t.seats[t.active].bf.filter(p => p.atk !== undefined)
  const waitingBlock = t.phase === 'combat' && t.declared ? t.seats.map((s, i) => i).filter(i => !t.seats[i].ready && attackers.some(a => a.atk === i)) : []
  const advance = () => act(`Fase: ${PH_IT[t.phase]} → successiva`, PH[PH.indexOf(t.phase) + 1] === 'draw' || t.phase === 'end', x => nextPhase(x))

  const bottomCount = Math.max(0, me.mull - 1)
  const endTurn = () => act('Fine turno', true, x => { x.fin = x.active; if (x.phase === 'combat' && !x.declared) for (const p of x.seats[x.active].bf) delete p.atk; nextPhase(x) })
  /* one main button, also on the space bar */
  const busy = !!t.ask || !!t.stack?.length
  const blockSeat = waitingBlock.find(i => ctl(i))
  const mainAct: { l: string; go: () => void } | null = !t.started || W !== null || t.ask ? null
    : t.prio != null ? (ctl(t.prio) ? { l: 'Passa', go: () => act('Passa', true, x => pass(x, x.prio!)) } : null)
    : busy ? null
    : blockSeat !== undefined ? { l: t.seats[blockSeat].bf.some(p => p.blk !== undefined) ? 'Conferma blocchi' : 'Non bloccare', go: () => act('Blocchi pronti', false, x => { x.seats[blockSeat].ready = true }) }
    : !humanTurn || !ctl(t.active) || t.fin === t.active || !/main|combat|end/.test(t.phase) ? null
    : t.phase === 'combat' && t.declared ? (waitingBlock.length ? null : { l: 'Risolvi danni', go: () => act('Risolvi combattimento', false, x => resolveCombat(x)) })
    : t.phase === 'combat' && attackers.length ? { l: `Attacca (${attackers.length})`, go: () => act('Dichiara attacco', false, x => declareAttack(x)) }
    : { l: 'Fine turno', go: endTurn }
  primary.current = { go: mainAct?.go || null, next: canAdvance && !busy && t.phase !== 'end' ? () => advance() : null }
  const opp = opps.includes(oppSel) ? oppSel : opps[0]
  const lifeBars = t.seats.map((s, i) => ({ s, i })).filter(z => z.s.kind !== 'off')
  return (
    <div className="flex min-h-screen flex-col bg-[#0D0F12] text-stone-200">
      {/* top bar */}
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-[#C89B3C]/20 bg-[#0D0F12]/95 px-3 py-2 backdrop-blur">
        <Crown className="h-4 w-4" style={{ color: GOLD }} />
        <span className="font-display text-[16px] font-bold text-stone-50">WizBattler</span>
        <span className="rounded-sm border border-[#C89B3C]/40 px-1.5 text-[11px]" style={{ color: GOLD }}>{FMT[t.fmt].name}</span>
        <span className="hidden text-[12px] text-stone-500 sm:inline">Turno {t.turn} · {t.seats[t.active].name} · {PH_IT[t.phase]}</span>
        {online && <span className="hidden items-center gap-1 text-[12px] text-emerald-300 sm:inline-flex"><Users className="h-3.5 w-3.5" />{peers.length}</span>}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setLogOpen(v => !v)} className="grid h-9 w-9 place-items-center rounded-md border border-white/10 text-stone-300 hover:bg-white/5" aria-label="Cronaca"><ScrollText className="h-4 w-4" /></button>
          {W !== null && <button type="button" onClick={() => setEndOpen(true)} className="grid h-9 w-9 place-items-center rounded-md border border-[#C89B3C]/50 hover:bg-white/5" aria-label="Risultato"><Crown className="h-4 w-4" style={{ color: GOLD }} /></button>}
          <div className="relative">
            <button type="button" onClick={() => setMenuOpen(v => !v)} className="grid h-9 w-9 place-items-center rounded-md border border-white/10 text-stone-300 hover:bg-white/5" aria-label="Menu"><MoreVertical className="h-4 w-4" /></button>
            {menuOpen && <div className="absolute right-0 top-11 z-40 w-60 rounded-lg border border-[#C89B3C]/40 bg-[#181B20] p-1 shadow-2xl" onMouseLeave={() => setMenuOpen(false)}>
              <label className="flex items-center justify-between gap-2 px-2.5 py-2 text-[13px] text-stone-300">Vedi come
                <select value={view} onChange={e => { setView(+e.target.value); setSel(null); setMenuOpen(false) }} className="h-8 rounded-md border border-white/10 bg-[#0D0F12] px-2 text-[13px]">
                  {t.seats.map((s, i) => s.kind !== 'off' && <option key={i} value={i}>{s.name}</option>)}
                </select></label>
              {([
                [images ? 'Mostra solo testo' : 'Mostra immagini', () => setImages(v => !v), ImageIcon],
                ['Crea pedina', () => setTokenOpen(true), Sparkles],
                ['Stappa tutto', () => act('Stappa tutto', false, x => { for (const p of x.seats[view].bf) p.tapped = false }), RotateCcw],
                ['Esilio', () => setZone({ seat: view, z: 'ex' }), Layers],
                ['Cerca nel grimorio', () => setZone({ seat: view, z: 'lib' }), Search],
                ['Font dei titoli dal tuo dispositivo', () => fontInput.current?.click(), Upload],
                ['Nuovo incontro', () => nav('gioca'), Settings2],
              ] as [string, () => void, typeof Copy][]).map(([l, f, I]) => <button key={l} type="button" onClick={() => { f(); setMenuOpen(false) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13.5px] text-stone-200 hover:bg-white/5"><I className="h-4 w-4 text-stone-400" />{l}</button>)}
            </div>}
          </div>
        </div>
      </div>

      <div className={`grid flex-1 grid-cols-1 ${logOpen ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <main className="mx-auto flex w-full max-w-[1180px] min-w-0 flex-col gap-2 p-2 sm:p-3">
          {/* opponent switcher */}
          {opps.length > 1 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {opps.map(i => { const s = t.seats[i]; return (
                <button key={i} type="button" onClick={() => setOppSel(i)} className={`flex shrink-0 items-center gap-2 rounded-md border px-2.5 py-1.5 text-[13px] ${opp === i ? 'border-[#C89B3C] bg-[#C89B3C]/10' : 'border-white/10'} ${s.lost ? 'opacity-40' : ''}`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEATC[i] }} /><span className="max-w-[110px] truncate">{s.name}</span>
                  <span className="font-display font-bold tabular-nums">{s.life}</span>
                  {t.active === i && <span className="text-[10.5px]" style={{ color: GOLD }}>●</span>}
                </button>) })}
            </div>
          )}

          {/* opponent board */}
          {opp !== undefined && <OppBoard t={t} i={opp} images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} ctl={ctl(opp)} act={act} me={online ? ME : undefined} onZone={z => setZone({ seat: opp, z })} onExpand={() => setExpand(opp)} />}

          {/* center strip: lives, phase */}
          <div className={`${panel} flex flex-wrap items-center gap-2 px-3 py-2`}>
            <div className="flex items-center gap-3">
              {lifeBars.map(({ s, i }) => (
                <span key={i} className={`flex items-center gap-1 ${s.lost ? 'opacity-40' : ''}`} title={s.name}>
                  <span className="h-2 w-2 rounded-full" style={{ background: SEATC[i] }} />
                  <span className={`font-display text-[18px] font-bold tabular-nums ${i === view ? 'text-stone-50' : 'text-stone-400'}`}>{s.life}</span>
                </span>
              ))}
            </div>
            <ol className="no-scrollbar ml-auto flex gap-1 overflow-x-auto">
              {PH.map(ph => (
                <li key={ph} className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] ${t.phase === ph ? 'border-[#C89B3C] bg-[#C89B3C] font-semibold text-[#0D0F12]' : 'border-white/10 text-stone-500'}`}>
                  {ph === 'combat' && <Swords className="h-3 w-3" />}{PH_IT[ph]}
                </li>
              ))}
            </ol>
            {(waitingBlock.length > 0 || (t.phase === 'combat' && !t.declared && humanTurn && ctl(t.active)) || t.undo || (!humanTurn && t.started)) && (
              <div className="flex w-full flex-wrap items-center gap-2 border-t border-white/5 pt-2 text-[13px]">
                {t.phase === 'combat' && !t.declared && humanTurn && ctl(t.active) && <><span className="text-stone-400">Tocca una tua creatura e scegli chi attacca.</span></>}
                {waitingBlock.length > 0 && <span className="text-sky-200">Bloccanti: {waitingBlock.map(i => t.seats[i].name).join(', ')}. Tocca una tua creatura stappata, poi l'attaccante.</span>}
                {!humanTurn && t.started && W === null && <>
                  <span className="text-stone-400">{t.seats[t.active].name} sta giocando…</span>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setPaused(p => !p)}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? 'Riprendi' : 'Pausa'}</button>
                  <input type="range" min={150} max={1600} step={50} value={1750 - speed} onChange={e => setSpeed(1750 - +e.target.value)} className="w-20 accent-[#C89B3C]" aria-label="Velocità dei bot" /></>}
                {t.undo && <span className="flex flex-wrap items-center gap-2 text-amber-200"><Undo2 className="h-4 w-4" />{t.seats.find(s => s.owner === t.undo!.by)?.name ?? 'Un giocatore'} chiede di annullare «{t.undo.label}».
                  {(t.undo.by !== ME || !online) && <><button type="button" className={btnGold + ' h-7'} onClick={() => act('Approva annullamento', false, x => { x.undo!.votes.push(ME) }, false)}>Approva</button>
                    <button type="button" className={btnGhost + ' h-7'} onClick={() => act('Rifiuta annullamento', false, x => { x.undo = null; log(x, null, 'undo', 'Annullamento rifiutato.') }, false)}>Rifiuta</button></>}</span>}
              </div>
            )}
          </div>

          {/* my board */}
          <section className={`${panel} relative flex flex-col gap-2 p-2 sm:p-3`} style={{ boxShadow: `inset 0 2px 0 ${SEATC[view]}` }}>
            <div className="flex flex-wrap items-center gap-2">
              <SeatHeader t={t} i={view} ctl={youCtl} onAct={act} you />
            </div>
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
              {/* command zone */}
              <div className="flex w-[76px] flex-col items-center gap-2 sm:w-[92px]">
                {me.cmds.map((slot, k) => (
                  <button key={k} type="button" disabled={!youCtl || !slot.zone} onClick={() => act(`Lancia ${slot.name}`, false, x => { if (!castCommander(x, view, k).ok) castCommander(x, view, k, true) })}
                    title={`${slot.name}\n${slot.zone ? 'Zona di comando: tocca per lanciarlo' : 'In campo'}\nTassa +${slot.casts * 2}`}
                    className={`relative w-full overflow-hidden rounded-md border ${slot.zone ? 'border-[#C89B3C]' : 'border-white/10 opacity-50'}`}>
                    <CardTile name={slot.name} size="sm" images={images} />
                    <span className="absolute left-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#C89B3C] text-[#0D0F12]"><Crown className="h-3 w-3" /></span>
                    <span className="absolute inset-x-0 bottom-0 bg-[#0D0F12]/90 text-center text-[10.5px] tabular-nums" style={{ color: GOLD }}>tassa +{slot.casts * 2}</span>
                  </button>
                ))}
                <CommanderDamage t={t} i={view} ctl={youCtl} act={act} />
              </div>
              {/* battlefield */}
              <div className="min-w-0"><Board t={t} i={view} size="md" images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} /></div>
              {/* piles */}
              <div className="flex w-[64px] flex-col items-center gap-3 sm:w-[72px]">
                <Pile kind="lib" n={me.lib.length} onClick={youCtl && t.started ? () => setDeckMenu(v => !v) : undefined} />
                {deckMenu && youCtl && <div className="flex flex-col gap-1">
                  <button type="button" className={btnGhost + ' h-7 px-2 text-[12px]'} onClick={() => { act('Pesca', true, x => { draw(x, view); log(x, view, 'zone', `${x.seats[view].name} pesca una carta.`) }); setDeckMenu(false) }}>Pesca</button>
                  <button type="button" className={btnGhost + ' h-7 px-2 text-[12px]'} onClick={() => { setZone({ seat: view, z: 'top', n: 3 }); setDeckMenu(false) }}>Guarda</button>
                  <button type="button" className={btnGhost + ' h-7 px-2 text-[12px]'} onClick={() => { act('Mescola', true, x => { const s = x.seats[view]; for (let k = s.lib.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1));[s.lib[k], s.lib[j]] = [s.lib[j], s.lib[k]] } log(x, view, 'zone', `${s.name} mescola il grimorio.`) }); setDeckMenu(false) }}>Mescola</button>
                </div>}
                <Pile kind="gy" n={me.gy.length} top={me.gy[me.gy.length - 1]} images={images} onClick={() => setZone({ seat: view, z: 'gy' })} />
              </div>
            </div>

            {/* activated abilities available now */}
            {youCtl && t.started && W === null && (() => { const ab = abilities(t, view); return ab.length > 0 && <div className="flex flex-wrap gap-1.5 px-2 py-1">{ab.map(a => <button key={a.k} type="button" className={btnLine + ' h-auto min-h-8 py-1 text-left text-[12.5px]'} onClick={() => act(a.l, true, x => { activate(x, view, a.k) })}><Sparkles className="h-3.5 w-3.5 shrink-0" />{a.l}</button>)}</div> })()}

            {/* selection actions */}
            {youCtl && (selPerm || selHand) && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#C89B3C]/30 bg-[#0D0F12]/80 px-2 py-1.5">
                <span className="font-card mr-1 max-w-[180px] truncate text-[12.5px] font-bold text-stone-100">{selPerm ? pname(selPerm.p) : selHand}</span>
                {selHand && <>
                  <button type="button" className={btnGold + ' h-8'} onClick={() => cast(false)}>{card(selHand)?.type === 'land' ? 'Gioca terra' : 'Lancia'}</button>
                  {card(selHand)?.type !== 'land' && <button type="button" className={btnLine + ' h-8'} onClick={() => cast(true)}>Senza pagare</button>}
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('gy')}>Scarta</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('ex')}>Esilia</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('top')}>In cima</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('bottom')}>In fondo</button>
                </>}
                {selPerm && selPerm.i === view && <>
                  <button type="button" className={btnLine + ' h-8'} onClick={() => permDo(selPerm.p.tapped ? 'Stappa' : 'Tappa', p => { p.tapped = !p.tapped })}>{selPerm.p.tapped ? 'Stappa' : 'Tappa'}</button>
                  {isCreature(selPerm.p) && <>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('+1/+1', p => { p.p1++ })}>+1/+1</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('−1/−1', p => { p.p1-- })}>−1/−1</button>
                  </>}
                  {t.phase === 'combat' && !t.declared && t.active === view && isCreature(selPerm.p) && !selPerm.p.tapped && (!selPerm.p.sick || has(selPerm.p, 'haste')) && !has(selPerm.p, 'defender') && <>
                    <span className="ml-1 text-[12px] text-stone-500">Attacca</span>
                    {opps.filter(o => !t.seats[o].lost).map(o => <button key={o} type="button" className={`${btn} h-8 border text-[12.5px] ${selPerm.p.atk === o ? 'border-red-500 bg-red-600/20 text-red-100' : 'border-white/10 text-stone-300'}`} onClick={() => permDo(`Attacca ${t.seats[o].name}`, p => { p.atk = p.atk === o ? undefined : o })}>{t.seats[o].name}</button>)}
                  </>}
                  {selPerm.p.blk !== undefined && <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('Non blocca', p => { delete p.blk })}>Togli blocco</button>}
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('Al cimitero', false, x => leave(x, uid, 'gy')); setSel(null) }}>Cimitero</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('Esilia', false, x => leave(x, uid, 'ex')); setSel(null) }}>Esilia</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('In mano', false, x => leave(x, uid, 'hand')); setSel(null) }}>In mano</button>
                </>}
                {selPerm && selPerm.i !== view && <span className="text-[12.5px] text-stone-400">di {t.seats[selPerm.i].name}</span>}
                <button type="button" className="ml-auto grid h-8 w-8 place-items-center rounded text-stone-500 hover:text-stone-200" onClick={() => setSel(null)} aria-label="Deseleziona"><X className="h-4 w-4" /></button>
              </div>
            )}

            {/* hand */}
            <div className="no-scrollbar overflow-x-auto px-2 pb-1 pt-6"><div className="mx-auto flex w-max items-end">
              {(youCtl || !online) ? me.hand.map((n, k) => {
                const nth = me.hand.slice(0, k).filter(x => x === n).length
                const c = card(n), on = (sel?.kind === 'hand' && sel.idx === k)
                return (
                  <div key={n + '#' + nth} className={`wb-draw relative shrink-0 transition-transform duration-150 ${k ? '-ml-10 sm:-ml-4' : ''} ${on ? '-translate-y-4 z-10' : 'hover:-translate-y-2 hover:z-10'}`}>
                    {c && c.type !== 'land' && <span className="absolute -top-5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#0D0F12] px-1 py-0.5 ring-1 ring-[#C89B3C]/60"><Cost c={c} size={12} /></span>}
                    <CardTile name={n} size="lg" images={images} selected={on} onClick={youCtl ? () => onHand(k) : undefined} />
                  </div>
                )
              }) : me.hand.map((_, k) => <div key={k} className={k ? '-ml-8' : ''}><CardBack w={84} /></div>)}
              {!me.hand.length && <span className="text-[13px] italic text-stone-600">Mano vuota</span>}
            </div></div>
          </section>

          {/* bottom bar */}
          <div className={`${panel} sticky bottom-2 z-20 flex items-center gap-2 px-3 py-2`}>
            <span className="font-display text-[15px] font-bold text-stone-100">{me.name}</span>
            <span className="text-[12px] text-stone-500">{me.landPlayed ? 'terra giocata' : 'terra da giocare'}</span>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" className="grid h-10 w-10 place-items-center rounded-md border border-white/10 text-stone-300 hover:bg-white/5 disabled:opacity-30" disabled={!canUndo} onClick={undo} title="Annulla ultima azione (Ctrl+Z)" aria-label="Annulla ultima azione"><Undo2 className="h-4 w-4" /></button>
              {canAdvance && !busy && t.fin !== t.active && t.phase !== 'end' && <button type="button" className={btnLine + ' h-10'} onClick={advance}><SkipForward className="h-4 w-4" />{PH_IT[PH[PH.indexOf(t.phase) + 1]]}</button>}
{t.prio != null && ctl(t.prio) && <button type="button" className={btnLine + ' h-10'} onClick={() => act('Passa per tutto il turno', true, x => pass(x, x.prio!, true))}>Passa tutto il turno</button>}
              <button type="button" className={btnGold + ' h-10 whitespace-nowrap px-4 text-[15px]'} disabled={!mainAct} onClick={mainAct?.go}>{mainAct?.l || (humanTurn ? 'Attendi' : `Turno di ${t.seats[t.active].name}`)}<kbd className="hidden rounded border border-black/25 px-1 text-[10px] font-semibold sm:inline">spazio</kbd></button>
            </div>
          </div>
        </main>

        {logOpen && <LogPanel t={t} />}
      </div>

      <Spotlight t={t} images={images} />
      <Reader images={images} />
      <div key={`${t.turn}.${t.active}`} className="wb-turn pointer-events-none fixed inset-x-0 top-1/3 z-40 border-y border-[#C89B3C]/50 bg-[#0D0F12]/90 py-3 text-center font-display text-[24px] font-bold text-stone-50">{t.active === view ? 'Il tuo turno' : `Turno di ${t.seats[t.active].name}`}</div>

      {/* a choice owed to a card effect */}
      {t.ask && ctl(t.ask.i) && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"><div className={`${panel} flex max-h-[80vh] w-full max-w-md flex-col gap-2 !bg-[#181B20] p-4`}>
        <p className="font-display text-[17px] font-bold text-stone-50">{t.ask.text}</p>
        <p className="text-[12.5px] text-stone-400">{t.seats[t.ask.i].name}{(() => { const n = t.ask.fx.c && findCard(t.ask.fx.c) ? t.ask.fx.c : t.ask.fx.u !== undefined ? findPerm(t, t.ask.fx.u)?.p.name : ''; return n ? ` · ${n}` : '' })()}</p>
        <div className="flex flex-col gap-1.5 overflow-y-auto">{t.ask.opts.map(o => <button key={o.k} type="button" className={btnLine + ' h-auto min-h-10 justify-start py-2 text-left'} onClick={() => act(o.l, true, x => answer(x, o.k))}>{o.l}</button>)}</div>
        {t.ask.may && <button type="button" className={btnGhost + ' h-10 justify-center'} onClick={() => act('Nessuna scelta', true, x => answer(x, null))}>No, grazie</button>}
      </div></div>}
      {t.ask && !ctl(t.ask.i) && <div className="fixed inset-x-0 bottom-20 z-30 mx-auto w-fit rounded-md border border-[#C89B3C]/40 bg-[#181B20] px-4 py-2 text-[13px]">In attesa della scelta di {t.seats[t.ask.i].name}.</div>}

      {/* mulligan overlay */}
      {!t.started && youCtl && !me.ready && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[#0D0F12]/95 p-4 backdrop-blur">
          <h2 className="font-display text-[34px] font-bold" style={{ color: GOLD }}>Mulligan: {me.name}</h2>
          <span className="rounded-sm border border-[#C89B3C]/60 bg-[#C89B3C]/10 px-3 py-1 text-[14px] font-semibold tracking-wide text-stone-100">{t.first === view ? 'INIZI TU' : `INIZIA ${t.seats[t.first].name.toUpperCase()}`}</span>
          <p className="text-center text-[15px] text-stone-400">{me.mull === 0 ? 'Tieni questa mano o prendi mulligan: il primo è gratuito.' : bottomCount ? `Tocca ${bottomCount} cart${bottomCount > 1 ? 'e' : 'a'} da mettere in fondo al grimorio (${bottomSel.length}/${bottomCount}).` : 'Mulligan gratuito preso: tieni o prendine un altro.'}</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {me.hand.map((n, k) => <div key={k + n} className="relative">
              {card(n) && card(n)!.type !== 'land' && <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-sm bg-[#0D0F12] px-1 ring-1 ring-[#C89B3C]/60"><Cost c={card(n)!} size={12} /></span>}
              <CardTile name={n} size="lg" images={images} selected={bottomSel.includes(k)} onClick={bottomCount ? () => onHand(k) : undefined} />
            </div>)}
          </div>
          <div className="flex gap-3">
            <button type="button" className={btnGold + ' h-12 px-6 text-[16px]'} disabled={bottomSel.length !== bottomCount} onClick={() => { act('Tieni la mano', false, x => keepHand(x, view, bottomSel)); setBottomSel([]) }}>Tieni la mano</button>
            <button type="button" className={btnLine + ' h-12 px-6 text-[16px]'} onClick={() => { act('Mulligan', true, x => mulligan(x, view)); setBottomSel([]) }}>Mulligan</button>
          </div>
        </div>
      )}
      {!t.started && !(youCtl && !me.ready) && <div className="fixed inset-x-0 bottom-20 z-30 mx-auto w-fit rounded-md border border-[#C89B3C]/40 bg-[#181B20] px-4 py-2 text-[13px]">In attesa che tutti tengano la mano: {t.seats.filter(s => s.kind === 'human' && !s.ready).map(s => s.name).join(', ')}.</div>}

      {/* end of game */}
      {W !== null && endOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-[#C89B3C] bg-[#14171b] shadow-2xl">
            <div className="flex flex-col gap-3 p-5">
              <h2 className="font-display flex items-center gap-3 text-[34px] font-bold" style={{ color: GOLD }}><Crown className="h-8 w-8" />{W === view ? 'Hai vinto' : `Vince ${t.seats[W].name}`}</h2>
              <p className="text-[15px] text-stone-400">{t.log.findLast?.(l => / è fuori dalla partita/.test(l.m))?.m.replace(/\.$/, '') ?? 'Partita chiusa'} · turno {t.turn}.</p>
              <div className="rounded-md border border-white/10">
                {lifeBars.map(({ s, i }) => (
                  <div key={i} className="flex items-center gap-3 border-b border-white/5 px-3 py-2 last:border-0">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEATC[i] }} />
                    <span className={`min-w-0 flex-1 truncate text-[14px] ${i === W ? 'font-semibold' : 'text-stone-400'}`} style={i === W ? { color: GOLD } : undefined}>{s.name}</span>
                    <div className="hidden h-2 w-28 overflow-hidden rounded-sm bg-white/10 sm:block"><div className="h-2" style={{ width: Math.max(0, Math.min(100, s.life / FMT[t.fmt].life * 100)) + '%', background: i === W ? GOLD : '#9aa0a8' }} /></div>
                    <span className="font-display w-10 text-right text-[18px] font-bold tabular-nums">{Math.max(0, s.life)}</span>
                    <span className="w-16 text-right text-[12px] text-stone-500">{s.lost ? 'eliminato' : 'in gioco'}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 p-4">
              <button type="button" className={btnLine} onClick={() => setEndOpen(false)}><Eye className="h-4 w-4" />Vedi tavolo</button>
              <button type="button" className={btnLine} onClick={() => nav('gioca')}>Indietro</button>
              <button type="button" className={btnLine} onClick={() => { setEndOpen(false); setLogOpen(true) }}><ScrollText className="h-4 w-4" />Cronaca</button>
              <button type="button" className={btnGold + ' ml-auto h-10 px-5'} onClick={() => { setEndOpen(true); start() }}>Nuova partita</button>
            </div>
          </div>
        </div>
      )}

      <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" multiple className="hidden" onChange={async e => { const n = await loadLocalFonts(e.target.files); setToast(`${n} font caricati in questo browser`); e.target.value = '' }} />
      {toast && <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-md border border-[#C89B3C]/50 bg-[#181B20] px-4 py-2 text-[14px] shadow-xl">{toast}</div>}
      <Modal open={expand !== null} onClose={() => setExpand(null)} wide title={expand !== null && <span className="font-display text-[20px] font-bold">{t.seats[expand].name}</span>}>
        {expand !== null && <>
          <SeatHeader t={t} i={expand} ctl={ctl(expand)} onAct={act} you={false} />
          <CommanderPlate t={t} i={expand} ctl={ctl(expand)} onAct={act} />
          <Board t={t} i={expand} size="md" images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} />
        </>}
      </Modal>
      {zone && <ZoneModal t={t} z={zone} ctl={ctl(zone.seat)} images={images} onClose={() => setZone(null)} act={act} />}
      <TokenModal open={tokenOpen} onClose={() => setTokenOpen(false)} onCreate={(tok, n) => act(`Pedina ${tok.name}`, false, x => createToken(x, view, tok, n))} />
    </div>
  )
}

/* ---------------- card back (original WizBattler design) ---------------- */
export function CardBack({ w = 62 }: { w?: number }) {
  return (
    <div className="relative shrink-0 overflow-hidden rounded-[6px] border border-[#C89B3C]/70 shadow-md" style={{ width: w, height: w * 1.39, background: 'radial-gradient(circle at 50% 42%, #2b2416 0%, #14120d 55%, #0a0a0c 100%)' }}>
      <div className="absolute inset-[7%] rounded-[4px] border border-[#C89B3C]/45" />
      <div className="absolute inset-[14%] rounded-[3px]" style={{ background: 'repeating-linear-gradient(45deg, rgba(200,155,60,.07) 0 3px, transparent 3px 7px)' }} />
      <svg viewBox="0 0 40 40" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: w * 0.5 }} aria-hidden>
        <path d="M20 3 L35 20 L20 37 L5 20 Z" fill="none" stroke="#C89B3C" strokeWidth="1.6" />
        <path d="M11 15 L15 26 L20 17 L25 26 L29 15" fill="none" stroke="#E2BE6A" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="20" cy="31" r="1.6" fill="#C89B3C" />
      </svg>
    </div>
  )
}
function Pile({ kind, n, top, images, onClick }: { kind: 'lib' | 'gy'; n: number; top?: string; images?: boolean; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="relative" title={kind === 'lib' ? 'Grimorio' : 'Cimitero'} aria-label={kind === 'lib' ? `Grimorio, ${n} carte` : `Cimitero, ${n} carte`}>
      {kind === 'lib' ? (
        <div className="relative">{n > 2 && <div className="absolute left-1 top-1"><CardBack w={56} /></div>}{n > 1 && <div className="absolute left-0.5 top-0.5"><CardBack w={56} /></div>}{n > 0 ? <CardBack w={56} /> : <div className="h-[78px] w-[56px] rounded-[6px] border border-dashed border-white/15" />}</div>
      ) : top ? <div className="pointer-events-none opacity-90"><CardTile name={top} size="sm" images={!!images} /></div> : <div className="grid h-[86px] w-[62px] place-items-center rounded-[6px] border border-dashed border-white/15 text-[10px] text-stone-600">Cimitero</div>}
      <span className="absolute -bottom-2 -right-2 rounded-sm bg-[#0D0F12] px-1.5 text-[13px] font-bold tabular-nums text-stone-50 ring-1 ring-[#C89B3C]/60">{n}</span>
    </button>
  )
}
function CommanderDamage({ t, i, ctl, act }: { t: Table; i: number; ctl: boolean; act: (label: string, hidden: boolean, fn: (x: Table) => void) => void }) {
  const s = t.seats[i], thr = FMT[t.fmt].cmd
  const srcs = t.seats.flatMap((o, k) => k === i || o.kind === 'off' ? [] : o.cmds.map(c => ({ k, name: c.name })))
  if (!srcs.length) return null
  return (
    <div className="flex w-full flex-col gap-1" title={`Danni da comandante subiti (soglia ${thr})`}>
      {srcs.map(src => { const key = `${src.k}|${src.name}`, n = s.cmdDmg[key] || 0; return (
        <div key={key} className={`flex items-center gap-1 rounded border px-1 py-0.5 text-[11px] ${n >= thr - 5 ? 'border-red-500/60 bg-red-950/40' : 'border-white/10'}`}>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SEATC[src.k] }} />
          {ctl && <button type="button" onClick={() => act('Danno comandante −1', false, x => { x.seats[i].cmdDmg[key] = Math.max(0, n - 1) })} className="text-stone-500"><Minus className="h-3 w-3" /></button>}
          <span className="flex-1 text-center font-semibold tabular-nums">{n}</span>
          {ctl && <button type="button" onClick={() => act('Danno comandante +1', false, x => { x.seats[i].cmdDmg[key] = n + 1; x.seats[i].life--; checkLoss(x) })} className="text-stone-500"><Plus className="h-3 w-3" /></button>}
        </div>) })}
    </div>
  )
}

/* ---------------- opponent board ---------------- */
function OppBoard({ t, i, images, sel, onPerm, ctl, act, me, onZone, onExpand }: { t: Table; i: number; images: boolean; sel: number | null; onPerm: (uid: number, i: number) => void; ctl: boolean; act: (label: string, hidden: boolean, fn: (x: Table) => void) => void; me?: string; onZone: (z: 'gy' | 'ex') => void; onExpand: () => void }) {
  const s = t.seats[i]
  return (
    <section className={`${panel} flex flex-col gap-2 p-2 sm:p-3 ${s.lost ? 'opacity-50' : ''}`} style={{ boxShadow: `inset 0 2px 0 ${SEATC[i]}` }}>
      <SeatHeader t={t} i={i} ctl={ctl} onAct={act} onExpand={onExpand} you={false} me={me} />
      <div className="relative flex items-center justify-center">
        <div className="no-scrollbar flex overflow-x-auto">{s.hand.map((_, k) => <div key={k} className={`wb-draw ${k ? '-ml-7' : ''}`}><CardBack w={50} /></div>)}</div>
        <span className="ml-2 rounded-sm bg-[#0D0F12] px-1.5 text-[12.5px] font-semibold text-stone-200 ring-1 ring-white/10">{s.hand.length} carte</span>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
        <div className="flex w-[64px] flex-col items-center gap-3">
          <Pile kind="lib" n={s.lib.length} />
          <Pile kind="gy" n={s.gy.length} top={s.gy[s.gy.length - 1]} images={images} onClick={() => onZone('gy')} />
        </div>
        <div className="min-w-0"><Board t={t} i={i} size="sm" images={images} sel={sel} onPerm={onPerm} /></div>
        <div className="flex w-[68px] flex-col items-center gap-2">
          {s.cmds.map((slot, k) => (
            <div key={k} className={`relative overflow-hidden rounded-md border ${slot.zone ? 'border-[#C89B3C]' : 'border-white/10 opacity-50'}`} title={`${slot.name} · ${slot.zone ? 'zona di comando' : 'in campo'} · tassa +${slot.casts * 2}`}>
              <CardTile name={slot.name} size="sm" images={images} />
              <span className="absolute inset-x-0 bottom-0 bg-[#0D0F12]/90 text-center text-[10px] tabular-nums" style={{ color: GOLD }}>+{slot.casts * 2}</span>
            </div>
          ))}
          <CommanderDamage t={t} i={i} ctl={ctl} act={act} />
        </div>
      </div>
    </section>
  )
}


/* ---------------- opponent quadrant ---------------- */
function OppQuadrant({ t, i, images, sel, onPerm, onExpand, ctl, act, me }: { me?: string; t: Table; i: number; images: boolean; sel: number | null; onPerm: (uid: number, i: number) => void; onExpand: () => void; ctl: boolean; act: (label: string, hidden: boolean, fn: (x: Table) => void) => void }) {
  const s = t.seats[i]
  if (s.kind === 'off') return <div className={`${panel} grid min-h-[120px] place-items-center text-[13px] text-stone-600`}>Posto vuoto</div>
  return (
    <section className={`${panel} flex flex-col gap-2 p-3 ${s.lost ? 'opacity-50' : ''}`} style={{ boxShadow: `inset 0 2px 0 ${SEATC[i]}` }}>
      <SeatHeader t={t} i={i} ctl={ctl} onAct={act} onExpand={onExpand} you={false} me={me} />
      <CommanderPlate t={t} i={i} ctl={ctl} onAct={act} compact />
      <Board t={t} i={i} size="sm" images={images} sel={sel} onPerm={onPerm} />
    </section>
  )
}

/* ---------------- log ---------------- */
function LogPanel({ t }: { t: Table }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }) }, [t.log.length])
  const [copied, setCopied] = useState(false)
  return (
    <aside className="flex min-h-[320px] flex-col border-l border-[#C89B3C]/15 bg-[#111317] xl:h-[calc(100vh-57px)] xl:sticky xl:top-0">
      <div className="flex items-center border-b border-[#C89B3C]/15 px-4 py-2.5">
        <h2 className="font-display text-[16px] font-bold text-stone-100">Cronaca</h2>
        <button type="button" className="ml-auto grid h-8 w-8 place-items-center rounded text-stone-400 hover:bg-white/5" title="Copia" onClick={async () => { try { await navigator.clipboard.writeText(t.log.map(l => `[T${l.t}] ${l.m}`).join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1200) } catch { /* refused */ } }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</button>
      </div>
      <div ref={ref} className="flex-1 overflow-y-auto px-3 py-2 text-[13px] leading-snug">
        {t.log.map((l, k) => l.k === 'phase'
          ? <div key={k} className="mt-2 flex items-center gap-2 py-1"><span className="h-px flex-1 bg-white/10" /><span className="font-display text-[12px] font-bold" style={{ color: l.s !== null ? SEATC[l.s] : GOLD }}>{l.m}</span><span className="h-px flex-1 bg-white/10" /></div>
          : <div key={k} className="flex gap-2 py-0.5"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: l.s !== null ? SEATC[l.s] : '#666' }} />
            <span className={l.k === 'combat' ? 'text-stone-100' : l.k === 'life' ? 'font-semibold tabular-nums text-stone-100' : l.k === 'bot' ? 'text-amber-100' : l.k === 'undo' ? 'text-amber-300' : 'text-stone-400'}>{l.m}</span></div>)}
      </div>
    </aside>
  )
}

/* ---------------- zone viewer (graveyard, exile, library) ---------------- */
function ZoneModal({ t, z, ctl, images, onClose, act }: { t: Table; z: { seat: number; z: 'gy' | 'ex' | 'lib' | 'top'; n?: number }; ctl: boolean; images: boolean; onClose: () => void; act: (label: string, hidden: boolean, fn: (x: Table) => void) => void }) {
  const s = t.seats[z.seat]
  const [n, setN] = useState(z.n || 3)
  const [opened, setOpened] = useState(false)
  const list = z.z === 'gy' ? s.gy : z.z === 'ex' ? s.ex : z.z === 'top' ? s.lib.slice(0, n) : s.lib
  const hidden = z.z === 'lib' || z.z === 'top'
  const key = z.z === 'gy' ? 'gy' : z.z === 'ex' ? 'ex' : 'lib'
  useEffect(() => { if (hidden && ctl && !opened) { setOpened(true); act(z.z === 'top' ? `Guarda le prime ${n} carte` : 'Cerca nel grimorio', true, x => log(x, z.seat, 'zone', `${x.seats[z.seat].name} ${z.z === 'top' ? `guarda le prime ${n} carte del grimorio` : 'cerca nel grimorio'}.`)) } }, [])
  const move = (k: number, to: 'hand' | 'bf' | 'gy' | 'ex' | 'top' | 'bottom') => act(`${list[k]} → ${to}`, hidden, x => {
    const ss = x.seats[z.seat], src = ss[key], nm = src.splice(k, 1)[0]
    if (to === 'hand') ss.hand.push(nm); else if (to === 'bf') ss.bf.push({ uid: x.uid++, name: nm, tapped: false, sick: true, p1: 0, dmg: 0 })
    else if (to === 'gy') ss.gy.push(nm); else if (to === 'ex') ss.ex.push(nm); else if (to === 'top') ss.lib.unshift(nm); else ss.lib.push(nm)
    if (z.z === 'lib' && to !== 'top' && to !== 'bottom') for (let i = ss.lib.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[ss.lib[i], ss.lib[j]] = [ss.lib[j], ss.lib[i]] }
    log(x, z.seat, 'zone', `${ss.name} sposta ${hidden && to !== 'bf' && to !== 'gy' && to !== 'ex' ? 'una carta' : nm} ${{ hand: 'in mano', bf: 'sul campo', gy: 'nel cimitero', ex: 'in esilio', top: 'in cima al grimorio', bottom: 'in fondo al grimorio' }[to]}${z.z === 'lib' ? ' e mescola' : ''}.`)
  })
  const title = { gy: 'Cimitero', ex: 'Esilio', lib: 'Grimorio', top: 'Prime carte del grimorio' }[z.z]
  return (
    <Modal open onClose={onClose} wide title={<span className="font-display text-[19px] font-bold">{title} · {s.name}</span>}>
      {z.z === 'top' && <div className="flex items-center gap-2 text-[13px]">Quante carte <input type="number" min={1} max={20} value={n} onChange={e => setN(Math.max(1, Math.min(20, +e.target.value)))} className="h-8 w-16 rounded-md border border-white/10 bg-[#0D0F12] px-2 text-[15px]" /></div>}
      {(hidden && !ctl) ? <p className="text-stone-400">Il grimorio è nascosto.</p> : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-3">
          {list.map((nm, k) => (
            <div key={k + nm} className="flex flex-col items-center gap-1">
              <CardTile name={nm} size="lg" images={images} />
              {ctl && <div className="flex flex-wrap justify-center gap-1 text-[11.5px]">
                {(['hand', 'bf', 'gy', 'ex', 'top', 'bottom'] as const).filter(to => to !== key && !(key === 'lib' && (to === 'top' || to === 'bottom') && z.z === 'lib')).map(to =>
                  <button key={to} type="button" onClick={() => move(k, to)} className="rounded border border-white/10 px-1.5 py-0.5 text-stone-300 hover:border-[#C89B3C]/60">{{ hand: 'Mano', bf: 'Campo', gy: 'Cimit.', ex: 'Esilio', top: 'Cima', bottom: 'Fondo' }[to]}</button>)}
              </div>}
            </div>
          ))}
          {!list.length && <p className="text-stone-500">Vuoto.</p>}
        </div>
      )}
    </Modal>
  )
}

/* ---------------- token dialog ---------------- */
function TokenModal({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (tok: { name: string; p: number; t: number; kw: KW[] }, n: number) => void }) {
  const [tok, setTok] = useState({ name: 'Soldato', p: 1, t: 1, kw: [] as KW[] }); const [n, setN] = useState(1)
  const presets: [string, number, number, KW[]][] = [['Soldato', 1, 1, []], ['Zombie', 2, 2, []], ['Goblin', 1, 1, []], ['Spirito', 1, 1, ['flying']], ['Saproling', 1, 1, []], ['Angelo', 4, 4, ['flying']], ['Drago', 5, 5, ['flying']], ['Bestia', 3, 3, []]]
  const inp = 'h-9 rounded-md border border-white/10 bg-[#0D0F12] px-2 text-[15px] text-stone-100 outline-none focus:border-[#C89B3C]'
  return (
    <Modal open={open} onClose={onClose} title={<span className="font-display text-[19px] font-bold">Crea pedina</span>}>
      <div className="flex flex-wrap gap-1.5">{presets.map(([nm, p, tt, kw]) => <button key={nm} type="button" className={btnGhost + ' h-8 border border-white/10'} onClick={() => setTok({ name: nm, p, t: tt, kw })}>{nm} {p}/{tt}</button>)}</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Nome<input className={inp} value={tok.name} onChange={e => setTok({ ...tok, name: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Forza<input type="number" className={inp + ' w-20'} value={tok.p} onChange={e => setTok({ ...tok, p: +e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Costituzione<input type="number" className={inp + ' w-20'} value={tok.t} onChange={e => setTok({ ...tok, t: +e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-[12px] text-stone-400">Quante<input type="number" min={1} max={30} className={inp + ' w-20'} value={n} onChange={e => setN(Math.max(1, +e.target.value))} /></label>
      </div>
      <div className="flex flex-wrap gap-1.5">{KWS.map(k => { const on = tok.kw.includes(k), I = KW_ICON[k]; return <button key={k} type="button" onClick={() => setTok({ ...tok, kw: on ? tok.kw.filter(x => x !== k) : [...tok.kw, k] })} className={`${btn} h-8 border text-[12.5px] ${on ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-stone-100' : 'border-white/10 text-stone-400'}`}><I className="h-3.5 w-3.5" />{KW_IT[k]}</button> })}</div>
      <div className="flex justify-end"><button type="button" className={btnGold} onClick={() => { onCreate(tok, n); onClose() }}>Crea {n} {tok.name} {tok.p}/{tok.t}</button></div>
    </Modal>
  )
}

