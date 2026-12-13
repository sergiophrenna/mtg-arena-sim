import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowUp, Check, ChevronDown, Copy, Crown, Download, Minus, Pencil, Play, Plus, Images, Loader2 } from 'lucide-react'
import { type CardDef, type Color, COLORS, cmc, findCard } from './cards'
import { FMT, cmdLegalIssues } from './table'
import { type Deck, deckCount, deckIdentity, deckToText } from './decks'
import { Cost, Pip, GOLD, imgUrl, retryImg, Modal } from './App'

/* Full-page visual view of a deck, in the spirit of ChoomBattler's deck page. */
const chamfer = (n = 10) => ({ clipPath: `polygon(0 0, calc(100% - ${n}px) 0, 100% ${n}px, 100% 100%, ${n}px 100%, 0 calc(100% - ${n}px))` })
const LETTER_BG: Record<string, [string, string]> = { W: ['#EFEDC2', '#2b2716'], U: ['#3E86E0', '#fff'], B: ['#4a4340', '#f1ece6'], R: ['#E0533F', '#fff'], G: ['#4FCB72', '#0d2414'], C: ['#8a8178', '#fff'] }
export const Letters = ({ ci }: { ci: string[] }) => <span className="flex gap-1">{(ci.length ? ci : ['C']).map(c => <span key={c} className="grid h-7 w-7 place-items-center text-[13px] font-bold" style={{ background: LETTER_BG[c][0], color: LETTER_BG[c][1], ...chamfer(6) }}>{c}</span>)}</span>

type Group = 'type' | 'color' | 'cost' | 'none'
type Sort = 'type' | 'cost' | 'name'
const TYPE_ORDER: [string, (c: CardDef) => boolean][] = [
  ['Creature', c => c.type === 'creature'], ['Planeswalker', c => /Planeswalker/.test(c.typeLine)], ['Istantanei', c => c.type === 'instant'], ['Stregonerie', c => c.type === 'sorcery'],
  ['Artefatti', c => /Artifact/.test(c.typeLine)], ['Incantesimi', c => /Enchantment/.test(c.typeLine)], ['Battaglie', c => /Battle/.test(c.typeLine)], ['Terre', c => c.type === 'land'], ['Altro', () => true],
]
const typeOf = (c: CardDef) => TYPE_ORDER.findIndex(([, f]) => f(c))
const COLOR_IT: Record<string, string> = { W: 'Bianco', U: 'Blu', B: 'Nero', R: 'Rosso', G: 'Verde', M: 'Multicolore', C: 'Incolore', L: 'Terre' }
const colorKey = (c: CardDef) => c.type === 'land' ? 'L' : c.ci.length > 1 ? 'M' : c.ci[0] || 'C'
const SIZES = [120, 140, 160, 180, 205, 235, 270]

type Print = { id: string; set: string; setName: string; num: string; year: string; img: string }
/* tutte le illustrazioni diverse di una carta, dalla più recente */
async function fetchPrints(name: string): Promise<Print[]> {
  const out: Print[] = []
  let url: string | null = `https://api.scryfall.com/cards/search?order=released&dir=desc&unique=art&include_extras=true&q=${encodeURIComponent(`!"${name}"`)}`
  for (let page = 0; url && page < 6; page++) {
    const r = await fetch(url); if (!r.ok) throw new Error(String(r.status))
    const j = await r.json() as { data: { id: string; set: string; set_name: string; collector_number: string; released_at: string; image_uris?: { small: string }; card_faces?: { image_uris?: { small: string } }[] }[]; has_more: boolean; next_page?: string }
    for (const p of j.data) { const img = p.image_uris?.small || p.card_faces?.[0]?.image_uris?.small; if (img) out.push({ id: p.id, set: p.set.toUpperCase(), setName: p.set_name, num: p.collector_number, year: p.released_at.slice(0, 4), img }) }
    url = j.has_more ? j.next_page || null : null
  }
  return out
}

