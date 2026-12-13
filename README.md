# WizBattler

Simulatore di partite in stile Magic: The Gathering per testare i mazzi giocando contro un bot (ispirato a Choombattler).

- `index.html`: l'app completa in un solo file, si apre direttamente nel browser.
- `cards.js`: database di tutte le carte di Magic (33.451, da Scryfall, 13/12/2026), da tenere accanto a `index.html`.
- `data/build_db.py`: rigenera `cards.js` da un export Scryfall.
- `src/`: sorgenti React + TypeScript (`engine.ts` regole e bot, `cards.ts` carte e archetipi, `App.tsx` interfaccia).

Funzioni: partite contro il bot con mulligan London, fasi saltate quando non c'è niente da decidere, profili del bot (aggressivo, bilanciato, difensivo), formato Commander (zona di comando, tassa, 21 danni da comandante), registro delle partite per matchup, simulazioni bot contro bot con statistiche per carta.

Simboli di mana: font Mana di Andrew Gioia (SIL OFL 1.1). Progetto non ufficiale, non affiliato a Wizards of the Coast.

Ricostruire `index.html` dopo aver modificato `src/`: `npm install`, poi `npm run build` (Vite compila in `tools/dist`, `tools/splice.py` inserisce JS e CSS nell'`index.html` della radice lasciando font e caricamento di `cards.js` com'erano).
