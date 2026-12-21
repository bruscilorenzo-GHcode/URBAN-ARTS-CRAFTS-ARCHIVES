/** Curated Napoli Est demo seed, used as a read-only fallback when the remote
 *  archive is not reachable (e.g. Vercel Blob store suspended). No real
 *  citizen data: illustrative curatorial stories written for the prototype. */

import type { PublishedStory } from './story.js'

export const NAPOLI_SEED_DZ = 'napoli_est'
export const FORK_ZONE_ID = NAPOLI_SEED_DZ
const SEED_TS = '2026-12-20T09:'
function seedStory(
  index: number,
  area: string,
  chapter: string,
  themes: string[],
  geoIndex: string,
  title: string,
  body: string,
): PublishedStory {
  const file = `napoli_${String(index).padStart(2, '0')}.png`
  return {
    id: `seed_napoli_${String(index).padStart(2, '0')}`,
    author_pseudonym: 'anon_napoli_curatela',
    text: `Napoli Est · ${title}\n\n${body}`,
    text_hash: `seed_${String(index).padStart(2, '0')}`,
    lang: 'it',
    ts: `${SEED_TS}${String(index + 1).padStart(2, '0')}:00.000Z`,
    geo: { index: geoIndex, res: 8 },
    dz: NAPOLI_SEED_DZ,
    area,
    chapter,
    comparative: false,
    media: [{ id: `seed:${file}`, kind: 'image', size: 1, caption: `${title} · immagine di curatela`, timeline: 'Napoli Est' }],
    scrubbed_terms: 0,
    themes,
  }
}

export const NAPOLI_SEED_STORIES: PublishedStory[] = [
  seedStory(0, 'Barra', 'Street art', ['street_art', 'festival'], 'gr_r8_40.8425_14.3225', 'Il muro che respira',
    'Nel cuore di Barra un muro lungo la strada è diventato il registro visibile del festival di arte pubblica. Ogni edizione aggiunge un segno, ma il muro ricorda anche le cancellazioni: dove un colore è stato ridipinto, resta la traccia di una decisione collettiva. Chi passa riconosce i nomi dei collettivi e le date delle sessioni; il quartiere usa quello spazio come archivio aperto, non come vetrina.'),
  seedStory(1, 'Ponticelli', 'Arte pubblica', ['arte_pubblica', 'festival'], 'gr_r8_40.8575_14.3425', 'La piazza come auditorium',
    'A Ponticelli la piazza cambia uso quando arriva il festival: panchine e gradini diventano platea, il perimetro delle case fa da quinta. Le installazioni restano per poche settimane, ma il progetto di arredo urbano discute con gli abitanti che cosa lasciare dopo. La domanda aperta è semplice: che cosa resta di un festival quando si smontano le strutture?'),
  seedStory(2, 'San Giovanni a Teduccio', 'Design urbano', ['urban_design', 'memoria_urbana'], 'gr_r8_40.8325_14.3075', 'La soglia del mare',
    'Tra i capannoni e il lungomare di San Giovanni a Teduccio il progetto di design urbano lavora sulle soglie: attraversamenti, sedute, segnali che rendono di nuovo accessibile la distanza tra il quartiere e l’acqua. Il cantiere è anche un’occasione di lettura collettiva dei percorsi quotidiani, con le scuole e i comitati di quartiere.'),
  seedStory(3, 'Barra', 'Festival', ['festival', 'comunita_partecipazione'], 'gr_r8_40.8425_14.3225', 'Festival di arte pubblica · Edizione diffusa',
    'Il festival di arte pubblica di Napoli Est si legge come un percorso pluriennale: le date cambiano da un’edizione all’altra, mentre i luoghi attraversano Barra, Ponticelli e San Giovanni a Teduccio. La mappa dei cantieri aperti e delle restituzioni pubbliche è lo strumento per seguire il filo tra un anno e il successivo, senza ridurre il programma a un elenco di eventi.'),
  seedStory(4, 'Ponticelli', 'Attività culturali', ['attivita_culturali', 'comunita_partecipazione'], 'gr_r8_40.8575_14.3425', 'Cinema nei cortili',
    'Le proiezioni estive nei cortili di Ponticelli trasformano lo spazio condominiale in una sala condivisa. La programmazione mescola cinema documentario e lavori delle scuole; la scelta dei titoli viene discussa in assemblea. Il calendario è ricorrente, ma ogni cortile ha la sua data da confermare.'),
  seedStory(5, 'Barra', 'Azioni istantanee', ['azioni_istantanee', 'comunita_partecipazione'], 'gr_r8_40.8425_14.3225', 'Pulizia collettiva dello spazio pubblico',
    'Un’azione istantanea pubblica: attrezzi condivisi, un punto di ritrovo comunicato dal curatore e due ore di lavoro insieme su una piazza di Barra. L’azione non sostituisce il servizio urbano, ma rende visibili i punti fragili e apre una segnalazione condivisa. Il risultato viene documentato con foto e un breve resoconto.'),
  seedStory(6, 'San Giovanni a Teduccio', 'Azioni istantanee', ['azioni_istantanee', 'street_art'], 'gr_r8_40.8325_14.3075', 'Sessione aperta di pittura murale',
    'Una sessione aperta di pittura murale trasforma una parete di San Giovanni a Teduccio in un cantiere condiviso. Artisti e residenti lavorano sullo stesso disegno per un pomeriggio; il bozzetto resta esposto e discusso. L’azione è pubblica e istantanea: conta il gesto, ma anche la memoria di chi ha partecipato.'),
  seedStory(7, 'Ponticelli', 'Comunità', ['comunita_partecipazione', 'urban_design'], 'gr_r8_40.8575_14.3375', 'Il cortile condiviso',
    'Un cortile di Ponticelli riapre come spazio di quartiere grazie a un progetto di arredo leggero e a un calendario di attività culturali. Le famiglie chiedono più ombra, i ragazzi uno spazio per la musica, le associazioni un punto per le assemblee. Il progetto di design urbano prova a tenere insieme queste richieste in un’unica piattaforma semplice.'),
  seedStory(8, 'Gianturco', 'Memoria urbana', ['memoria_urbana', 'arte_pubblica'], 'gr_r8_40.8425_14.3025', 'La fabbrica che diventa parco',
    'A Gianturco il passaggio dall’area industriale allo spazio pubblico è ancora in corso: capannoni dismessi, nuove connessioni pedonali e un progetto di arte pubblica che lavora sulla memoria del lavoro. Le targhe e le installazioni non cancellano la storia del sito, la rendono leggibile a chi attraversa il quartiere per la prima volta.'),
  seedStory(9, 'San Giovanni a Teduccio', 'Festival', ['festival', 'urban_design'], 'gr_r8_40.8325_14.3075', 'Architettura e design aperto',
    'Le giornate di architettura e design aperto a San Giovanni a Teduccio aprono cantieri, laboratori e luoghi normalmente chiusi. Il programma è pluriennale e si costruisce per stratificazione: ogni edizione lascia un progetto o una domanda aperta che la successiva riprende. La mappa dei luoghi aiuta a leggere questa continuità.'),
]
