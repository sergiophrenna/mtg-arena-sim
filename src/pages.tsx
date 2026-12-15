import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, CheckCheck, Lock, ArrowLeft, Bot, Check, ChevronDown, Copy, Crown, Heart, MoreVertical, Pencil, Play, Plus, Search, Trash2, Upload, Users, Wand2, X, Minus, Layers, Eye } from 'lucide-react'
import { CARDS, type CardDef, type Color, COLORS, cmc, findCard } from './cards'
import { FMT, type Fmt, type BotProfile, BOT_IT, cmdLegalIssues, genDeck } from './table'
import { type Deck, deckCount, deckIdentity, deckToText, newId } from './decks'
import { DeckView } from './deckview'
import { Pip, Cost, Identity, CardTile, Modal, btn, btnGold, btnLine, btnGhost, GOLD, SEATC, panel, imgUrl, retryImg } from './App'

/* ---------- deck banner: commander art over the whole banner, flat identity bands along the bottom ---------- */
const COLOR_HEX: Record<string, string> = { W: '#EFEDC2', U: '#2F6FC0', B: '#3A3533', R: '#C8553A', G: '#2E7D4A' }
function Banner({ d, images, h = 'h-28' }: { d: Deck; images: boolean; h?: string }) {
  const c = d.cmds.length ? findCard(d.cmds[0]) : undefined
  const ci = deckIdentity(d)
  const bands = ci.length ? ci.map(k => COLOR_HEX[k]) : ['#8a8178']
  const [ok, setOk] = useState(true)
  return (
    <div className={`relative flex ${h} flex-col overflow-hidden bg-[#14161a]`}>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {c && images && ok ? (
          <img src={imgUrl(c.name, 'art_crop')} alt={c.name} loading="lazy" onError={e => retryImg(e, setOk)} className="absolute inset-0 h-full w-full object-cover object-[50%_25%]" />
        ) : (
          <div className="absolute inset-0 flex items-end p-3" style={{ background: `linear-gradient(115deg, ${bands.map((col, k) => `${col}${k === 0 ? '55' : '33'}`).join(', ')}), #14161a` }}>
            <span className="font-card truncate text-[17px] font-bold text-stone-50 drop-shadow">{c?.name ?? 'Senza comandante'}</span>
          </div>
        )}
      </div>
      <div className="flex h-[11%] min-h-[9px] gap-0">{bands.map((col, k) => <div key={k} className="flex-1" style={{ background: col }} />)}</div>
    </div>
  )
}

