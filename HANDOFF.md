# HANDOFF — Assistive Urban Storytelling (Urban Assist Lab / Suite)

Data: 19 dicembre 2026
Canale precedente compattato qui. Stato reale, dove sono le cose, cosa manca.

---

## 1 · URL e progetti Netlify

| Cosa | URL / progetto | Stato |
|---|---|---|
| **App pubblica ufficiale** | https://musico-syntagma-suite.netlify.app/assist-urban?year=2026&dz=beirut&fm=filaments&fo=55&cur=35&th=10&hal=40 | LIVE (suite `musico-syntagma-suite`) |
| Dashboard suite | https://app.netlify.com/projects/musico-syntagma-suite | attivo |
| Dashboard lab | https://app.netlify.com/projects/urban-assist-lab | progetto mantenuto |
| URL pubblico lab `urban-assist-lab.netlify.app` | — | **disabilitato** (`disableSite`, risponde 404); non puntarci nulla |
| **Locale** | http://localhost:8888/?dz=beirut (o `?dz=damasco`) | server persistente attivo su :8888 |

**Deploy suite**: dal repo `GLooper/GLooperDemos`:
```bash
./scripts/deploy-suite.sh
```
(prepara archivio pulito da HEAD, test, build, deploy con funzioni bundlate, `check-suite-live.sh`).
Regole suite in `AGENTS.md` (commit su `main` obbligatorio prima del deploy; mai deploy da worktree agenti).

**Server locale**: process `background_process` su `URBAN-ASSIST-LAB`:
```bash
cd /Users/lorenzobrusci2020/Desktop/MUSICO/2026/URBAN-ASSIST-LAB
CURATOR_TOKEN=<password-curatore> netlify dev -o --no-open --target-port 5180 --port 8888
```
I dati locali stanno in `URBAN-ASSIST-LAB/.netlify` (Blobs locali): 10 storie Varchi Beirut + 48 storie Damasco + zona/città locale.

## 2 · Password curatore / permessi

- Password condivisa: `<password-curatore>` (fornita separatamente, non committata).
- Env Netlify `CURATOR_TOKEN=<password-curatore>` impostata su **suite** e sul progetto **urban-assist-lab** (serve redeploy dopo modifiche env).
- Endpoint verifica: `POST /api/curator { password }` → `200 {ok:true}` / `403` (funzione `netlify/functions/curator.ts`).
- UI: riquadro «Password curatore · modalità pilota» sotto l’etichetta del progetto; senza password:
  - «modalità pilota» non si attiva (apre il box password);
  - doppio click sulla mappa **non** posiziona punti storia;
  - nelle città chiuse (`closed: true`: Beirut, Damasco) compositore e import documento sono sostituiti dal avviso «Città chiusa al racconto…»;
  - visitatore può solo consultare mappa, storie, media, archivio, reasoning.
- Con password: modalità pilota, compositore/import, doppio click punto storia, disegno zone semantiche, cancellazione storie (via `curatorToken` su `DELETE /api/story`).
- Nuova DZ (pilot): checkbox «Città chiusa al racconto (solo il curatore contribuisce)» (`closed` in `PilotZoneInput`/`DramaturgicalZone`).
- **Gap noto**: enforcement chiusura/contributi è solo UI; `POST /api/story` lato server non verifica ancora `curatorToken` per DZ chiuse. Da fare come hardening.

## 3 · Stato FUNZIONALITÀ

### Già online sulla suite (ultimo commit `e3e89844`, 1380 test verdi)
- App lab integrata nella suite (vendored in `GLooper/GLooperDemos/src/assist-urban` + `src/core-app`; moduli suite-only preservati; `pdfjs-dist`; PDF whitepaper in `public/whitepaper/`).
- Import `.docx` / `.pdf` (schede numerate), foto incorporate, traduzioni sidecar IT/EN/AR, tema/area, salvataggio bozze in localStorage disattivato (composer sempre vuoto), temi dominanti compatti, pannello reasoning con fallback locale deterministico + API OpenAI-compatible del visitatore (`/api/llm`), proxy geocoding same-origin (`/api/geocode`), archivio con filtri tema/media/geo/lingua e paginazione, mappa bilingue EN/AR (Esri light gray no-label + gazetteer Beirut), scelta lingua mappa English/العربية/EN+AR, diffusione marker anti-overlap, etichette luogo nel fabric, tutte le relazioni fabric attive (prossimità, luogo, co-occorrenza, tema, semantica locale, comunità autori), storie Varchi con temi/aree/traduzioni non riviste, etichetta «Progetto editoriale a cura di Lorenzo Trombetta», Beirut chiusa, Scicli/Napoli `coming`, zone pilot Hamra/Ashrafiye ripristinate.
- **Zone semantiche disegnate a mano**: in editor DZ → *Disegna poligono* (solo lati orizzontali/verticali, snap griglia, validazione, chiusura automatica ortogonale) o *Rettangolo*; HUD flottante sulla mappa con *Chiudi zona* / *Esci dal disegno*, scorciatoie Esc/Invio/Backspace; temi della zona e colore scelto dall’utente; geometria/colore/temi salvati via `/api/zones`; marker storia/fabric disattivati durante il disegno.
- Curatore: modalità pilota gated, cancellazione storie da dettaglio/archivio.

