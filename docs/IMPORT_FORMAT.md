# Formato dossier per import DOCX/PDF (tutti i casi aperti)

Controllo automatico eseguito nel pannello **Importa da DOCX/PDF** prima della pubblicazione
(`src/assist-urban/docx/preflight.ts`). Vale per Napoli Est (curatore Danilo Capasso) e per
Beirut/Damasco e le zone pilota (curatore Lorenzo Trombetta e ricercatori).

## File
- `.docx` o `.pdf` con testo digitale, massimo 25 MB. Un `.pdf` scansionato/solo immagini
  richiede OCR: viene rifiutato con "nessuna scheda numerata".
- Il file resta sul dispositivo; vengono estratte solo le schede e le immagini incorporate.

## Struttura del documento
1. Prima riga (prima della scheda 1): titolo del dossier.
2. Schede numerate in sequenza senza salti: `1. Titolo`, `2. Titolo`, …
3. Prima riga di ogni scheda: **luogo** (eventualmente seguito da giorno/ora).
4. Testo della storia.
5. Righe strutturali riconosciute (IT/EN/FR, sempre con i due punti):
   - `Sulla mappa: punto (lat, lon)` — coordinate decimali con il punto.
   - `Sulla mappa: quartiere` — geocodifica il luogo della scheda.
   - `Perché questo punto: …`, `Legami: …` — restano nel testo pubblico.
   - `Temi: tema1, tema2, …` — massimo 8 temi, lessico della zona.
6. Foto incorporata facoltativa per scheda: JPG, PNG, GIF o WebP (≥64 px lato; una per scheda).

## Errori bloccanti (pubblicazione disabilitata)
- titolo scheda mancante; riga luogo mancante; prima riga occupata da una riga strutturale;
- coordinate nella riga luogo o nel testo (ammesse solo in `Sulla mappa: punto (lat, lon)`);
- riga `Sulla mappa:` non riconosciuta; coordinate fuori intervallo o a >100 km dal centro zona;
- testo oltre 4000 caratteri; immagine in formato non supportato o vuota;
- scheda mal numerata (salti/duplicati).

## Avvisi (si può pubblicare, ma vanno sistemati)
- nessun riferimento geografico (la storia non apparirà sulla mappa);
- `Sulla mappa: quartiere` non geocodificato, o punto a 25–100 km dal centro zona;
- testo oltre 3600 caratteri, corpo <20 caratteri, titolo duplicato;
- righe strutturali senza due punti, temi fuori lessico o >8;
- foto mancante in una scheda mentre altre ne hanno una.

Il pannello mostra gli errori per scheda, consente di **scaricare il report** e riporta i conteggi;
gli errori bloccano il pulsante di pubblicazione, gli avvisi no.
