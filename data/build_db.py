"""Build the runtime card DB (public/cards.js) from the Scryfall dump (mtg-cards.json)."""
import json, re, sys
src = json.load(open(sys.argv[1]))
pdh = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {'legal': [], 'cmd': []}
PDH_LEGAL, PDH_CMD = set(pdh['legal']), set(pdh['cmd'])
KW = ['flying','reach','first strike','double strike','deathtouch','trample','lifelink','haste','vigilance']
NUM = {'a':1,'an':1,'one':1,'two':2,'three':3,'four':4,'five':5,'six':6,'seven':7,'eight':8,'nine':9,'ten':10}
def num(s): return int(s) if s.isdigit() else NUM.get(s.lower())

MANA_AB = re.compile(r"\{T\}: Add (?:\{[WUBRGC]\}|one mana of any color)(?: or \{[WUBRGC]\})*\.|\{T\}: Add \{[WUBRGC]\}, \{[WUBRGC]\}, or \{[WUBRGC]\}\.")
def strip_reminder(t): return re.sub(r'\s*\([^)]*\)', '', t).strip()

def kw_lines(lines):
    """return (mask, rest_lines) where keyword-only lines are consumed"""
    mask = 0; rest = []
    for ln in lines:
        parts = [p.strip().lower() for p in ln.split(',')]
        if parts and all(p in KW for p in parts):
            for p in parts: mask |= 1 << KW.index(p)
        else: rest.append(ln)
    return mask, rest

EFFECTS = [
    (r"^[^.]* deals (\w+) damage to any target\.$", 'damage', 'any'),
    (r"^[^.]* deals (\w+) damage to target creature\.$", 'damage', 'creature'),
    (r"^[^.]* deals (\w+) damage to target creature or planeswalker\.$", 'damage', 'creature'),
    (r"^[^.]* deals (\w+) damage to target (?:player|opponent)(?: or planeswalker)?\.$", 'damage', 'opp'),
    (r"^[^.]* deals (\w+) damage to each opponent\.$", 'damage', 'opp'),
    (r"^Destroy target creature\.(?: It can't be regenerated\.)?$", 'destroy', 'creature'),
    (r"^Destroy target (?:nonblack |nonartifact |non-Vampire |tapped )?creature\.(?: It can't be regenerated\.)?$", 'destroy', 'creature'),
    (r"^Destroy target attacking creature\.$", 'destroy', 'attacker'),
    (r"^Exile target creature\.$", 'destroy', 'creature'),
    (r"^Target creature gets \+(\w+)/\+\1 until end of turn\.$", 'pump', 'own'),
    (r"^You gain (\w+) life\.$", 'gain', 'none'),
    (r"^Draw (\w+) cards?\.$", 'draw', 'none'),
]
PARTIAL = [  # main effect found inside longer text
    (r"deals (\w+) damage to any target", 'damage', 'any'),
    (r"deals (\w+) damage to target creature", 'damage', 'creature'),
    (r"deals (\w+) damage to target (?:player|opponent)", 'damage', 'opp'),
    (r"^Destroy target (?:\w+ )?creature", 'destroy', 'creature'),
    (r"^Exile target (?:\w+ )?creature", 'destroy', 'creature'),
    (r"Destroy target attacking creature", 'destroy', 'attacker'),
    (r"Target creature gets \+(\w+)/\+\w+ until end of turn", 'pump', 'own'),
    (r"Draw (\w+) cards?", 'draw', 'none'),
    (r"You gain (\w+) life", 'gain', 'none'),
]
def parse_spell(text):
    t = strip_reminder(text).replace('\n', ' ').strip()
    for rx, kind, tgt in EFFECTS:
        m = re.match(rx, t)
        if m:
            amt = num(m.group(1)) if m.groups() else 0
            if m.groups() and amt is None: continue
            return [kind, amt or 0, tgt], 0
    for rx, kind, tgt in PARTIAL:
        m = re.search(rx, t)
        if m:
            amt = num(m.group(1)) if m.groups() else 0
            if m.groups() and amt is None: continue
            return [kind, amt or 0, tgt], 1
    return None, 2

out = []; stats = {0: 0, 1: 0, 2: 0}
for (name, cost, tl, text, p, t, kws, ci, legal, prod, layout) in src['cards']:
    front_tl = tl.split(' // ')[0]
    ttype = ('creature' if 'Creature' in front_tl else 'land' if 'Land' in front_tl else
             'instant' if 'Instant' in front_tl else 'sorcery' if 'Sorcery' in front_tl else 'other')
    lines = [strip_reminder(l) for l in (text or '').split('\n')]
    lines = [l for l in lines if l]
    mask = 0; eff = None; sim = 2
    if ttype == 'creature':
        mask, rest = kw_lines(lines)
        rest = [l for l in rest if not MANA_AB.fullmatch(l)]
        try: P, T = int(p), int(t)
        except (TypeError, ValueError): P, T = 0, 1; rest.append('*')
        sim = 0 if not rest else 1
    elif ttype in ('instant', 'sorcery'):
        eff, sim = parse_spell(text or '')
        P = T = None
    elif ttype == 'land':
        P = T = None
        basic = front_tl.startswith('Basic')
        sim = 0 if basic or (prod and all(MANA_AB.fullmatch(l) for l in lines)) else 1
        if not prod: sim = 2
    else:
        P = T = None
        if prod and lines and all(MANA_AB.fullmatch(l) for l in lines): sim = 0
    stats[sim] += 1
    can_cmd = 1 if legal and (('Legendary' in front_tl and 'Creature' in front_tl) or 'can be your commander' in (text or '')) else 0
    flags = (1 if legal else 0) | (2 if can_cmd else 0) | (4 if name in PDH_LEGAL else 0) | (8 if name in PDH_CMD and ('Creature' in front_tl or 'Background' in front_tl) else 0)
    out.append([name, cost.split(' // ')[0], ttype[0], P, T, mask, eff, ci, flags, prod or '', sim, tl, text])
meta = {'source': 'Scryfall', 'fetched': src.get('fetched'), 'count': len(out)}
js = 'window.MTG_DB=' + json.dumps({'meta': meta, 'cards': out}, ensure_ascii=False, separators=(',', ':')) + ';window.dispatchEvent(new Event("mtgdb"));'
open(sys.argv[2], 'w', encoding='utf-8').write(js)
print(len(out), stats, round(len(js) / 1e6, 2), 'MB')
