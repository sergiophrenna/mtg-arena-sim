# WizBattler

Simulatore di partite in stile Magic: The Gathering per testare i mazzi giocando contro un bot (ispirato a Choombattler).

- `index.html`: l'app completa in un solo file, si apre direttamente nel browser.
- `cards.js`: database di tutte le carte di Magic (33.451, da Scryfall, 13/12/2026), da tenere accanto a `index.html`.
- `data/build_db.py`: rigenera `cards.js` da un export Scryfall.
- `src/`: sorgenti React + TypeScript (`table.ts` tavolo e bot a regole, `search.ts` Bot maestro, `cards.ts` carte e archetipi, `App.tsx` interfaccia).

Funzioni: partite contro il bot con mulligan London, fasi saltate quando non c'è niente da decidere, profili del bot (aggressivo, bilanciato, difensivo), formato Commander (zona di comando, tassa, 21 danni da comandante), registro delle partite per matchup, simulazioni bot contro bot con statistiche per carta.

## Avversari

Goldfish (gioca solo le terre), facile e intermedio (regole semplici), esperto (`search.ts`). A ogni decisione l'esperto immagina centinaia di seguiti della partita con mani avversarie plausibili, ricavate dal comandante e dalle carte già viste, e sceglie la mossa che regge meglio. Ci mette al massimo 0,9 secondi, in un thread separato. Mani e grimori altrui vengono tolti prima della ricerca. Lo schema di ricerca viene da un progetto MIT, vedi `THIRD_PARTY.md`.

## Partita

Barra spaziatrice: il pulsante principale (fine turno, attacca, non bloccare, passa). Invio: fase successiva. Mantenimento e pescata scorrono da soli. Il bot gioca una mossa alla volta; il cursore in alto ne regola la velocità. Per leggere una carta: puntatore fermo sopra, o dito premuto.

## Pila ed effetti

- Magie, inneschi e abilità passano dalla pila (`t.stack`, `effects.ts`). Il gioco si ferma solo se hai un istantaneo o una carta con lampo da giocare in risposta.
- `compile.ts` legge il testo inglese e traduce le formule ricorrenti in effetti. Una riga che non capisce per intero resta ai giocatori (pallino sulla carta).
- `SCRIPTS` in `effects.ts`: carte scritte a mano, cioè i comandanti dei precostruiti e il mazzo vampiri di Edgar Markov.
- Semplificazioni: i bersagli di inneschi e abilità si scelgono alla risoluzione; sacrifici e scarti richiesti come costo avvengono alla risoluzione; niente convocazione, follia, flashback e costi X.

Controlli: `npm run test:effects` e `npm run test:bot`.

Simboli di mana: font Mana di Andrew Gioia (SIL OFL 1.1). Progetto non ufficiale, non affiliato a Wizards of the Coast.

Ricostruire `index.html` dopo aver modificato `src/`: `npm install`, poi `npm run build` (Vite compila in `tools/dist`, `tools/splice.py` inserisce JS e CSS nell'`index.html` della radice lasciando font e caricamento di `cards.js` com'erano).
