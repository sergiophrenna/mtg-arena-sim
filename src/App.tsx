import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Swords, Shield, Moon, Feather, Zap, Skull, ChevronsRight, HeartPulse, Rabbit, Eye, ArrowUpToLine, Heart, Crown, Bot, User,
  Undo2, Settings2, X, Plus, Minus, Shuffle, Layers, Hand, Maximize2, Copy, ScrollText, Sparkles, Droplet, Users, Wand2,
  SkipForward, BookOpen, Archive, Check, Ban, Play, Pause, RotateCcw, Search, ImageIcon,
} from 'lucide-react'
import {
  type CardDef, type Color, COLORS, type KW, KWS, KW_IT, SIM_IT, cmc, findCard, searchCards, loadDB, DB_META, fetchCardOnline, ARCHETYPES,
} from './cards'
import {
  type Table, type Seat, type Perm, type SeatCfg, type Fmt, type BotProfile, FMT, PH, PH_IT, BOT_IT, newTable, keepHand, mulligan, draw,
  castFromHand, castCommander, createToken, nextPhase, declareAttack, resolveCombat, leave, findPerm, checkLoss, botStep, canBlock,
  avail, cmdCost, def, isCreature, isLand, pw, tg, kws, has, pname, card, log, winner, cmdLegalIssues, genDeck,
} from './table'

/* Visual system: slate black ground, translucent anthracite panels, hairline gold frames, WUBRG badges. */
const GOLD = '#C89B3C'
const SEATC = ['#C89B3C', '#6E9BE8', '#D0675F', '#5DB384']
const KW_ICON: Record<KW, typeof Feather> = { flying: Feather, reach: ArrowUpToLine, first: Zap, double: Zap, deathtouch: Skull, trample: ChevronsRight, lifelink: HeartPulse, haste: Rabbit, vigilance: Eye }
const panel = 'rounded-lg border border-[#C89B3C]/25 bg-[#181B20]/80 backdrop-blur'
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13.5px] font-medium transition-colors disabled:opacity-35 disabled:pointer-events-none'
const btnGold = btn + ' bg-[#C89B3C] text-[#0D0F12] hover:bg-[#d8ac4d]'
const btnLine = btn + ' border border-[#C89B3C]/35 text-stone-200 hover:bg-[#C89B3C]/10'
const btnGhost = btn + ' text-stone-300 hover:bg-white/5'