### Modifiche LOCALI in `URBAN-ASSIST-LAB` NON ancora sincronizzate su suite né deployate
Il repo `URBAN-ASSIST-LAB` ha **molte modifiche non committate** (branch iniziale `8b79f7f`); la copia suite è ferma a `e3e89844`.
Novità solo locali:
1. **Città/progetto Damasco**:
   - `SEED_ZONES` aggiunge `damasco` (active, chiusa, curatore Lorenzo Trombetta, focus «Damasco, crocevia millenario nello spazio euro-asiatico», centro [33.5111, 36.3064], suggestedThemes `potere_e_continuita`, `quartieri_e_periferia`, `minoranze_e_mosaico`, `acqua_e_barada`, `memoria_e_carcere`, `patrimonio_e_ricostruzione`, `confini_e_geopolitica`).
   - Pack `damasco_demo` in `src/core/packs/seeds.ts` (`DAMASCUS_THEMES`).
   - `src/assist-urban/map-places.ts`: `DAMASCUS_PLACES` (toponimi EN/AR), `isBilingualZone`, `placesForZone`; mappa bilingue anche per Damasco.
   - Città locale creata via `/api/cities` (`city_damasco_0023`).
2. **Filtro capitolo**: campo `chapter` su `PublishedStory`/`StoryInput` (sanificato); `ThemeFilters.chapter`; select «Capitolo» nell’archivio; dettaglio mostra capitolo · area. I temi restano vuoti («Senza tema») per Damasco: li introdurrà il curatore.
3. **Città chiuse/permessi**: `closed` su zone/pilot input, checkbox in editor DZ, composer/import nascosti in zone chiuse per non-curatori, doppio click punto storia solo curatore.
4. **Dati locali Damasco**: libro `DAMASCO.pdf` (254 pp., `.../trombetta/DAMASCO.pdf`) scomposto in **48 storie** (~3.400 caratteri l’una, limite server 4.000) e 8 capitoli; geo celle `r8`; nessuna immagine; nessun tema; `note_id` condiviso `damasco_trombetta`.
   - **Carattere cromatico + traccia fotografica** (19 dic 2026): il lettore colora testo/titolo/paper con l’accento cromatico della storia (palette foto se cromatica, altrimenti hue stabile area/capitolo) e mostra la “Traccia fotografica”; le 14 foto estratte da `DAMASCO.pdf` sono caricate nei media locali e assegnate alle 48 storie per pagina/capitolo (50 riferimenti media, ogni storia ne ha almeno una; p.250 anche per Caleidoscopio). Marker mappa ridotti a 36 px con anello cromatico.
   - **Rete neurale dei topoi** (19 dic 2026): cliccando una storia Damasco si attivano i topoi letterali (gazetteer + area, con vicini contestuali per storie sparse), disegnati come nodi/linee animate (pane `auNeural` sopra i marker), etichette attive evidenziate e le altre attenuate; la mappa fa fit sui topoi attivi. Modulo `src/assist-urban/book/network.ts`, test `assist-urban-damascus-network.spec.ts`.
   - **Lettura a lato mappa** (19 dic 2026): il dettaglio storia non è più un overlay modale; si apre nel pannello `.au-reader-column` a destra della mappa (sotto la mappa su mobile), la mappa resta visibile e il marker selezionato è evidenziato. Da archivio la selezione chiude l’archivio e torna alla mappa.
   - **Mappa dettagliata bilingue** (19 dic 2026): base OSM standard (dettaglio stradale) + overlay bilingue EN/AR con priorità alle strade principali (`Straight Street`, `Baghdad Street`, `Al-Amin Street`, `Salhiyeh Street`, `Aleppo Road`, `Palestine Street`, `Yarmuk Street`, `Midan Street`, `Beirut Road`, `Airport Road`) e ai luoghi; pane etichette sopra i marker.
   - **Media multimodali pronti** (19 dic 2026): il lettore renderizza foto, video (`<video controls>`), audio (`<audio controls>`, es. interviste/soundscape) con didascalia e timeline; upload già accetta `image/*, video/*, audio/*` (budget 50 MB).
   - **Geolocalizzazione dal libro** (19 dic 2026): motore `src/assist-urban/book/geolocate.ts` + `gazetteer.ts` (indice dei luoghi pp. 242-243, alias letterali, pagine come disambiguante). Ogni storia è ancorata solo a un toponimo **presente letteralmente** nell’estratto (citazione in evidenza); senza toponimo → fallback dichiarato a bassa confidenza. Le 48 storie sono ora distribuite su **31 luoghi** (Jobar 4, Midan 4, Yarmuk 3, Old City 3, Barada 2, Sargón 2, Hariqa 2, Haret el-Yahud 2, Faraa Filastin 2, Mazbuta 2, Abu Nassif, Sebki, Maryamiye, Halbuni, Tekiye Suleimaniye, Victoria Hotel, Carlton, Città Universitaria, Baghdad Street, Shaalan, Harasta, Sitt Zeinab, Jaramana, Qassaa, Khan Assad el-Basha, Bab Tuma, Bab Sharqi, Suq Bzuriye, Straight Street, National Museum, Damascus); aggiunti toponimi bilingui EN/AR e fix PII (lo scrub non attraversa più i ritorni a capo nei titoli). Test: `tests/assist-urban-damascus-geo.spec.ts`; `npm test` 204/204, build pulita.
   - Script usato (temporaneo, non committato): `/tmp/damasco_split_import.py` (pypdf + gazetteer; genera `/tmp/damasco_stories_split.json`).
   - Le 48 storie sono solo nel Blob locale `dz:damasco:`; non in produzione.