function Versions({ name, current, onPick, onClose }: { name: string; current?: string; onPick: (id: string | null) => void; onClose: () => void }) {
  const [list, setList] = useState<Print[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { fetchPrints(name).then(setList).catch(() => setErr('Scryfall non risponde, riprova tra poco.')) }, [name])
  const cell = (on: boolean) => `flex flex-col gap-1 rounded-md p-1 text-left ${on ? 'bg-[#C89B3C]/20 ring-2 ring-[#C89B3C]' : 'hover:bg-white/5'}`
  return (
    <Modal open wide onClose={onClose} title={<div><div className="font-display text-[19px] font-bold text-stone-100">Cambia versione</div><div className="text-[13px] text-stone-400">{name}{list ? ` · ${list.length} illustrazioni` : ''}</div></div>}>
      {err && <p className="text-[14px] text-red-300">{err}</p>}
      {!list && !err && <p className="flex items-center gap-2 text-[14px] text-stone-400"><Loader2 className="h-4 w-4 animate-spin" />Cerco le versioni…</p>}
      {list && <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(146px, 1fr))' }}>
        <button type="button" onClick={() => onPick(null)} className={cell(!current)}>
          <img src={imgUrl(name, 'small', '')} alt="" loading="lazy" onError={e => retryImg(e, () => {})} className="w-full rounded-[4.5%/3.2%]" style={{ aspectRatio: '63 / 88' }} />
          <span className="text-[12px] font-semibold text-stone-200">Predefinita</span>
        </button>
        {list.map(p => <button key={p.id} type="button" onClick={() => onPick(p.id)} className={cell(current === p.id)} title={`${p.setName} #${p.num}`}>
          <img src={p.img} alt={`${name} ${p.set}`} loading="lazy" className="w-full rounded-[4.5%/3.2%]" style={{ aspectRatio: '63 / 88' }} />
          <span className="truncate text-[12px] text-stone-300"><b className="text-stone-100">{p.set}</b> #{p.num} · {p.year}</span>
        </button>)}
      </div>}
    </Modal>
  )
}

function Card({ c, n, w, images, big, art, onArt }: { c: CardDef; n: number; w: number; images: boolean; big?: boolean; art?: string; onArt?: (id: string | null) => void }) {
  const [ok, setOk] = useState(true)
  const [menu, setMenu] = useState(false)
  const [pick, setPick] = useState(false)
  return (
    <div className={`relative shrink-0 ${onArt ? 'cursor-pointer' : ''}`} style={{ width: w }} title={`${c.name}\n${c.typeLine}\n\n${c.oracle}`}
      onClick={() => onArt && setMenu(m => !m)} onMouseLeave={() => setMenu(false)}>
      <div className={`relative overflow-hidden rounded-[4.5%/3.2%] ${big ? 'shadow-[0_0_0_2px_#C89B3C,0_10px_30px_-10px_#C89B3C]' : 'shadow-lg shadow-black/50'}`} style={{ aspectRatio: '63 / 88' }}>
        {images && ok
          ? <img key={art || ''} src={imgUrl(c.name, w > 160 ? 'normal' : 'small', art)} alt={c.name} loading="lazy" onError={e => retryImg(e, setOk)} className="h-full w-full object-cover" />
          : <div className="flex h-full flex-col gap-1 border border-[#C89B3C]/40 bg-[#1d1f24] p-2">
              <div className="font-card text-[14px] font-bold leading-tight text-stone-100">{c.name}</div>
              <Cost c={c} size={13} />
              <div className="text-[11.5px] text-stone-400">{c.typeLine}</div>
              <div className="line-clamp-[8] text-[11px] leading-snug text-stone-300">{c.oracle}</div>
              {c.type === 'creature' && <div className="mt-auto self-end rounded bg-black/60 px-1.5 text-[13px] font-bold text-stone-100">{c.power}/{c.toughness}</div>}
            </div>}
      </div>
      {n > 1 && <span className="absolute bottom-2 left-2 bg-[#C89B3C] px-1.5 text-[13px] font-bold text-[#1a1408]" style={chamfer(4)}>×{n}</span>}
      {menu && onArt && <button type="button" onClick={e => { e.stopPropagation(); setMenu(false); setPick(true) }}
        className="absolute left-1/2 top-1/2 z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#C89B3C] px-3 py-2 text-[13px] font-semibold text-[#1a1408] shadow-lg shadow-black/60 hover:bg-[#d8ab4c]"><Images className="h-4 w-4" />Cambia versione</button>}
      {pick && onArt && <div onClick={e => e.stopPropagation()}><Versions name={c.name} current={art} onClose={() => setPick(false)} onPick={id => { setPick(false); setOk(true); onArt(id) }} /></div>}
      {big && <span className="absolute -top-2 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full bg-[#C89B3C] text-[#1a1408]"><Crown className="h-3.5 w-3.5" /></span>}
    </div>
  )
}

