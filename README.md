# WizBattler

Simulatore di partite in stile Magic: The Gathering per testare i mazzi giocando contro un bot (ispirato a Choombattler).

- `index.html`: l'app completa in un solo file, si apre direttamente nel browser.
- `cards.js`: database di tutte le carte di Magic (33.451, da Scryfall, 13/12/2026), da tenere accanto a `index.html`.
- `data/build_db.py`: rigenera `cards.js` da un export Scryfall.
- `src/`: sorgenti React + TypeScript (`table.ts` tavolo e bot a regole, `search.ts` Bot maestro, `cards.ts` carte e archetipi, `App.tsx` interfaccia).

Funzioni: partite contro il bot con mulligan London, fasi saltate quando non c'è niente da decidere, profili del bot (aggressivo, bilanciato, difensivo), formato Commander (zona di comando, tassa, 21 danni da comandante), registro delle partite per matchup, simulazioni bot contro bot con statistiche per carta.

## Avversari

Goldfish (gioca solo le terre), facile e intermedio (regole semplici), esperto (`search.ts`). A ogni decisione l'esperto immagina centinaia di seguiti della partita con mani avversarie plausibili, ricavate dal comandante e dalle carte già viste, e sceglie la mossa che regge meglio. Ci mette al massimo 0,9 secondi, in un thread separato. Mani e grimori altrui vengono tolti prima della ricerca. Lo schema di ricerca viene da un progetto MIT, vedi `THIRD_PARTY.md`.

## Effetti delle carte

- Parole chiave, per tutte le carte: lette dal testo in `cards.ts`, applicate in `table.ts`.
- Magie semplici (distruggi, danni, pesca, vita, potenziamento) e terre che entrano tappate: automatiche per tutte le carte.
- Testo completo: carte con una voce in `SCRIPTS` (`effects.ts`). Per ora i comandanti dei precostruiti e il mazzo vampiri di Edgar Markov.
- Non c'è la pila: gli inneschi si risolvono nell'ordine in cui avvengono e non si può rispondere. Convocazione e follia non sono automatiche.

Controlli: `npm run test:effects` e `npm run test:bot`.

Simboli di mana: font Mana di Andrew Gioia (SIL OFL 1.1). Progetto non ufficiale, non affiliato a Wizards of the Coast.

Ricostruire `index.html` dopo aver modificato `src/`: `npm install`, poi `npm run build` (Vite compila in `tools/dist`, `tools/splice.py` inserisce JS e CSS nell'`index.html` della radice lasciando font e caricamento di `cards.js` com'erano).