/* ---------- deck selector tile with dropdown ---------- */
function DeckPicker({ label, value, decks, onPick, images }: { label: string; value: Deck | null; decks: { group: string; decks: Deck[] }[]; onPick: (d: Deck) => void; images: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }; window.addEventListener('mousedown', f); return () => window.removeEventListener('mousedown', f) }, [open])
  return (
    <div ref={ref} className="relative min-w-0">
      <div className="mb-1 text-[12px] text-stone-400">{label}</div>
      <button type="button" onClick={() => setOpen(o => !o)} className={`block w-full overflow-hidden rounded-lg border text-left transition-colors ${open ? 'border-[#C89B3C]' : 'border-[#C89B3C]/40 hover:border-[#C89B3C]/80'} bg-[#181B20]`}>
        {value ? <Banner d={value} images={images} /> : <div className="grid h-24 place-items-center text-[13px] text-stone-500">Scegli un mazzo</div>}
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="font-card min-w-0 flex-1 truncate text-[14px] font-bold text-stone-100">{value?.name ?? 'Nessun mazzo'}</span>
          {value && <Identity ci={deckIdentity(value)} size={13} />}
          <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-y-auto rounded-lg border border-[#C89B3C]/40 bg-[#181B20] p-1 shadow-2xl">
          {decks.map(g => g.decks.length > 0 && (
            <div key={g.group}>
              <div className="px-2 pb-1 pt-2 text-[11.5px] font-semibold text-stone-500">{g.group}</div>
              {g.decks.map(d => (
                <button key={d.id} type="button" onClick={() => { onPick(d); setOpen(false) }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13.5px] ${value?.id === d.id ? 'bg-[#C89B3C]/15 text-stone-50' : 'text-stone-300 hover:bg-white/5'}`}>
                  <span className="grid w-4 place-items-center">{value?.id === d.id && <Check className="h-3.5 w-3.5" style={{ color: GOLD }} />}</span>
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="text-[11px] tabular-nums text-stone-500">{deckCount(d)}</span>
                  <Identity ci={deckIdentity(d)} size={12} />
                </button>
              ))}
            </div>
          ))}
          {decks.every(g => !g.decks.length) && <p className="px-3 py-3 text-[13px] text-stone-500">Nessun mazzo in questo formato.</p>}
        </div>
      )}
    </div>
  )
}

/* ---------- play page ---------- */
export type Opp = 'human' | BotProfile
const OPP_IT: Record<Opp, string> = { human: 'Altri giocatori', goldfish: 'Goldfish', easy: 'Bot facile', medium: 'Bot intermedio', hard: 'Bot esperto', master: 'Bot maestro' }
const OPP_DESC: Record<Opp, string> = {
  human: 'Gli altri posti sono umani: stesso schermo, oppure da altri dispositivi con la pagina aperta.',
  goldfish: 'Il bot gioca solo le terre: misuri in quanti turni il tuo mazzo chiude la partita.',
  easy: 'Gioca una carta a caso per turno, attacca a casaccio e blocca di rado. Per imparare.',
  medium: 'Gioca le carte più grosse e attacca quando gli conviene, ma spreca mana, non tiene difese e non interagisce quasi mai. Si batte.',
  hard: "Legge la strategia del suo mazzo (aggro, midrange, controllo, rampa, pedine) e gioca come un esperto: usa bene il mana, tiene aperte contromagie e rimozioni, fa i conti del combattimento, attacca chi è in testa e cerca il letale anche con i danni da comandante. Non guarda mai la tua mano né il tuo grimorio.",
  master: 'Prima di ogni mossa immagina centinaia di seguiti della partita, ogni volta con mani avversarie diverse e plausibili, e sceglie quella che regge meglio. Ci mette fino a un secondo. Non vede la tua mano né il tuo grimorio: li ipotizza dal comandante.',
}
export interface StartSeat { name: string; kind: 'human' | 'bot'; profile: BotProfile; deck: Deck }
export function PlayPage({ decks, starters, images, onStart, onNav, roomInfo }: {
  decks: Deck[]; starters: Deck[]; images: boolean; onStart: (seats: StartSeat[], fmt: Fmt) => void; onNav: (r: string) => void; roomInfo: string
}) {
  const [fmt, setFmt] = useState<Fmt>(() => (sessionStorage.getItem('wb-fmt') as Fmt) || 'edh')
  const [players, setPlayers] = useState(4)
  const [opp, setOpp] = useState<Opp>('medium')
  const [sel, setSel] = useState<Record<number, string>>(() => { try { const id = sessionStorage.getItem('wb-pick'); return (id ? { 0: id } : {}) as Record<number, string> } catch { return {} } })
  useEffect(() => { try { sessionStorage.setItem('wb-fmt', fmt) } catch { /* storage off */ } }, [fmt])
  const pool = [{ group: 'I tuoi mazzi', decks: decks.filter(d => d.fmt === fmt) }, { group: 'Precostruiti', decks: starters.filter(d => d.fmt === fmt) }]
  const all = pool.flatMap(g => g.decks)
  const pick = (i: number) => all.find(d => d.id === sel[i]) || (i === 0 ? all[0] : all[i % Math.max(1, all.length)]) || null
  const seats = Array.from({ length: players }, (_, i) => i)
  const ok = seats.every(i => pick(i))
  const go = () => onStart(seats.map(i => ({ name: i === 0 ? 'Tu' : opp === 'human' ? `Giocatore ${i + 1}` : `Bot ${i}`, kind: i === 0 || opp === 'human' ? 'human' : 'bot', profile: opp === 'human' ? 'medium' : opp, deck: pick(i)! })), fmt)
  const seg = (on: boolean) => `h-9 flex-1 rounded-md px-3 text-[13.5px] font-medium transition-colors ${on ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-300 hover:bg-white/5'}`
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className={`${panel} flex flex-col gap-5 p-5`}>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[26px] font-bold text-stone-50">Incontro</h1>
          <span className="rounded-sm border border-white/10 px-1.5 text-[11px] text-stone-400">nessun account richiesto</span>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-stone-400">Formato</div>
          <div className="flex gap-1 rounded-lg border border-white/10 p-1">
            {(['edh', 'pdh'] as Fmt[]).map(f => <button key={f} type="button" className={seg(fmt === f)} onClick={() => { setFmt(f); setSel({}) }}>{FMT[f].name}</button>)}
          </div>
          <p className="mt-1.5 text-[12.5px] text-stone-500">{FMT[fmt].life} punti vita · {FMT[fmt].cmd} danni da comandante · {fmt === 'edh' ? 'comandante leggendario, 99 carte singleton' : 'comandante non comune, 99 carte comuni'}</p>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-stone-400">Giocatori</div>
          <div className="flex gap-1 rounded-lg border border-white/10 p-1">
            {[2, 3, 4].map(n => <button key={n} type="button" className={seg(players === n)} onClick={() => setPlayers(n)}>{n === 2 ? 'Duello' : `${n} giocatori`}</button>)}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-stone-400">Avversari</div>
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 p-1">
            {(['human', 'goldfish', 'easy', 'medium', 'hard', 'master'] as Opp[]).map(o => <button key={o} type="button" className={seg(opp === o)} onClick={() => setOpp(o)}>{OPP_IT[o]}</button>)}
          </div>
          <p className="mt-1.5 text-[12.5px] text-stone-500">{OPP_DESC[opp]}</p>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-stone-400">Mazzi</div>
          <div className={`grid grid-cols-1 gap-3 ${players > 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
            {seats.map(i => <DeckPicker key={i} label={i === 0 ? 'Tu' : opp === 'human' ? `Giocatore ${i + 1}` : `${BOT_IT[opp as BotProfile]} ${i}`} value={pick(i)} decks={pool} images={images} onPick={d => setSel(s => ({ ...s, [i]: d.id }))} />)}
          </div>
        </div>
        <button type="button" disabled={!ok} onClick={go} className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#C89B3C] text-[16px] font-semibold text-[#0D0F12] transition-colors hover:bg-[#d8ac4d] disabled:opacity-40">
          <Play className="h-5 w-5" />{opp === 'human' ? `Inizia la partita a ${players}` : players === 2 ? `Sfida il ${OPP_IT[opp].toLowerCase()}` : `Gioca contro ${players - 1} bot`}
        </button>
      </div>
      <aside className="flex flex-col gap-3">
        <div className={`${panel} p-4`}>
          <p className="font-display text-[17px] font-bold text-stone-100">I tuoi mazzi</p>
          <p className="mt-1 text-[13px] text-stone-400">{decks.length ? `${decks.length} mazz${decks.length === 1 ? 'o salvato' : 'i salvati'}.` : 'Non hai ancora mazzi: costruiscine uno o parti da un precostruito.'}</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={btnGold} onClick={() => onNav('builder')}><Plus className="h-4 w-4" />Nuovo mazzo</button><button type="button" className={btnLine} onClick={() => onNav('mazzi')}><Layers className="h-4 w-4" />Tutti i mazzi</button></div>
        </div>
        <div className={`${panel} p-4 text-[13px] text-stone-400`}><Users className="mb-1 h-4 w-4" style={{ color: GOLD }} />{roomInfo}</div>
      </aside>
    </div>
  )
}

/* ---------- decks page ---------- */
const chamfer = (n = 10) => ({ clipPath: `polygon(0 0, calc(100% - ${n}px) 0, 100% ${n}px, 100% 100%, ${n}px 100%, 0 calc(100% - ${n}px))` })
const LETTER_BG: Record<Color, [string, string]> = { W: ['#EFEDC2', '#2b2716'], U: ['#3E86E0', '#fff'], B: ['#4a4340', '#f1ece6'], R: ['#E0533F', '#fff'], G: ['#4FCB72', '#0d2414'] }
function ColorLetters({ ci }: { ci: Color[] }) {
  const list = ci.length ? ci : (['C'] as unknown as Color[])
  return <span className="flex gap-1">{list.map(c => { const [bg, fg] = LETTER_BG[c] || ['#8a8178', '#fff']; return <span key={c} className="grid h-6 w-6 place-items-center text-[12px] font-bold" style={{ background: bg, color: fg, ...chamfer(5) }}>{c}</span> })}</span>
}
type SortK = 'updated' | 'games' | 'rate'
const rate = (d: Deck) => { const g = (d.w || 0) + (d.l || 0); return g ? (d.w || 0) / g : -1 }

function DeckCard({ d, mine, images, onView, onEdit, onPlay, onCopy, onDelete }: { d: Deck; mine: boolean; images: boolean; onView: () => void; onEdit: () => void; onPlay: () => void; onCopy: () => void; onDelete: () => void }) {
  const [menu, setMenu] = useState(false), [ask, setAsk] = useState(false), [note, setNote] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!menu) return; const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setMenu(false); setAsk(false) } }; window.addEventListener('mousedown', f); return () => window.removeEventListener('mousedown', f) }, [menu])
  const g = (d.w || 0) + (d.l || 0)
  return (
    <div className="relative bg-[#C89B3C]/25 p-px" style={chamfer(14)}>
      <div className="flex h-full flex-col bg-[#15171b]" style={chamfer(14)}>
        <div className="relative cursor-pointer" onClick={onView} title="Apri il mazzo">
          <Banner d={d} images={images} h="h-36" />
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 bg-black/60 px-2 py-1 text-[12px] font-semibold text-stone-200 backdrop-blur-sm">
            {mine ? <><Lock className="h-3 w-3" />Privato</> : <><Layers className="h-3 w-3" />Precostruito</>}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-2.5 px-4 pb-4 pt-3">
          <div className="flex items-start gap-2">
            <button type="button" onClick={onView} className="font-display min-w-0 flex-1 truncate text-left text-[21px] font-bold leading-tight text-stone-50 hover:text-[#E6C677]">{d.name}</button>
            {mine && g > 0 && <CheckCheck className="mt-1 h-4 w-4 shrink-0 text-emerald-400" />}
          </div>
          <div className="flex items-center gap-2.5 text-[14px] text-stone-400">
            <span className="tabular-nums">{deckCount(d)} carte</span>
            <span className="border border-white/15 px-1.5 text-[12px] text-stone-300">{d.fmt === 'pdh' ? 'PDH' : 'EDH'}</span>
            {mine && <span className="border border-white/15 px-1.5 text-[12px] tabular-nums text-stone-400">v{d.v || 1}</span>}
            {mine && <span className={`tabular-nums ${g && (d.w || 0) < (d.l || 0) ? 'text-red-400' : 'text-stone-300'}`} title="Vittorie–sconfitte giocando tu con questo mazzo">{d.w || 0}–{d.l || 0}</span>}
            <span className="ml-auto"><ColorLetters ci={deckIdentity(d)} /></span>
          </div>
          <div className="mt-auto flex items-center gap-2 pt-1" ref={ref}>
            {mine
              ? <button type="button" onClick={onEdit} className="inline-flex h-10 flex-1 items-center justify-center gap-2 border border-white/15 bg-white/[0.03] text-[15px] font-semibold text-stone-100 hover:bg-white/[0.07]" style={chamfer(8)}><Pencil className="h-4 w-4" />Modifica</button>
              : <button type="button" onClick={onCopy} title="Crea una tua copia del mazzo da modificare" className="inline-flex h-10 flex-1 items-center justify-center gap-2 border border-white/15 bg-white/[0.03] text-[15px] font-semibold text-stone-100 hover:bg-white/[0.07]" style={chamfer(8)}><Copy className="h-4 w-4" />Copia e modifica</button>}
            <button type="button" onClick={onPlay} className="inline-flex h-10 items-center gap-2 border border-[#C89B3C]/60 bg-[#C89B3C]/10 px-4 text-[15px] font-semibold text-[#E6C677] hover:bg-[#C89B3C]/20" style={chamfer(8)}><Play className="h-4 w-4" />Gioca</button>
            <div className="relative">
              <button type="button" aria-label="Altre azioni" onClick={() => setMenu(m => !m)} className="grid h-10 w-8 place-items-center text-stone-400 hover:text-stone-100"><MoreVertical className="h-4 w-4" /></button>
              {menu && <div className="absolute bottom-11 right-0 z-30 w-48 border border-white/10 bg-[#1c1f25] py-1 text-[14px] shadow-xl">
                {[['Copia lista', Copy, async () => { try { await navigator.clipboard.writeText(deckToText(d)); setNote('Lista copiata') } catch { setNote('Copia non consentita') } }],
                  ...(mine ? [['Duplica', Layers, () => { setMenu(false); onCopy() }]] : [])].map(([l, I, f]) => {
                  const Ic = I as typeof Copy
                  return <button key={l as string} type="button" onClick={f as () => void} className="flex w-full items-center gap-2 px-3 py-2 text-left text-stone-200 hover:bg-white/5"><Ic className="h-4 w-4 text-stone-400" />{l as string}</button>
                })}
                {mine && (ask
                  ? <button type="button" onClick={() => { setMenu(false); onDelete() }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-300 hover:bg-red-500/10"><Trash2 className="h-4 w-4" />Conferma eliminazione</button>
                  : <button type="button" onClick={() => setAsk(true)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-stone-200 hover:bg-white/5"><Trash2 className="h-4 w-4 text-stone-400" />Elimina</button>)}
                {note && <div className="px-3 py-1.5 text-[12px] text-stone-400">{note}</div>}
              </div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function DecksPage({ decks, starters, images, where, onView, onEdit, onNew, onPlay, onDelete, onCopy }: {
  decks: Deck[]; starters: Deck[]; images: boolean; where: string; onView: (d: Deck) => void; onEdit: (d: Deck) => void; onNew: () => void; onPlay: (d: Deck) => void; onDelete: (d: Deck) => void; onCopy: (d: Deck) => void
}) {
  const [tab, setTab] = useState<'mine' | 'starter'>(decks.length ? 'mine' : 'starter')
  const [q, setQ] = useState('')
  const [colors, setColors] = useState<Color[]>([])
  const [sort, setSort] = useState<SortK>('updated')
  const picked = useRef(false)
  useEffect(() => { if (!picked.current && decks.length) { setTab('mine'); picked.current = true } }, [decks.length])
  const [desc, setDesc] = useState(true)
  const src = tab === 'mine' ? decks : starters
  const list = src.filter(d => {
    const k = q.toLowerCase()
    if (k && !(d.name.toLowerCase().includes(k) || d.cmds.some(n => n.toLowerCase().includes(k)) || d.cards.some(e => e.name.toLowerCase().includes(k)))) return false
    const ci = deckIdentity(d)
    return colors.every(c => ci.includes(c))
  }).sort((a, b) => {
    const v = sort === 'updated' ? a.updated - b.updated : sort === 'games' ? ((a.w || 0) + (a.l || 0)) - ((b.w || 0) + (b.l || 0)) : rate(a) - rate(b)
    return desc ? -v : v
  })
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8">
      <div className="flex items-end gap-3 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-[44px] font-bold uppercase leading-none tracking-tight text-stone-50">Mazzi</h1>
          <div className="mt-3 flex h-1 w-24"><span className="flex-1 bg-[#E0533F]" /><span className="flex-1 bg-[#C89B3C]" /><span className="flex-1 bg-[#4FCB72]" /></div>
        </div>
        <button type="button" onClick={onNew} className="ml-auto inline-flex h-11 items-center gap-2 bg-[#C89B3C] px-5 text-[16px] font-semibold text-[#1a1408] hover:bg-[#d8ab4c]" style={chamfer(10)}><Plus className="h-4 w-4" />Nuovo mazzo</button>
      </div>
      <div className="flex gap-2 border-b border-white/10">
        {([['mine', 'I miei mazzi'], ['starter', 'Precostruiti']] as const).map(([k, l]) =>
          <button key={k} type="button" onClick={() => { picked.current = true; setTab(k) }} className={`-mb-px border-b-2 px-4 py-2.5 text-[16px] font-semibold ${tab === k ? 'border-[#C89B3C] bg-[#C89B3C]/10 text-[#E6C677]' : 'border-transparent text-stone-400 hover:text-stone-200'}`}>{l}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[16px] tabular-nums text-stone-400">{list.length} mazzi</span>
        <div className="relative w-full max-w-xs"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-500" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, comandante o carta" className="h-9 w-full border border-white/10 bg-[#181B20] pl-9 pr-3 text-[14px] text-stone-100 outline-none focus:border-[#C89B3C]" /></div>
        <div className="flex gap-1">{COLORS.map(c => <button key={c} type="button" aria-label={`Filtra ${c}`} onClick={() => setColors(cs => cs.includes(c) ? cs.filter(x => x !== c) : [...cs, c])}
          className={`grid h-9 w-9 place-items-center border ${colors.includes(c) ? 'border-[#C89B3C] bg-[#C89B3C]/15' : 'border-white/10 opacity-70 hover:opacity-100'}`}><Pip c={c} size={14} /></button>)}</div>
        {tab === 'mine' && <div className="ml-auto flex items-center gap-1">
          <div className="flex border border-white/10 bg-black/20 p-0.5">
            {([['updated', 'Ultima modifica'], ['games', 'Partite giocate'], ['rate', '% vittorie']] as const).map(([k, l]) =>
              <button key={k} type="button" onClick={() => setSort(k)} className={`px-3 py-1.5 text-[14px] ${sort === k ? 'bg-[#C89B3C]/15 text-[#E6C677]' : 'text-stone-300 hover:text-stone-100'}`}>{l}</button>)}
          </div>
          <button type="button" aria-label="Inverti ordine" onClick={() => setDesc(x => !x)} className="grid h-9 w-9 place-items-center text-stone-400 hover:text-stone-100"><ArrowDownUp className={`h-4 w-4 ${desc ? '' : 'rotate-180'}`} /></button>
        </div>}
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map(d => <DeckCard key={d.id} d={d} mine={tab === 'mine'} images={images} onView={() => onView(d)} onEdit={() => onEdit(d)} onPlay={() => onPlay(d)} onCopy={() => onCopy(d)} onDelete={() => onDelete(d)} />)}
      </div>
      {!list.length && <div className={`${panel} grid place-items-center gap-2 p-8 text-center text-[14px] text-stone-400`}>{tab === 'mine' && !q && !colors.length ? <>Nessun mazzo salvato.<button type="button" className={btnGold} onClick={onNew}><Plus className="h-4 w-4" />Costruisci il primo</button></> : 'Nessun mazzo corrisponde alla ricerca.'}</div>}
      {tab === 'mine' && <p className="text-[13px] text-stone-500">{where === 'cloud' ? 'I mazzi restano nel tuo spazio privato di questa pagina, da ogni dispositivo.' : 'I mazzi sono salvati in questo browser.'} Il record vittorie–sconfitte si aggiorna quando giochi tu con il mazzo.</p>}
      {tab === 'starter' && <p className="text-[13px] text-stone-500">I precostruiti non si modificano: "Copia e modifica" ne crea una tua versione in I miei mazzi.</p>}
    </div>
  )
}

/* ---------- deck builder ---------- */
const TYPES: [string, (c: CardDef) => boolean][] = [
  ['Creature', c => c.type === 'creature'], ['Istantanei', c => c.type === 'instant'], ['Stregonerie', c => c.type === 'sorcery'],
  ['Artefatti', c => c.type === 'other' && /Artifact/.test(c.typeLine)], ['Incantesimi', c => c.type === 'other' && /Enchantment/.test(c.typeLine)],
  ['Planeswalker', c => /Planeswalker/.test(c.typeLine)], ['Terre', c => c.type === 'land'],
]
const unlimited = (c: CardDef) => /^Basic/.test(c.typeLine) || /any number of cards named/.test(c.oracle)
function parseList(text: string) {
  const cards: { name: string; n: number }[] = [], cmds: string[] = [], missing: string[] = []; let section = ''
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
    const e = cards.find(x => x.name === c.name); if (e) e.n += +m[1]; else cards.push({ name: c.name, n: +m[1] })
  }
  return { cards, cmds, missing }
}

export function Builder({ initial, images, onSave, onBack, onDelete }: { initial: Deck; images: boolean; onSave: (d: Deck) => Promise<void>; onBack: () => void; onDelete: (d: Deck) => void }) {
  const [d, setD] = useState<Deck>(initial)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [q, setQ] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [inIdentity, setInIdentity] = useState(true)
  const [onlySim, setOnlySim] = useState(false)
  const [sort, setSort] = useState<'name' | 'cmc'>('name')
  const [limit, setLimit] = useState(60)
  const [menu, setMenu] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [listText, setListText] = useState('')
  const [msg, setMsg] = useState('')
  const [editName, setEditName] = useState(false)
  const [preview, setPreview] = useState(false)
  const upd = (f: (x: Deck) => Deck) => { setD(f); setDirty(true); setSaving('idle') }
  const cmds = d.cmds.map(n => findCard(n)).filter(Boolean) as CardDef[]
  const ci = new Set(cmds.flatMap(c => c.ci))
  const count = (name: string) => d.cards.find(e => e.name === name)?.n || 0
  const add = (c: CardDef, k: number) => upd(x => {
    const cur = x.cards.find(e => e.name === c.name)?.n || 0
    const n = Math.max(0, Math.min(unlimited(c) ? 99 : 1, cur + k))
    const cards = x.cards.filter(e => e.name !== c.name); if (n) cards.push({ name: c.name, n })
    return { ...x, cards }
  })
  const canCmd = (c: CardDef) => d.fmt === 'pdh' ? c.pdhCmd : (c.canCmd || /Background/.test(c.typeLine))
  const setCmd = (c: CardDef) => upd(x => {
    const partner = (z: CardDef) => /^(Partner|Friends forever)/m.test(z.oracle) || /Choose a Background/.test(z.oracle) || /Background/.test(z.typeLine)
    const keep = x.cmds.length === 1 && partner(findCard(x.cmds[0])!) && partner(c) ? x.cmds : []
    return { ...x, cmds: [...keep, c.name].slice(-2), cards: x.cards.filter(e => e.name !== c.name) }
  })
  const results = useMemo(() => {
    const k = q.trim().toLowerCase()
    const tf = type ? TYPES.find(t => t[0] === type)![1] : null
    const out = CARDS.filter(c =>
      (d.fmt === 'pdh' ? c.pdh || /^Basic/.test(c.typeLine) : c.legal) &&
      (!inIdentity || !cmds.length || c.ci.every(x => ci.has(x))) &&
      (!onlySim || c.sim === 0) && (!tf || tf(c)) &&
      (!k || c.name.toLowerCase().includes(k) || c.typeLine.toLowerCase().includes(k) || c.oracle.toLowerCase().includes(k)))
    out.sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => cmc(a) - cmc(b) || a.name.localeCompare(b.name))
    return out
  }, [q, type, inIdentity, onlySim, sort, d.fmt, d.cmds.join()])
  const total = CARDS.filter(c => d.fmt === 'pdh' ? c.pdh : c.legal).length
  const deckCards = d.cards.map(e => ({ c: findCard(e.name)!, n: e.n })).filter(e => e.c)
  const curve = Array.from({ length: 8 }, (_, k) => deckCards.filter(e => e.c.type !== 'land' && (k === 7 ? cmc(e.c) >= 7 : cmc(e.c) === k)).reduce((a, e) => a + e.n, 0))
  const cmax = Math.max(1, ...curve)
  const issues = cmdLegalIssues({ fmt: d.fmt }, cmds, deckCards.map(e => ({ card: e.c, n: e.n })))
  const save = async () => { setSaving('saving'); await onSave(d); setDirty(false); setSaving('saved') }
  const fill = () => {
    if (!cmds[0]) return
    const gen = genDeck(cmds[0], d.fmt)
    upd(x => {
      const cards = x.cards.map(e => ({ ...e })); let n = deckCount(x)
      for (const e of gen) { if (n >= 100) break; if (d.cmds.includes(e.card.name)) continue; const cur = cards.find(z => z.name === e.card.name); const add = Math.min(e.n - (cur?.n || 0), 100 - n); if (add <= 0) continue; if (cur) cur.n += add; else cards.push({ name: e.card.name, n: add }); n += add }
      return { ...x, cards }
    })
  }
  const doImport = () => {
    const r = parseList(listText)
    upd(x => ({ ...x, cards: r.cards, cmds: r.cmds.length ? r.cmds : x.cmds }))
    setMsg(`${r.cards.reduce((a, e) => a + e.n, 0)} carte importate${r.cmds.length ? `, comandante ${r.cmds.join(' + ')}` : ''}${r.missing.length ? `. Non trovate: ${r.missing.join(', ')}` : ''}`)
    setImportOpen(false)
  }
  const groups = TYPES.map(([label, f]) => ({ label, items: deckCards.filter(e => f(e.c) && !TYPES.slice(0, TYPES.findIndex(t => t[0] === label)).some(t => t[1](e.c))) })).filter(g => g.items.length)
  const n = deckCount(d)
  if (preview) return <DeckView deck={d} images={images} mine onBack={() => setPreview(false)} backLabel="Torna alla modifica" onEdit={() => setPreview(false)} />
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="grid h-9 w-9 place-items-center rounded-md border border-white/10 text-stone-300 hover:bg-white/5" aria-label="Indietro"><ArrowLeft className="h-4 w-4" /></button>
        {editName ? <input autoFocus value={d.name} onChange={e => upd(x => ({ ...x, name: e.target.value }))} onBlur={() => setEditName(false)} onKeyDown={e => e.key === 'Enter' && setEditName(false)} className="font-display h-10 rounded-md border border-[#C89B3C] bg-[#0D0F12] px-2 text-[22px] font-bold text-stone-50" />
          : <button type="button" onClick={() => setEditName(true)} className="font-display flex items-center gap-2 text-[24px] font-bold text-stone-50"><Pencil className="h-4 w-4 text-stone-500" />{d.name}</button>}
        <div className="flex gap-1 rounded-lg border border-white/10 p-1">
          {(['edh', 'pdh'] as Fmt[]).map(f => <button key={f} type="button" onClick={() => upd(x => ({ ...x, fmt: f }))} className={`h-8 rounded-md px-3 text-[13px] ${d.fmt === f ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-300'}`}>{FMT[f].name}</button>)}
        </div>
        <div className="relative ml-auto flex items-center gap-2">
          {msg && <span className="max-w-[360px] truncate text-[12.5px] text-stone-400" title={msg}>{msg}</span>}
          <button type="button" className={btnLine} onClick={() => { setPreview(true); window.scrollTo(0, 0) }}><Eye className="h-4 w-4" />Anteprima</button>
          <button type="button" className={btnGold} onClick={save} disabled={saving === 'saving'}>{saving === 'saved' && !dirty ? <><Check className="h-4 w-4" />Salvato</> : <>{saving === 'saving' ? 'Salvo…' : 'Salva'}</>}</button>
          <button type="button" className="grid h-9 w-9 place-items-center rounded-md border border-white/10 text-stone-300 hover:bg-white/5" onClick={() => setMenu(m => !m)} aria-label="Altre azioni"><MoreVertical className="h-4 w-4" /></button>
          {menu && <div className="absolute right-0 top-11 z-40 w-56 rounded-lg border border-[#C89B3C]/40 bg-[#181B20] p-1 shadow-2xl" onMouseLeave={() => setMenu(false)}>
            {[['Importa lista', () => setImportOpen(true), Upload], ['Copia lista', async () => { try { await navigator.clipboard.writeText(deckToText(d)); setMsg('Lista copiata') } catch { setMsg('Copia non consentita') } }, Copy],
              ['Completa dal comandante', fill, Wand2], ['Duplica', () => { upd(x => ({ ...x, id: newId(), name: x.name + ' (copia)' })) }, Copy], ['Elimina mazzo', () => onDelete(d), Trash2]].map(([l, f, I]) => {
              const Ic = I as typeof Copy
              return <button key={l as string} type="button" onClick={() => { (f as () => void)(); setMenu(false) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13.5px] text-stone-200 hover:bg-white/5"><Ic className="h-4 w-4 text-stone-400" />{l as string}</button>
            })}
          </div>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* card browser */}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-500" />
              <input value={q} onChange={e => { setQ(e.target.value); setLimit(60) }} placeholder="Nome, tipo o testo (inglese)…" className="h-10 w-full rounded-lg border border-white/10 bg-[#181B20] pl-9 pr-24 text-[15px] text-stone-100 outline-none focus:border-[#C89B3C]" />
              <span className="absolute right-3 top-2.5 text-[12.5px] tabular-nums text-stone-500">{results.length.toLocaleString('it-IT')} / {total.toLocaleString('it-IT')}</span></div>
            <select value={sort} onChange={e => setSort(e.target.value as 'name' | 'cmc')} className="h-10 rounded-lg border border-white/10 bg-[#181B20] px-2 text-[13.5px] text-stone-200"><option value="name">Nome</option><option value="cmc">Costo</option></select>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[12.5px]">
            {TYPES.map(([l]) => <button key={l} type="button" onClick={() => { setType(t => t === l ? null : l); setLimit(60) }} className={`rounded-md border px-2 py-1 ${type === l ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-stone-100' : 'border-white/10 text-stone-400'}`}>{l}</button>)}
            <span className="mx-1 w-px bg-white/10" />
            <button type="button" onClick={() => setInIdentity(v => !v)} disabled={!cmds.length} className={`rounded-md border px-2 py-1 disabled:opacity-40 ${inIdentity && cmds.length ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-stone-100' : 'border-white/10 text-stone-400'}`}>Solo identità del comandante</button>
            <button type="button" onClick={() => setOnlySim(v => !v)} className={`rounded-md border px-2 py-1 ${onlySim ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-stone-100' : 'border-white/10 text-stone-400'}`}>Solo carte simulate</button>
          </div>
          {!cmds.length && <p className="rounded-md border border-[#C89B3C]/30 bg-[#C89B3C]/5 px-3 py-2 text-[13px] text-stone-300"><Crown className="mr-1 inline h-4 w-4" style={{ color: GOLD }} />Scegli prima il comandante: cerca una {d.fmt === 'pdh' ? 'creatura non comune' : 'creatura leggendaria'} e premi la corona.</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-3">
            {results.slice(0, limit).map(c => {
              const k = count(c.name), isCmd = d.cmds.includes(c.name)
              return (
                <div key={c.id} className="flex flex-col items-center gap-1">
                  <CardTile name={c.name} size="lg" images={images} onClick={() => add(c, 1)} selected={k > 0 || isCmd} />
                  <div className="flex items-center gap-1">
                    {canCmd(c) && <button type="button" title="Imposta come comandante" onClick={() => setCmd(c)} className={`grid h-6 w-6 place-items-center rounded ${isCmd ? 'bg-[#C89B3C] text-[#0D0F12]' : 'text-stone-500 hover:text-[#C89B3C]'}`}><Crown className="h-3.5 w-3.5" /></button>}
                    <button type="button" onClick={() => add(c, -1)} disabled={!k} className="grid h-6 w-6 place-items-center rounded text-stone-400 hover:text-stone-100 disabled:opacity-30" aria-label="Togli"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="min-w-[2.6em] text-center text-[12px] tabular-nums text-stone-300">{k}/{unlimited(c) ? '∞' : 1}</span>
                    <button type="button" onClick={() => add(c, 1)} disabled={!unlimited(c) && k >= 1} className="grid h-6 w-6 place-items-center rounded text-stone-400 hover:text-stone-100 disabled:opacity-30" aria-label="Aggiungi"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              )
            })}
          </div>
          {results.length > limit && <button type="button" className={btnLine + ' self-center'} onClick={() => setLimit(l => l + 120)}>Mostra altre {Math.min(120, results.length - limit)}</button>}
        </div>

        {/* deck panel */}
        <aside className={`${panel} flex h-fit flex-col gap-3 p-3 lg:sticky lg:top-3`}>
          <div className="flex items-baseline gap-3 text-[13px] text-stone-400">
            <span><b className={`font-display text-[22px] tabular-nums ${n === 100 ? 'text-emerald-300' : 'text-stone-50'}`}>{n}</b>/100 carte</span>
            <span>Comandante {cmds.length}/{cmds.length === 2 ? 2 : 1}</span>
            <span className="ml-auto"><Identity ci={[...ci] as Color[]} size={13} /></span>
          </div>
          <div>
            <div className="mb-1 text-[12px] text-stone-500">Curva di mana</div>
            <div className="flex h-20 items-end gap-1">
              {curve.map((v, k) => <div key={k} className="flex flex-1 flex-col items-center gap-0.5">
                <span className="text-[10.5px] tabular-nums text-stone-400">{v || ''}</span>
                <div className="w-full rounded-t-sm" style={{ height: (v / cmax) * 52 + 2, background: GOLD, opacity: v ? 0.85 : 0.2 }} />
                <span className="text-[10.5px] text-stone-500">{k === 7 ? '7+' : k}</span></div>)}
            </div>
          </div>
          <div className={`rounded-md border px-2.5 py-2 text-[12.5px] ${issues.length ? 'border-red-500/40 bg-red-950/30 text-red-200' : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'}`}>
            {issues.length ? <><b>Non ancora legale in {FMT[d.fmt].name}</b><ul className="mt-1 flex flex-col gap-0.5">{issues.map(x => <li key={x}>· {x}</li>)}</ul></> : <b>Legale in {FMT[d.fmt].name}</b>}
          </div>
          <div className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1 text-[13px]">
            {cmds.length > 0 && <div><div className="mb-0.5 text-[11.5px] font-semibold" style={{ color: GOLD }}>Comandante</div>
              {cmds.map(c => <div key={c.name} className="flex items-center gap-1.5 py-0.5" title={c.oracle}><Crown className="h-3.5 w-3.5" style={{ color: GOLD }} /><span className="min-w-0 flex-1 truncate text-stone-100">{c.name}</span><Cost c={c} size={11} />
                <button type="button" onClick={() => upd(x => ({ ...x, cmds: x.cmds.filter(z => z !== c.name) }))} className="text-stone-500 hover:text-stone-200" aria-label="Rimuovi comandante"><X className="h-3.5 w-3.5" /></button></div>)}</div>}
            {groups.map(g => <div key={g.label}><div className="mb-0.5 text-[11.5px] font-semibold text-stone-500">{g.label} ({g.items.reduce((a, e) => a + e.n, 0)})</div>
              {g.items.sort((a, b) => cmc(a.c) - cmc(b.c) || a.c.name.localeCompare(b.c.name)).map(e => (
                <div key={e.c.name} className="group flex items-center gap-1.5 py-0.5" title={e.c.oracle}>
                  <span className="w-5 text-right tabular-nums text-stone-400">{e.n}</span>
                  <span className="min-w-0 flex-1 truncate text-stone-200">{e.c.name}</span>
                  {e.c.sim > 0 && <span className={`h-1.5 w-1.5 rounded-full ${e.c.sim === 1 ? 'bg-amber-300' : 'bg-stone-500'}`} />}
                  <Cost c={e.c} size={11} />
                  <button type="button" onClick={() => add(e.c, -1)} className="text-stone-500 opacity-60 hover:text-stone-100 group-hover:opacity-100" aria-label="Togli"><Minus className="h-3.5 w-3.5" /></button>
                  {unlimited(e.c) && <button type="button" onClick={() => add(e.c, 1)} className="text-stone-500 opacity-60 hover:text-stone-100 group-hover:opacity-100" aria-label="Aggiungi"><Plus className="h-3.5 w-3.5" /></button>}
                </div>))}</div>)}
            {!deckCards.length && !cmds.length && <p className="py-4 text-center text-stone-500">Nessuna carta. Scegli le carte dall'elenco a sinistra o importa una lista.</p>}
          </div>
          {dirty && <p className="text-[12px] text-amber-200">Modifiche non salvate.</p>}
        </aside>
      </div>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title={<span className="font-display text-[19px] font-bold">Importa lista</span>}>
        <textarea value={listText} onChange={e => setListText(e.target.value)} rows={12} placeholder={'Commander\n1 Glissa, the Traitor\n\nDeck\n1 Sol Ring (C21) 263\n1 Llanowar Elves\n...'}
          className="rounded-md border border-white/10 bg-[#0D0F12] p-2.5 font-mono text-[13.5px] text-stone-100 outline-none focus:border-[#C89B3C]" />
        <p className="text-[12.5px] text-stone-500">Formato Moxfield, Archidekt o MTG Arena. La lista sostituisce le carte del mazzo; i codici di set e il sideboard vengono ignorati.</p>
        <div className="flex justify-end"><button type="button" className={btnGold} onClick={doImport}>Importa</button></div>
      </Modal>
    </div>
  )
}

/* ---------- starter decks ---------- */
export function buildStarters(pdhCmds: string[]): Deck[] {
  const mk = (fmt: Fmt, name: string): Deck | null => {
    const c = findCard(name); if (!c) return null
    return { id: `starter-${fmt}-${c.name}`, name: c.name.split(',')[0] + (fmt === 'pdh' ? ' · PDH' : ''), fmt, cmds: [c.name], cards: genDeck(c, fmt).filter(e => e.card.name !== c.name).map(e => ({ name: e.card.name, n: e.n })), updated: 0, starter: true }
  }
  const edh = ['Glissa, the Traitor', 'Rorix Bladewing', 'Brago, King Eternal', 'Zurgo Helmsmasher', 'Krenko, Mob Boss', 'Edgar Markov', 'Atraxa, Praetors\' Voice', 'Lathril, Blade of the Elves']
  return [...edh.map(n => mk('edh', n)), ...pdhCmds.map(n => mk('pdh', n))].filter(Boolean) as Deck[]
}
export { Bot, SEATC }