export function DeckView({ deck, images, mine, onBack, backLabel, onEdit, onPlay, onCopy, onArt }: {
  deck: Deck; images: boolean; mine: boolean; onBack: () => void; backLabel: string; onEdit?: () => void; onPlay?: () => void; onCopy?: () => void; onArt?: (name: string, id: string | null) => void
}) {
  const [tab, setTab] = useState<'cards' | 'stats'>('cards')
  const [group, setGroup] = useState<Group>('type')
  const [sort, setSort] = useState<Sort>('cost')
  const [asc, setAsc] = useState(true)
  const [size, setSize] = useState(2)
  const [exp, setExp] = useState(false)
  const [note, setNote] = useState('')
  const cmds = deck.cmds.map(n => findCard(n)).filter(Boolean) as CardDef[]
  const entries = useMemo(() => deck.cards.map(e => ({ c: findCard(e.name)!, n: e.n })).filter(e => e.c), [deck])
  const issues = cmdLegalIssues({ fmt: deck.fmt }, cmds, entries.map(e => ({ card: e.c, n: e.n })))
  const ci = deckIdentity(deck)
  const w = SIZES[size]

  const sorted = [...entries].sort((a, b) => {
    const v = sort === 'name' ? a.c.name.localeCompare(b.c.name) : sort === 'cost' ? cmc(a.c) - cmc(b.c) || a.c.name.localeCompare(b.c.name) : typeOf(a.c) - typeOf(b.c) || cmc(a.c) - cmc(b.c)
    return asc ? v : -v
  })
  const groups: [string, typeof entries][] = group === 'none' ? [['', sorted]]
    : group === 'type' ? TYPE_ORDER.map(([l], k) => [l, sorted.filter(e => typeOf(e.c) === k)] as [string, typeof entries])
    : group === 'cost' ? [0, 1, 2, 3, 4, 5, 6, 7].map(k => [k === 7 ? 'Costo 7+' : `Costo ${k}`, sorted.filter(e => e.c.type !== 'land' && Math.min(7, cmc(e.c)) === k)] as [string, typeof entries]).concat([['Terre', sorted.filter(e => e.c.type === 'land')]])
    : ['W', 'U', 'B', 'R', 'G', 'M', 'C', 'L'].map(k => [COLOR_IT[k], sorted.filter(e => colorKey(e.c) === k)] as [string, typeof entries])
  const counts = TYPE_ORDER.map(([l], k) => [l, entries.filter(e => typeOf(e.c) === k).reduce((a, e) => a + e.n, 0)] as const).filter(([, n]) => n)
  const curve = Array.from({ length: 8 }, (_, k) => entries.filter(e => e.c.type !== 'land' && Math.min(7, cmc(e.c)) === k).reduce((a, e) => a + e.n, 0))
  const cmax = Math.max(1, ...curve)
  const pips = COLORS.map(c => entries.reduce((a, e) => a + e.n * ((e.c.cost as unknown as Record<string, number>)[c] || 0), 0))
  const sources = COLORS.map(c => entries.filter(e => e.c.type === 'land' && e.c.produces?.includes(c)).reduce((a, e) => a + e.n, 0))
  const avg = (() => { const nl = entries.filter(e => e.c.type !== 'land'); const t = nl.reduce((a, e) => a + e.n, 0); return t ? nl.reduce((a, e) => a + cmc(e.c) * e.n, 0) / t : 0 })()

  const seg = (on: boolean) => `px-3 py-1.5 text-[15px] font-semibold ${on ? 'bg-[#C89B3C]/15 text-[#E6C677]' : 'text-stone-400 hover:text-stone-100'}`
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([deckToText(deck)], { type: 'text/plain' })); a.download = `${deck.name}.txt`; a.click(); setExp(false) }

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-8 sm:px-8">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-2 text-[16px] text-stone-400 hover:text-stone-100"><ArrowLeft className="h-4 w-4" />{backLabel}</button>
      <div className="flex flex-wrap items-end gap-4 border-b border-white/10 pb-5">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(32px,5vw,58px)] font-bold uppercase leading-[0.95] tracking-tight text-stone-50">{deck.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[17px] text-stone-400">
            <span className="tabular-nums">{deckCount(deck)} carte</span><span>·</span><span>{FMT[deck.fmt].name}</span>
            {mine && <><span>·</span><span>v{deck.v || 1}</span></>}
            <span>·</span>
            {issues.length ? <span className="text-red-300" title={issues.join('\n')}>Non legale</span> : <span className="text-emerald-400">Legale</span>}
            <Letters ci={ci} />
          </div>
          <div className="mt-4 flex h-1 w-24"><span className="flex-1 bg-[#E0533F]" /><span className="flex-1 bg-[#C89B3C]" /><span className="flex-1 bg-[#4FCB72]" /></div>
        </div>
        <div className="relative ml-auto flex items-center gap-2">
          <button type="button" onClick={() => setExp(x => !x)} className="inline-flex h-11 items-center gap-2 border border-white/15 bg-white/[0.03] px-4 text-[16px] font-semibold text-stone-100 hover:bg-white/[0.07]" style={chamfer(8)}><Download className="h-4 w-4" />Esporta<ChevronDown className="h-4 w-4" /></button>
          {exp && <div className="absolute right-0 top-12 z-30 w-52 border border-white/10 bg-[#1c1f25] py-1 text-[14px] shadow-xl" onMouseLeave={() => setExp(false)}>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-stone-200 hover:bg-white/5" onClick={async () => { try { await navigator.clipboard.writeText(deckToText(deck)); setNote('Lista copiata') } catch { setNote('Copia non consentita') } setExp(false) }}><Copy className="h-4 w-4 text-stone-400" />Copia lista</button>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-stone-200 hover:bg-white/5" onClick={download}><Download className="h-4 w-4 text-stone-400" />Scarica .txt</button>
          </div>}
          {onPlay && <button type="button" onClick={onPlay} className="inline-flex h-11 items-center gap-2 border border-[#C89B3C]/60 bg-[#C89B3C]/10 px-4 text-[16px] font-semibold text-[#E6C677] hover:bg-[#C89B3C]/20" style={chamfer(8)}><Play className="h-4 w-4" />Gioca</button>}
          {onEdit && <button type="button" onClick={onEdit} className="inline-flex h-11 items-center gap-2 bg-[#C89B3C] px-5 text-[16px] font-semibold text-[#1a1408] hover:bg-[#d8ab4c]" style={chamfer(8)}><Pencil className="h-4 w-4" />Modifica</button>}
          {onCopy && <button type="button" onClick={onCopy} className="inline-flex h-11 items-center gap-2 bg-[#C89B3C] px-5 text-[16px] font-semibold text-[#1a1408] hover:bg-[#d8ab4c]" style={chamfer(8)}><Copy className="h-4 w-4" />Copia e modifica</button>}
        </div>
        {note && <div className="w-full text-right text-[13px] text-stone-400"><Check className="mr-1 inline h-3.5 w-3.5" />{note}</div>}
      </div>

      <div className="flex gap-2 border-b border-white/10">
        {([['cards', 'Carte'], ['stats', 'Statistiche']] as const).map(([k, l]) =>
          <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2.5 text-[17px] font-semibold ${tab === k ? 'border-[#C89B3C] bg-[#C89B3C]/10 text-[#E6C677]' : 'border-transparent text-stone-400 hover:text-stone-200'}`}>{l}</button>)}
      </div>

      {tab === 'cards' ? <>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-1"><span className="mr-2 text-[15px] text-stone-500">Raggruppa per</span>
            {([['color', 'Colore'], ['type', 'Tipo'], ['cost', 'Costo'], ['none', 'Niente']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setGroup(k)} className={seg(group === k)}>{l}</button>)}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="h-10 border border-white/15 bg-[#181B20] px-3 text-[15px] text-stone-100 outline-none">
              <option value="type">Ordina: tipo</option><option value="cost">Ordina: costo</option><option value="name">Ordina: nome</option>
            </select>
            <button type="button" aria-label="Inverti ordine" onClick={() => setAsc(x => !x)} className="grid h-10 w-10 place-items-center border border-white/15 text-stone-300 hover:bg-white/5"><ArrowUp className={`h-4 w-4 transition-transform ${asc ? '' : 'rotate-180'}`} /></button>
            <span className="ml-3 text-[15px] text-stone-500">Dimensione</span>
            <div className="flex h-10 items-center gap-2 border border-white/15 px-2">
              <button type="button" aria-label="Più piccole" onClick={() => setSize(s => Math.max(0, s - 1))} className="text-stone-300"><Minus className="h-4 w-4" /></button>
              <div className="flex items-center gap-2">{SIZES.map((_, k) => <button key={k} type="button" aria-label={`Dimensione ${k + 1}`} onClick={() => setSize(k)} className={`w-1 rounded-full ${k === size ? 'h-5 bg-[#C89B3C]' : 'h-2.5 bg-stone-600'}`} />)}</div>
              <button type="button" aria-label="Più grandi" onClick={() => setSize(s => Math.min(SIZES.length - 1, s + 1))} className="text-stone-300"><Plus className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[17px] text-stone-400">{counts.map(([l, n]) => <span key={l}><b className="tabular-nums text-stone-100">{n}</b> {l}</span>)}</div>

        {cmds.length > 0 && <section className="flex flex-col gap-3">
          <h2 className="font-display text-[22px] font-bold text-stone-100">{cmds.length > 1 ? 'Comandanti' : 'Comandante'} <span className="text-stone-500">{cmds.length}</span></h2>
          <div className="flex flex-wrap gap-4 pt-2">{cmds.map(c => <Card key={c.name} c={c} n={1} w={Math.round(w * 1.3)} images={images} big art={deck.art?.[c.name]} onArt={onArt && images ? id => onArt(c.name, id) : undefined} />)}</div>
        </section>}
        {groups.filter(([, l]) => l.length).map(([label, list]) => (
          <section key={label || 'all'} className="flex flex-col gap-3 border-t border-white/10 pt-4">
            {label && <h2 className="font-display text-[20px] font-bold text-stone-100">{label} <span className="tabular-nums text-stone-500">{list.reduce((a, e) => a + e.n, 0)}</span></h2>}
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${w}px, 1fr))` }}>
              {list.map(e => <div key={e.c.name} className="flex justify-center"><Card c={e.c} n={e.n} w={w} images={images} art={deck.art?.[e.c.name]} onArt={onArt && images ? id => onArt(e.c.name, id) : undefined} /></div>)}
            </div>
          </section>
        ))}
        {!entries.length && <p className="text-[15px] text-stone-400">Il mazzo è vuoto.</p>}
      </> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="border border-white/10 bg-[#15171b] p-5">
            <div className="mb-1 flex items-baseline gap-2"><h3 className="font-display text-[20px] font-bold text-stone-100">Curva di mana</h3><span className="text-[14px] text-stone-500">costo medio {avg.toFixed(2)} senza terre</span></div>
            <div className="flex h-48 items-end gap-2 pt-4">
              {curve.map((v, k) => <div key={k} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[14px] tabular-nums text-stone-300">{v || ''}</span>
                <div className="w-full" style={{ height: (v / cmax) * 140 + 2, background: GOLD, opacity: v ? 0.9 : 0.2 }} />
                <span className="text-[14px] text-stone-500">{k === 7 ? '7+' : k}</span></div>)}
            </div>
          </div>
          <div className="border border-white/10 bg-[#15171b] p-5">
            <h3 className="font-display mb-3 text-[20px] font-bold text-stone-100">Colori</h3>
            <table className="w-full text-[15px]"><thead><tr className="text-left text-stone-500"><th className="pb-2 font-normal" /><th className="pb-2 font-normal">Simboli nei costi</th><th className="pb-2 font-normal">Terre che lo producono</th></tr></thead>
              <tbody>{COLORS.map((c, k) => (pips[k] || sources[k]) ? <tr key={c} className="border-t border-white/5"><td className="py-2"><Pip c={c as Color} size={18} /></td><td className="tabular-nums text-stone-200">{pips[k]}</td><td className="tabular-nums text-stone-200">{sources[k]}</td></tr> : null)}</tbody></table>
          </div>
          <div className={`border p-5 lg:col-span-2 ${issues.length ? 'border-red-500/40 bg-red-950/20 text-red-200' : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'}`}>
            <b className="text-[16px]">{issues.length ? `Non ancora legale in ${FMT[deck.fmt].name}` : `Legale in ${FMT[deck.fmt].name}`}</b>
            {issues.length > 0 && <ul className="mt-2 flex flex-col gap-1 text-[15px]">{issues.map(x => <li key={x}>· {x}</li>)}</ul>}
          </div>
        </div>
      )}
    </div>
  )
}