Per portare tutto in produzione: sincronizzare i file da `URBAN-ASSIST-LAB` a suite (assist-urban + core→core-app con rewrite import `../core/`→`../core-app/` + functions + tests), aggiornare test attesi (`SEED_ZONES` ora include `damasco`, `SEED_PACKS` include `damasco_demo`), `npm test` + commit + `deploy-suite.sh`. Attenzione: suite ha moduli suite-only (`bulk*`, `living-canvas`, `montage-panel`, `render/`, `map-annotations`, `AssistUrbanDemo`) e test dedicati da preservare; `i18n.tsx` di LAB contiene già le chiavi extra suite.

## 4 · Libro Damasco — metodo e limiti

- Estratto testo per pagina con pypdf/pdfjs, capitoli dall’indice (pagg. 10,30,83,106,126,164,200,222; fine 225).
- Pulizia: rimozione numeri pagina/intestazioni, de-sillabazione, drop caps; finestre di ~3.400 caratteri campionate uniformemente per capitolo (allocazione proporzionale 4/12/5/4/9/8/5/1 = 48).
- Luogo per finestra: gazetteer Damasco pesato (alias italiani/inglesi) → coordinate → cella anonima `r8` (`obfuscatePoint`); fallback luogo dominante del capitolo / Old City.
- Capitolo = filtro base; temi vuoti per il curatore.
- Copertura limitata da: max 48 storie/DZ (`MAX_STORED_STORIES`), max 4.000 caratteri/storia (`MAX_TEXT`), nessuna immagine associata.

**Avrebbe potuto caricare il libro da solo?** No, con la UI attuale no: l’import PDF accetta solo schede numerate (`1. Titolo` + `Sulla mappa:`), non un libro. Strumenti mancanti:
1. Book mode nell’upload (rilevamento indice/capitoli, esclusione apparati, split luoghi/storie con anteprima split/merge).
2. Estrazione toponimi + geocoding con confidenza e coda di revisione (gazetteer + Photon; pin correggibili).
3. Revisione batch e pubblicazione approvata dal curatore (capitolo→storia→luogo→cella→temi).
4. Editing post-pubblicazione (aggiungere immagini/temi/luogo a storie esistenti).
5. PDF grandi/scansionati (Web Worker/OCR), estrazione immagini e associazione per pagina/capitolo; eventualmente innalzare limiti 48 storie / 4.000 caratteri.

## 5 · Comandi e test

```bash
# LAB (sviluppo locale)
cd /Users/lorenzobrusci2020/Desktop/MUSICO/2026/URBAN-ASSIST-LAB
npm test            # 194/194 attuali
npm run build

# Suite (pubblicazione)
cd /Users/lorenzobrusci2020/Desktop/MUSICO/2026/GLooper/GLooperDemos
npm test            # 1380/1380 allineato a e3e89844
./scripts/deploy-suite.sh
```

## 6 · File/documenti di riferimento
- Libri: `.../Super AI Studio/POLIMONTREAL_CIARI_URBAN STORYTELLING/trombetta/Varchi_Beirut_pilota.docx`, `.../trombetta/DAMASCO.pdf`.
- Normativi suite: `AGENTS.md`, `PORTAL.md`, `HANDOFF_SUITE.md`, `docs/integration/*` (in GLooperDemos).
- Backup zone Hamra/Ashrafiye: `.../GLooper/assist-urban-backup-2026-11-09/zones/`.
- Whitepaper: `public/whitepaper/` (IT/EN PDF); sezione richiudibile in home.

## 7 · Prossimi passi consigliati (nuova task)
1. Sync LAB→suite + deploy delle novità Damasco/capitoli/permessi (se richiesto pubblicare).
2. Hardening server-side chiusura zone (POST `/api/story` rifiuta non-curatori su DZ chiuse senza `curatorToken`).
3. Book mode in-app per caricare un PDF libro dal curatore (senza script esterni) + coda di revisione.
4. Editor curatore per temi/immagini su storie esistenti e associazione immagini libro.