function Pip({ c, n, size = 14 }: { c: Color | 'C'; n?: number; size?: number }) {
  const cls = n !== undefined ? `ms-${Math.min(n, 20)}` : c === 'C' ? 'ms-c' : `ms-${c.toLowerCase()}`
  return <i className={`ms ms-cost ms-shadow ${cls}`} style={{ fontSize: size }} aria-label={n !== undefined ? String(n) : c} />
}
function Cost({ c, size = 14, tax = 0 }: { c: CardDef; size?: number; tax?: number }) {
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
const Identity = ({ ci, size = 13 }: { ci: Color[]; size?: number }) => <span className="inline-flex gap-0.5">{ci.length ? ci.map(k => <Pip key={k} c={k} size={size} />) : <Pip c="C" size={size} />}</span>
const frameBg = (c?: CardDef) => {
  const M: Record<string, string> = { W: '#efe6cc', U: '#3a7fd0', B: '#3b3242', R: '#cf4a34', G: '#2f8a52' }
  const cs = c ? (c.type === 'land' ? (c.produces || []).filter(x => x !== 'C') : c.ci) : []
  if (!cs.length) return '#8a8178'
  if (cs.length > 2) return GOLD
  return cs.length === 1 ? M[cs[0]] : `linear-gradient(90deg, ${M[cs[0]]}, ${M[cs[1]]})`
}
const imgUrl = (name: string, v: 'small' | 'normal' = 'normal') => `https://api.scryfall.com/cards/named?format=image&version=${v}&exact=${encodeURIComponent(name)}`

/* ---------------- card tile ---------------- */
function CardTile({ p, name, size, onClick, selected, images, badge, dim }: {
  p?: Perm; name: string; size: 'sm' | 'md' | 'lg'; onClick?: () => void; selected?: boolean; images: boolean; badge?: React.ReactNode; dim?: boolean
}) {
  const c = p ? def(p) : card(name)
  const [imgOk, setImgOk] = useState(true)
  const W = { sm: 'w-[62px] h-[86px]', md: 'w-[92px] h-[128px]', lg: 'w-[108px] h-[150px]' }[size]
  const sick = p && p.sick && isCreature(p) && !has(p, 'haste')
  const showImg = images && imgOk && !p?.token && !!c
  const P = p ? pw(p) : c?.power, T = p ? tg(p) - p.dmg : c?.toughness
  const isC = p ? isCreature(p) : c?.type === 'creature'
  const title = p?.token ? `Pedina ${p.token.name} ${p.token.p}/${p.token.t}` : c ? `${c.name}\n${c.typeLine}\n\n${c.oracle}\n\n${SIM_IT[c.sim]}` : name
  return (
    <button type="button" onClick={onClick} title={title}
      className={`group relative shrink-0 ${W} overflow-hidden rounded-[7px] text-left transition-all duration-200 ease-out
        ${p?.tapped ? 'rotate-[9deg] opacity-60' : ''} ${dim ? 'opacity-40' : ''}
        ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}
        ${selected ? 'ring-2 ring-[#f2d28a] ring-offset-2 ring-offset-[#0D0F12]' : ''}
        ${p?.atk !== undefined ? 'shadow-[0_0_0_2px_#e5484d,0_0_18px_-4px_#e5484d]' : p?.blk !== undefined ? 'shadow-[0_0_0_2px_#6E9BE8]' : ''}`}>
      {showImg ? (
        <img src={imgUrl(name, size === 'sm' ? 'small' : 'normal')} alt={name} loading="lazy" onError={() => setImgOk(false)} className="h-full w-full object-cover" />
      ) : (
        <div className={`flex h-full flex-col border bg-[#1d1f24] ${sick ? 'border-dashed border-violet-300/60' : 'border-[#C89B3C]/40'} rounded-[7px]`}>
          <div className="h-1 w-full" style={{ background: p?.token ? '#9aa0a8' : frameBg(c) }} />
          <div className={`font-card px-1 pt-0.5 font-bold leading-tight text-stone-100 ${size === 'sm' ? 'text-[9.5px] line-clamp-2' : 'text-[11px] line-clamp-2'}`}>{p?.token ? p.token.name : name}</div>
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
      {c && c.sim > 0 && !p?.token && <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${c.sim === 1 ? 'bg-amber-300' : 'bg-stone-500'}`} />}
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
                <span className="max-w-[64px] truncate text-stone-400">{src.name.split(/[ ,]/)[0]}</span>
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
        <span className={`font-display min-w-[2.2ch] text-center text-[28px] font-bold tabular-nums leading-none ${s.life <= 10 ? 'text-red-400' : 'text-stone-50'}`}>{s.life}</span>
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
            <button key={p.uid} type="button" onClick={() => onPerm(p.uid, i)} title={def(p)?.oracle}
              className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${p.tapped ? 'border-white/5 text-stone-500' : 'border-white/15 text-stone-300'} ${sel === p.uid ? 'ring-1 ring-[#f2d28a]' : ''}`}>{pname(p)}</button>
          ))}
          {landGroups.map(([n, ps]) => {
            const c = card(n), untapped = ps.filter(p => !p.tapped)
            return (
              <button key={n} type="button" onClick={() => onPerm((untapped[0] || ps[0]).uid, i)} title="Clic: tappa/stappa una terra"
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

/* ---------------- modals ---------------- */
function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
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
type Draft = SeatCfg & { list: string; issues: string[]; missing: string[] }
const DEFAULT_CMDS: Record<Fmt, string[]> = { edh: ['Glissa, the Traitor', 'Rorix Bladewing', 'Brago, King Eternal', 'Zurgo Helmsmasher'], pdh: [] }
function pdhDefaults(): string[] {
  const out: string[] = []
  for (const ci of [['B', 'G'], ['R'], ['W', 'U'], ['U', 'B']]) {
    const c = searchCards('a', { commander: 'pdh', limit: 400 }).concat(searchCards('e', { commander: 'pdh', limit: 400 }))
      .filter(x => x.type === 'creature' && x.ci.length === ci.length && ci.every(k => x.ci.includes(k as Color)) && x.sim < 2)
      .sort((a, b) => ((b.power ?? 0) + (b.toughness ?? 0) + (b.kw?.length ?? 0) * 2) - ((a.power ?? 0) + (a.toughness ?? 0) + (a.kw?.length ?? 0) * 2))[0]
    if (c && !out.includes(c.name)) out.push(c.name)
  }
  return out
}
function parseList(text: string) {
  const deck: { name: string; n: number }[] = [], cmds: string[] = [], missing: string[] = []; let section = ''
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue
    const head = line.replace(/[:\s]+$/, '').toLowerCase()
    if (['commander', 'commanders', 'comandante', 'deck', 'mainboard', 'main', 'sideboard', 'maybeboard', 'companion', 'considering', 'tokens'].includes(head)) { section = head; continue }
    if (['sideboard', 'maybeboard', 'considering', 'tokens'].includes(section)) continue
    const m = line.match(/^(\d+)\s*x?\s+(.+)$/i); if (!m) continue
    const nm = m[2].replace(/\s+\([A-Z0-9]{2,6}\)\s*[\w-]*\s*(\*[A-Z]+\*)?\s*$/i, '').replace(/\s+\*[A-Z]+\*$/, '').replace(/\s+#.*$/, '').replace(/\s+\[.*\]$/, '').trim()
    const c = findCard(nm)
    if (!c) { missing.push(nm); continue }
    if (section.startsWith('command') || section === 'comandante') { cmds.push(c.name); continue }
    const e = deck.find(x => x.name === c.name); if (e) e.n += +m[1]; else deck.push({ name: c.name, n: +m[1] })
  }
  return { deck, cmds, missing }
}
function mkDraft(i: number, fmt: Fmt, cmdName?: string): Draft {
  const names = fmt === 'pdh' ? pdhDefaults() : DEFAULT_CMDS.edh
  const cmd = findCard(cmdName || names[i % Math.max(1, names.length)] || 'Glissa, the Traitor')
  const deck = cmd ? genDeck(cmd, fmt).map(e => ({ name: e.card.name, n: e.n })) : []
  return { name: i === 0 ? 'Tu' : `Bot ${i}`, kind: i === 0 ? 'human' : 'bot', profile: 'interactive', cmds: cmd ? [cmd.name] : [], deck, deckName: cmd ? `${cmd.name} (automatico)` : '', list: '', issues: [], missing: [] }
}
const validate = (d: Draft, fmt: Fmt) => cmdLegalIssues({ fmt }, d.cmds.map(n => findCard(n)!).filter(Boolean), d.deck.map(e => ({ card: findCard(e.name)!, n: e.n })).filter(e => e.card))

function SeatSetup({ d, i, fmt, onChange }: { d: Draft; i: number; fmt: Fmt; onChange: (d: Draft) => void }) {
  const [busy, setBusy] = useState(false)
  const issues = d.kind === 'off' ? [] : validate(d, fmt)
  const cmdCards = d.cmds.map(n => findCard(n)).filter(Boolean) as CardDef[]
  const canSecond = cmdCards.length === 1 && (/^(Partner|Friends forever)/m.test(cmdCards[0].oracle) || /Choose a Background/.test(cmdCards[0].oracle))
  const importList = async () => {
    setBusy(true)
    const r = parseList(d.list)
    const still: string[] = []
    for (const nm of r.missing) { const c = await fetchCardOnline(nm); if (c) r.deck.push({ name: c.name, n: 1 }); else still.push(nm) }
    onChange({ ...d, deck: r.deck.length ? r.deck : d.deck, cmds: r.cmds.length ? r.cmds : d.cmds, deckName: r.cmds[0] ? `${r.cmds[0]} (lista)` : d.deckName, missing: still })
    setBusy(false)
  }
  return (
    <div className={`${panel} flex flex-col gap-3 p-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-6 w-1 rounded-full" style={{ background: SEATC[i] }} />
        <input value={d.name} onChange={e => onChange({ ...d, name: e.target.value })} className="h-9 w-32 rounded-md border border-white/10 bg-[#0D0F12] px-2 text-[15px] text-stone-100 outline-none focus:border-[#C89B3C]" aria-label="Nome" />
        <div className="flex rounded-md border border-white/10 p-0.5">
          {(['human', 'bot', 'off'] as const).map(k => <button key={k} type="button" onClick={() => onChange({ ...d, kind: k })}
            className={`h-8 rounded px-2.5 text-[13px] ${d.kind === k ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-400'}`}>{{ human: 'Umano', bot: 'Bot', off: 'Vuoto' }[k]}</button>)}
        </div>
        {d.kind === 'bot' && <div className="flex rounded-md border border-white/10 p-0.5">
          {(['goldfish', 'active', 'interactive'] as BotProfile[]).map(k => <button key={k} type="button" onClick={() => onChange({ ...d, profile: k })} title={{ goldfish: 'Non fa niente: utile per misurare la velocità del tuo mazzo', active: 'Gioca terre e creature e attacca', interactive: 'Come Attivo, più rimozioni e contromagie dalla sua mano' }[k]}
            className={`h-8 rounded px-2.5 text-[13px] ${d.profile === k ? 'bg-white/10 text-stone-100' : 'text-stone-500'}`}>{BOT_IT[k]}</button>)}
        </div>}
      </div>
      {d.kind !== 'off' && <>
        <div className="flex flex-wrap items-center gap-2">
          {cmdCards.map((c, k) => (
            <span key={k} className="flex items-center gap-1.5 rounded-md border border-[#C89B3C]/40 px-2 py-1 text-[13px] text-stone-100" title={c.oracle}>
              <Crown className="h-3.5 w-3.5" style={{ color: GOLD }} />{c.name}<Identity ci={c.ci} size={11} />
              <button type="button" onClick={() => onChange({ ...d, cmds: d.cmds.filter((_, j) => j !== k) })} className="text-stone-500 hover:text-stone-200" aria-label="Rimuovi"><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
          {(cmdCards.length === 0 || canSecond) && <CardSearch commander={fmt === 'pdh' ? 'pdh' : 'edh'} placeholder={cmdCards.length ? 'Partner o Background' : fmt === 'pdh' ? 'Comandante non comune' : 'Cerca il comandante'} onPick={c => onChange({ ...d, cmds: [...d.cmds, c.name] })} />}
          {cmdCards[0] && <button type="button" className={btnLine} onClick={() => onChange({ ...d, deck: genDeck(cmdCards[0], fmt).filter(e => !d.cmds.includes(e.card.name)).map(e => ({ name: e.card.name, n: e.n })).slice(0, 100 - d.cmds.length), deckName: `${cmdCards[0].name} (automatico)` })}><Wand2 className="h-4 w-4" />Mazzo automatico</button>}
        </div>
        <details className="rounded-md border border-white/10">
          <summary className="cursor-pointer px-2.5 py-2 text-[13px] text-stone-300">Incolla lista (Moxfield / Archidekt) · {d.deck.reduce((a, e) => a + e.n, 0) + d.cmds.length} carte · {d.deckName || 'nessun mazzo'}</summary>
          <div className="flex flex-col gap-2 p-2.5 pt-0">
            <textarea value={d.list} onChange={e => onChange({ ...d, list: e.target.value })} rows={6} placeholder={'Commander\n1 Glissa, the Traitor\n\nDeck\n1 Sol Ring (C21) 263\n1 Llanowar Elves\n...'}
              className="rounded-md border border-white/10 bg-[#0D0F12] p-2 font-mono text-[13px] text-stone-100 outline-none focus:border-[#C89B3C]" />
            <div className="flex items-center gap-2"><button type="button" className={btnGold} onClick={importList} disabled={busy}>{busy ? 'Cerco le carte…' : 'Importa'}</button>
              {d.missing.length > 0 && <span className="text-[12px] text-red-300">Non trovate: {d.missing.join(', ')}</span>}</div>
          </div>
        </details>
        {issues.length > 0 ? <ul className="flex flex-col gap-0.5 text-[12px] text-amber-200">{issues.map(x => <li key={x} className="flex gap-1.5"><Ban className="mt-0.5 h-3 w-3 shrink-0" />{x}</li>)}</ul>
          : <span className="flex items-center gap-1.5 text-[12px] text-emerald-300"><Check className="h-3.5 w-3.5" />Mazzo valido per {FMT[fmt].name}</span>}
      </>}
    </div>
  )
}

/* ---------------- room (multiplayer) ---------------- */
type Room = { emit: (topic: string, data: unknown) => void; on: (topic: string, fn: (d: unknown, from?: unknown) => void) => void; presence: (p: unknown) => void; onPeers: (fn: (peers: { you?: boolean; state?: { id?: string; name?: string } }[]) => void) => void }
declare global { interface Window { claude?: { use: (n: string) => Promise<unknown> } } }
const ME = Math.random().toString(36).slice(2, 10)

/* ---------------- app ---------------- */
export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => { loadDB().then(() => setReady(true)) }, [])
  if (!ready) return (
    <div className="grid min-h-screen place-items-center bg-[#0D0F12] text-center">
      <div><Crown className="mx-auto h-8 w-8" style={{ color: GOLD }} /><p className="font-display mt-3 text-[22px] font-bold text-stone-100">WizBattler</p><p className="mt-1 text-[14px] text-stone-400">Carico il database delle carte…</p></div>
    </div>
  )
  return <TableApp />
}

function TableApp() {
  const [fmt, setFmt] = useState<Fmt>('edh')
  const [drafts, setDrafts] = useState<Draft[]>(() => [0, 1, 2, 3].map(i => mkDraft(i, 'edh')))
  const [t, setT] = useState<Table | null>(null)
  const tRef = useRef<Table | null>(null); tRef.current = t
  const hist = useRef<Table[]>([])
  const [view, setView] = useState(0)
  const [sel, setSel] = useState<{ kind: 'perm'; uid: number } | { kind: 'hand'; idx: number } | null>(null)
  const [setupOpen, setSetupOpen] = useState(true)
  const [expand, setExpand] = useState<number | null>(null)
  const [logOpen, setLogOpen] = useState(true)
  const [zone, setZone] = useState<{ seat: number; z: 'gy' | 'ex' | 'lib' | 'top'; n?: number } | null>(null)
  const [tokenOpen, setTokenOpen] = useState(false)
  const [images, setImages] = useState(false)
  const [bottomSel, setBottomSel] = useState<number[]>([])
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(700)
  const [toast, setToast] = useState('')
  const room = useRef<Room | null>(null)
  const [peers, setPeers] = useState<{ id: string; name: string }[]>([])
  const peersRef = useRef(peers); peersRef.current = peers
  const [myName, setMyName] = useState('Tu')

  /* detect whether Scryfall images can load here (they cannot inside the claude.ai viewer) */
  useEffect(() => { const im = new Image(); im.onload = () => setImages(true); im.onerror = () => setImages(false); im.src = imgUrl('Island', 'small') }, [])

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
        r.on('state', d => { const x = d as Table; if (!x || typeof x.v !== 'number') return; const cur = tRef.current; if (!cur || x.v > cur.v || (x.v === cur.v && x.by < cur.by)) { hist.current.push(x); hist.current = hist.current.slice(-80); if (!cur) setSetupOpen(false); setT(x) } })
        r.on('hello', () => { const cur = tRef.current; if (cur && isHost()) r.emit('state', cur) })
        r.emit('hello', { id: ME })
      } catch { /* room unavailable: local table */ }
    })()
    return () => { alive = false }
  }, [])
  useEffect(() => { room.current?.presence({ id: ME, name: myName }) }, [myName])
  const isHost = () => { const ids = [ME, ...peersRef.current.map(p => p.id)].sort(); return ids[0] === ME }
  const online = peers.length > 1

  const publish = useCallback((x: Table) => { hist.current.push(x); hist.current = hist.current.slice(-80); setT(x); room.current?.emit('state', x) }, [])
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
  const start = () => {
    const seed = Math.floor(Math.random() * 1e9)
    const x = newTable(drafts.map(d => ({ name: d.name, kind: d.kind, profile: d.profile, cmds: d.cmds, deck: d.deck, deckName: d.deckName })), fmt, seed, ME)
    x.seats.forEach((s, i) => { if (s.kind === 'human' && i === 0) s.owner = ME })
    hist.current = []
    publish(x); setView(Math.max(0, x.seats.findIndex(s => s.kind === 'human'))); setSetupOpen(false); setSel(null); setBottomSel([])
  }

  /* bots (host only) */
  useEffect(() => {
    if (!t || !t.started || paused || winner(t) !== null || !isHost()) return
    const s = t.seats[t.active]; if (s.kind !== 'bot') return
    const id = setTimeout(() => {
      const cur = tRef.current; if (!cur) return
      const x: Table = structuredClone(cur)
      if (!botStep(x)) return
      x.v = cur.v + 1; x.by = ME; x.last = null
      publish(x)
    }, speed)
    return () => clearTimeout(id)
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
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && canUndo) { e.preventDefault(); undo() }
      if (e.key === 'Escape') setSel(null)
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 3500); return () => clearTimeout(id) }, [toast])

  if (!t || setupOpen) return (
    <Setup fmt={fmt} setFmt={f => { setFmt(f); setDrafts([0, 1, 2, 3].map(i => mkDraft(i, f))) }} drafts={drafts} setDrafts={setDrafts} onStart={start}
      onClose={t ? () => setSetupOpen(false) : undefined} online={online} peers={peers} myName={myName} setMyName={setMyName} />
  )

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
      else setToast(`${pname(selPerm.p)} non può bloccare ${pname(f.p)} (volare)`)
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
    const nm = me.hand[sel.idx]
    let res: { ok: boolean; countered?: string } = { ok: false }
    act(free ? `Metti in campo ${nm}` : `Lancia ${nm}`, false, x => { res = castFromHand(x, view, sel.idx, free) })
    setTimeout(() => { if (!res.ok) setToast(`Mana insufficiente per ${nm}: usa "Senza pagare" se l'hai pagato in altro modo`); else if (res.countered) setToast(`${res.countered} ha neutralizzato ${nm}`) }, 0)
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
  const canAdvance = t.started && humanTurn && ctl(t.active) && W === null && !(t.phase === 'combat' && t.declared)
  const attackers = t.seats[t.active].bf.filter(p => p.atk !== undefined)
  const waitingBlock = t.phase === 'combat' && t.declared ? t.seats.map((s, i) => i).filter(i => !t.seats[i].ready && attackers.some(a => a.atk === i)) : []
  const advance = () => act(`Fase: ${PH_IT[t.phase]} → successiva`, PH[PH.indexOf(t.phase) + 1] === 'draw' || t.phase === 'end', x => nextPhase(x))

  const bottomCount = Math.max(0, me.mull - 1)

  return (
    <div className="flex min-h-screen flex-col bg-[#0D0F12] text-stone-200">
      {/* header */}
      <header className="flex flex-wrap items-center gap-3 border-b border-[#C89B3C]/20 px-4 py-2.5">
        <Crown className="h-5 w-5" style={{ color: GOLD }} />
        <h1 className="font-display text-[19px] font-bold tracking-tight text-stone-50">WizBattler</h1>
        <span className="rounded-sm border border-[#C89B3C]/40 px-1.5 text-[12px]" style={{ color: GOLD }}>{FMT[t.fmt].name}</span>
        <span className="text-[12.5px] text-stone-500">{FMT[t.fmt].life} PV · comandante letale a {FMT[t.fmt].cmd} · {DB_META.count.toLocaleString('it-IT')} carte</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {online && <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 px-2 py-1 text-[12px] text-emerald-200"><Users className="h-3.5 w-3.5" />{peers.length} al tavolo</span>}
          <div className="flex items-center gap-1 text-[12px] text-stone-400">Vedi come
            <select value={view} onChange={e => { setView(+e.target.value); setSel(null) }} className="h-8 rounded-md border border-white/10 bg-[#181B20] px-2 text-[13px] text-stone-100">
              {t.seats.map((s, i) => s.kind !== 'off' && <option key={i} value={i}>{s.name}</option>)}
            </select></div>
          <button type="button" onClick={() => setImages(v => !v)} className={btnGhost} title="Immagini da Scryfall (non caricano dentro claude.ai)"><ImageIcon className="h-4 w-4" />{images ? 'Immagini' : 'Testo'}</button>
          <button type="button" onClick={() => setLogOpen(v => !v)} className={btnGhost}><ScrollText className="h-4 w-4" />Cronaca</button>
          <button type="button" onClick={() => setSetupOpen(true)} className={btnLine}><Settings2 className="h-4 w-4" />Setup</button>
        </div>
      </header>

      <div className={`grid flex-1 grid-cols-1 ${logOpen ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <main className="flex min-w-0 flex-col gap-3 p-3">
          {/* opponents 2x2 top row + one beside local */}
          <div className={`grid grid-cols-1 gap-3 ${opps.length > 1 ? 'lg:grid-cols-2' : ''}`}>
            {opps.slice(0, 2).map(i => <OppQuadrant key={i} t={t} i={i} images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} onExpand={() => setExpand(i)} ctl={ctl(i)} act={act} me={online ? ME : undefined} />)}
          </div>

          {/* phase bar */}
          <div className={`${panel} flex flex-wrap items-center gap-2 px-3 py-2`}>
            <span className="font-display text-[15px] font-bold text-stone-100">Turno {t.turn}</span>
            <span className="text-[13px]" style={{ color: SEATC[t.active] }}>{t.seats[t.active].name}</span>
            <ol className="no-scrollbar flex gap-1 overflow-x-auto">
              {PH.map(ph => (
                <li key={ph} className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium ${t.phase === ph ? 'border-[#C89B3C] bg-[#C89B3C] text-[#0D0F12]' : 'border-white/10 text-stone-400'}`}>
                  {ph === 'combat' && <Swords className="h-3 w-3" />}{PH_IT[ph]}
                </li>
              ))}
            </ol>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {t.phase === 'combat' && humanTurn && ctl(t.active) && !t.declared && <button type="button" className={btnLine} onClick={() => act('Dichiara attacco', false, x => declareAttack(x))}><Swords className="h-4 w-4" />Dichiara attacco ({attackers.length})</button>}
              {waitingBlock.filter(i => ctl(i)).map(i => <button key={i} type="button" className={btnLine} onClick={() => act(`${t.seats[i].name}: blocchi pronti`, false, x => { x.seats[i].ready = true })}><Shield className="h-4 w-4" />{t.seats[i].name}: blocchi pronti</button>)}
              {t.phase === 'combat' && t.declared && humanTurn && ctl(t.active) && <button type="button" className={btnGold} disabled={waitingBlock.length > 0} title={waitingBlock.length ? 'In attesa dei bloccanti' : ''} onClick={() => act('Risolvi combattimento', false, x => resolveCombat(x))}><Sparkles className="h-4 w-4" />Risolvi danni</button>}
              {canAdvance && <button type="button" className={btnGold} onClick={advance}><SkipForward className="h-4 w-4" />Fase successiva</button>}
              {!humanTurn && t.started && <>
                <button type="button" className={btnGhost} onClick={() => setPaused(p => !p)}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? 'Riprendi bot' : 'Pausa bot'}</button>
                <input type="range" min={150} max={1600} step={50} value={1750 - speed} onChange={e => setSpeed(1750 - +e.target.value)} className="w-20 accent-[#C89B3C]" aria-label="Velocità dei bot" />
              </>}
              <button type="button" className={btnGhost} disabled={!canUndo} onClick={undo} title="Ctrl+Z"><Undo2 className="h-4 w-4" />Annulla ultima azione</button>
            </div>
            {waitingBlock.length > 0 && <div className="w-full text-[13px] text-sky-200">Bloccanti: {waitingBlock.map(i => t.seats[i].name).join(', ')}. Seleziona una tua creatura stappata e poi l'attaccante da bloccare.</div>}
            {t.phase === 'combat' && !t.declared && humanTurn && ctl(t.active) && <div className="w-full text-[13px] text-stone-400">Seleziona le tue creature e scegli chi attaccano, poi Dichiara attacco.</div>}
          </div>

          {/* undo request banner */}
          {t.undo && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-950/30 px-3 py-2 text-[13.5px]">
              <Undo2 className="h-4 w-4 text-amber-300" />
              <span><b>{t.seats.find(s => s.owner === t.undo!.by)?.name ?? 'Un giocatore'}</b> chiede di annullare «{t.undo.label}». L'azione ha mostrato informazioni nascoste.</span>
              {t.undo.by !== ME || !online ? <>
                <button type="button" className={btnGold + ' h-8'} onClick={() => act('Approva annullamento', false, x => { x.undo!.votes.push(ME) }, false)}><Check className="h-4 w-4" />Approva</button>
                <button type="button" className={btnGhost + ' h-8'} onClick={() => act('Rifiuta annullamento', false, x => { x.undo = null; log(x, null, 'undo', 'Annullamento rifiutato.') }, false)}>Rifiuta</button>
              </> : <span className="text-stone-400">In attesa di approvazione…</span>}
            </div>
          )}
          {W !== null && <div className="flex items-center gap-2 rounded-lg border border-[#C89B3C]/60 bg-[#C89B3C]/10 px-3 py-2 text-[14px]"><Crown className="h-4 w-4" style={{ color: GOLD }} /><b>{t.seats[W].name} vince la partita.</b><button type="button" className={btnGold + ' ml-auto h-8'} onClick={start}><RotateCcw className="h-4 w-4" />Rivincita</button></div>}

          {/* bottom row: third opponent + local seat */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            {opps[2] !== undefined && <OppQuadrant t={t} i={opps[2]} images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} onExpand={() => setExpand(opps[2])} ctl={ctl(opps[2])} act={act} me={online ? ME : undefined} />}
            <section className={`${panel} flex flex-col gap-3 p-3 ${opps[2] === undefined ? 'lg:col-span-2' : ''}`} style={{ boxShadow: `inset 0 2px 0 ${SEATC[view]}` }}>
              <SeatHeader t={t} i={view} ctl={youCtl} onAct={act} you />
              <CommanderPlate t={t} i={view} ctl={youCtl} onAct={act} />
              <Board t={t} i={view} size="md" images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} />

              {/* action bar for selection */}
              {youCtl && (selPerm || selHand) && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#C89B3C]/30 bg-[#0D0F12]/70 px-2 py-1.5">
                  <span className="font-card mr-1 text-[12.5px] font-bold text-stone-100">{selPerm ? pname(selPerm.p) : selHand}</span>
                  {selHand && <>
                    <button type="button" className={btnGold + ' h-8'} onClick={() => cast(false)}>{card(selHand)?.type === 'land' ? 'Gioca terra' : 'Lancia (tappa mana)'}</button>
                    {card(selHand)?.type !== 'land' && <button type="button" className={btnLine + ' h-8'} onClick={() => cast(true)}>Senza pagare</button>}
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('gy')}>Scarta</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('ex')}>Esilia</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('top')}>In cima</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => handTo('bottom')}>In fondo</button>
                  </>}
                  {selPerm && selPerm.i === view && <>
                    <button type="button" className={btnLine + ' h-8'} onClick={() => permDo(selPerm.p.tapped ? 'Stappa' : 'Tappa', p => { p.tapped = !p.tapped })}>{selPerm.p.tapped ? 'Stappa' : 'Tappa'}</button>
                    {isCreature(selPerm.p) && <>
                      <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('+1/+1', p => { p.p1++ })}><Plus className="h-3.5 w-3.5" />+1/+1</button>
                      <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('−1/−1', p => { p.p1-- })}><Minus className="h-3.5 w-3.5" />−1/−1</button>
                    </>}
                    {t.phase === 'combat' && !t.declared && t.active === view && isCreature(selPerm.p) && !selPerm.p.tapped && (!selPerm.p.sick || has(selPerm.p, 'haste')) && <>
                      <span className="ml-1 text-[12px] text-stone-500">Attacca:</span>
                      {opps.filter(o => !t.seats[o].lost && t.seats[o].kind !== 'off').map(o => <button key={o} type="button" className={`${btn} h-8 border text-[12.5px] ${selPerm.p.atk === o ? 'border-red-500 bg-red-600/20 text-red-100' : 'border-white/10 text-stone-300'}`} onClick={() => permDo(`Attacca ${t.seats[o].name}`, p => { p.atk = p.atk === o ? undefined : o })}>{t.seats[o].name}</button>)}
                    </>}
                    {selPerm.p.blk !== undefined && <button type="button" className={btnGhost + ' h-8'} onClick={() => permDo('Non blocca', p => { delete p.blk })}>Togli blocco</button>}
                    <span className="mx-1 h-5 w-px bg-white/10" />
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('Al cimitero', false, x => leave(x, uid, 'gy')); setSel(null) }}>Cimitero</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('Esilia', false, x => leave(x, uid, 'ex')); setSel(null) }}>Esilia</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('In mano', false, x => leave(x, uid, 'hand')); setSel(null) }}>In mano</button>
                    <button type="button" className={btnGhost + ' h-8'} onClick={() => { const uid = selPerm.p.uid; act('In cima al grimorio', false, x => leave(x, uid, 'top')); setSel(null) }}>In cima</button>
                  </>}
                  {selPerm && selPerm.i !== view && <span className="text-[12.5px] text-stone-400">di {t.seats[selPerm.i].name}{def(selPerm.p)?.oracle ? ` · ${def(selPerm.p)!.oracle.slice(0, 140)}` : ''}</span>}
                  <button type="button" className="ml-auto grid h-8 w-8 place-items-center rounded text-stone-500 hover:text-stone-200" onClick={() => setSel(null)} aria-label="Deseleziona"><X className="h-4 w-4" /></button>
                </div>
              )}

              {/* library tools */}
              {youCtl && t.started && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" className={btnLine + ' h-8'} onClick={() => act('Pesca', true, x => { draw(x, view); log(x, view, 'zone', `${x.seats[view].name} pesca una carta.`) })}><BookOpen className="h-4 w-4" />Pesca</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => act('Mescola', true, x => { const s = x.seats[view]; for (let k = s.lib.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1));[s.lib[k], s.lib[j]] = [s.lib[j], s.lib[k]] } log(x, view, 'zone', `${s.name} mescola il grimorio.`) })}><Shuffle className="h-4 w-4" />Mescola</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setZone({ seat: view, z: 'top', n: 3 })}><Eye className="h-4 w-4" />Guarda in cima</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setZone({ seat: view, z: 'lib' })}><Search className="h-4 w-4" />Cerca nel grimorio</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setZone({ seat: view, z: 'gy' })}><Archive className="h-4 w-4" />Cimitero {me.gy.length}</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setZone({ seat: view, z: 'ex' })}><Layers className="h-4 w-4" />Esilio {me.ex.length}</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => setTokenOpen(true)}><Sparkles className="h-4 w-4" />Pedina</button>
                  <button type="button" className={btnGhost + ' h-8'} onClick={() => act('Stappa tutto', false, x => { for (const p of x.seats[view].bf) p.tapped = false })}>Stappa tutto</button>
                </div>
              )}

              {/* mulligan */}
              {!t.started && youCtl && !me.ready && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#C89B3C]/40 bg-[#C89B3C]/5 px-3 py-2 text-[13.5px]">
                  <Hand className="h-4 w-4" style={{ color: GOLD }} />
                  <span>{me.hand.filter(n => card(n)?.type === 'land').length} terre su 7. {me.mull === 0 ? 'Il primo mulligan è gratuito.' : bottomCount ? `Scegli ${bottomCount} carte da mettere in fondo (${bottomSel.length}/${bottomCount}).` : 'Mulligan gratuito preso.'}</span>
                  <button type="button" className={btnGold + ' h-8'} disabled={bottomSel.length !== bottomCount} onClick={() => { act('Tieni la mano', false, x => keepHand(x, view, bottomSel)); setBottomSel([]) }}>Tieni</button>
                  <button type="button" className={btnLine + ' h-8'} onClick={() => { act('Mulligan', true, x => mulligan(x, view)); setBottomSel([]) }}>Mulligan</button>
                </div>
              )}
              {!t.started && !(youCtl && !me.ready) && <div className="text-[13px] text-stone-400">In attesa che tutti tengano la mano: {t.seats.filter(s => s.kind === 'human' && !s.ready).map(s => s.name).join(', ')}.</div>}

              {/* hand */}
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {youCtl || !online ? me.hand.map((n, k) => <CardTile key={k + n} name={n} size="lg" images={images}
                  selected={(sel?.kind === 'hand' && sel.idx === k) || bottomSel.includes(k)} onClick={youCtl ? () => onHand(k) : undefined} />)
                  : me.hand.map((_, k) => <div key={k} className="h-[150px] w-[108px] shrink-0 rounded-[7px] border border-[#C89B3C]/30 bg-[repeating-linear-gradient(45deg,#1b1d22_0_6px,#15171b_6px_12px)]" />)}
                {!me.hand.length && <span className="text-[13px] italic text-stone-600">Mano vuota</span>}
              </div>
            </section>
          </div>
        </main>

        {logOpen && <LogPanel t={t} />}
      </div>

      {toast && <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-md border border-[#C89B3C]/50 bg-[#181B20] px-4 py-2 text-[14px] shadow-xl">{toast}</div>}

      <Modal open={expand !== null} onClose={() => setExpand(null)} wide title={expand !== null && <span className="font-display text-[20px] font-bold">{t.seats[expand].name}</span>}>
        {expand !== null && <>
          <SeatHeader t={t} i={expand} ctl={ctl(expand)} onAct={act} you={false} />
          <CommanderPlate t={t} i={expand} ctl={ctl(expand)} onAct={act} />
          <Board t={t} i={expand} size="md" images={images} sel={sel?.kind === 'perm' ? sel.uid : null} onPerm={onPerm} />
          <div className="flex gap-2 text-[13px]"><button type="button" className={btnGhost} onClick={() => setZone({ seat: expand, z: 'gy' })}><Archive className="h-4 w-4" />Cimitero ({t.seats[expand].gy.length})</button><button type="button" className={btnGhost} onClick={() => setZone({ seat: expand, z: 'ex' })}><Layers className="h-4 w-4" />Esilio ({t.seats[expand].ex.length})</button></div>
        </>}
      </Modal>
      {zone && <ZoneModal t={t} z={zone} ctl={ctl(zone.seat)} images={images} onClose={() => setZone(null)} act={act} />}
      <TokenModal open={tokenOpen} onClose={() => setTokenOpen(false)} onCreate={(tok, n) => act(`Pedina ${tok.name}`, false, x => createToken(x, view, tok, n))} />
    </div>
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

/* ---------------- setup screen ---------------- */
function Setup({ fmt, setFmt, drafts, setDrafts, onStart, onClose, online, peers, myName, setMyName }: {
  fmt: Fmt; setFmt: (f: Fmt) => void; drafts: Draft[]; setDrafts: (d: Draft[]) => void; onStart: () => void; onClose?: () => void
  online: boolean; peers: { id: string; name: string }[]; myName: string; setMyName: (s: string) => void
}) {
  const live = drafts.filter(d => d.kind !== 'off').length
  return (
    <div className="min-h-screen bg-[#0D0F12] px-4 py-6 text-stone-200 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="flex items-center gap-2 text-[13px]" style={{ color: GOLD }}><Crown className="h-4 w-4" />WizBattler · Commander e Pauper Commander da 2 a 4 giocatori</p>
            <h1 className="font-display mt-1 text-[38px] font-bold leading-[1.05] text-stone-50">Prepara la partita</h1>
          </div>
          <div className="ml-auto flex gap-2">
            {onClose && <button type="button" className={btnGhost} onClick={onClose}>Torna al tavolo</button>}
            <button type="button" className={btnGold + ' h-11 px-5 text-[15px]'} disabled={live < 1} onClick={onStart}><Play className="h-4 w-4" />Inizia con {live} giocator{live === 1 ? 'e' : 'i'}</button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(['edh', 'pdh'] as Fmt[]).map(f => (
            <button key={f} type="button" onClick={() => setFmt(f)} className={`${panel} flex flex-col items-start gap-1 p-4 text-left ${fmt === f ? 'border-[#C89B3C] ring-1 ring-[#C89B3C]' : 'hover:border-[#C89B3C]/50'}`}>
              <span className="font-display text-[20px] font-bold text-stone-50">{FMT[f].name}</span>
              <span className="text-[13.5px] text-stone-400">{FMT[f].life} punti vita · {FMT[f].cmd} danni da comandante · {f === 'edh' ? 'comandante leggendario, 99 carte singleton' : 'comandante creatura non comune, 99 carte comuni'}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13.5px] text-stone-400">Giocatori al tavolo</span>
          <div className="flex rounded-md border border-[#C89B3C]/30 p-0.5">
            {[2, 3, 4].map(n => <button key={n} type="button" onClick={() => setDrafts(drafts.map((d, i) => i < n ? (d.kind === 'off' ? { ...d, kind: 'bot' } : d) : { ...d, kind: 'off' }))}
              className={`h-9 rounded px-4 text-[15px] font-semibold ${live === n ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-400'}`}>{n}</button>)}
          </div>
          <span className="text-[12.5px] text-stone-500">{live === 2 ? 'Duello: tu contro un avversario, umano o bot.' : 'Ognuno attacca chi vuole; i bot scelgono il giocatore più vicino a perdere.'}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {drafts.map((d, i) => d.kind === 'off' && i >= live ? null : <SeatSetup key={i} d={d} i={i} fmt={fmt} onChange={nd => setDrafts(drafts.map((x, j) => j === i ? nd : x))} />)}
        </div>
        <div className={`${panel} flex flex-wrap items-center gap-3 p-4 text-[13.5px]`}>
          <Users className="h-5 w-5" style={{ color: GOLD }} />
          {online ? <span>Stanza attiva: {peers.map(p => p.name).join(', ')}. Ogni azione arriva a tutti; ognuno vede la propria mano.</span>
            : <span className="text-stone-400">Per giocare in più persone apri questa pagina da più dispositivi (pagina condivisa come Contributor). Senza altre persone collegate il tavolo resta locale: puoi passare da un posto all'altro con «Vedi come».</span>}
          <label className="ml-auto flex items-center gap-2 text-[12px] text-stone-400">Il tuo nome<input value={myName} onChange={e => setMyName(e.target.value)} className="h-8 w-32 rounded-md border border-white/10 bg-[#0D0F12] px-2 text-[14px] text-stone-100" /></label>
        </div>
        <p className="text-[12px] text-stone-500">Dati carte: Scryfall ({DB_META.count.toLocaleString('it-IT')} carte). Il tavolo automatizza solo le azioni meccaniche: pescare, mescolare, tappare, pedine, segnalini, punti vita, veleno, tassa e danni da comandante, danni di combattimento. Gli effetti scritti sulle carte li risolvete voi. Archetipi a 60 carte del vecchio simulatore: {ARCHETYPES.map(a => a.name).join(', ')}.</p>
      </div>
    </div>
  )
}
