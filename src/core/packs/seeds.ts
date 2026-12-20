/** Seed packs — data, not code paths. Adding a territory means adding a pack
 *  here (or exporting/importing one from the Project panel), never editing
 *  the state engine, the fabric or the API. */

import { DEFAULT_FABRIC, DEFAULT_THEMES } from './defaults.js'
import type { ProjectPack, ThemeDefinition } from './types.js'

function themes(): ThemeDefinition[] {
  return DEFAULT_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords],
  }))
}

function beirutThemes(): ThemeDefinition[] {
  return BEIRUT_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords],
  }))
}


/** Napoli Est fork themes: urban design, street art, public art and festivals. */
export const NAPOLI_THEMES: ThemeDefinition[] = [
  {
    id: 'street_art',
    label: { it: 'street art e murales', en: 'street art & murals' },
    categories: ['street art', 'murales', 'murale', 'graffiti', 'writing'],
    keywords: ['street art', 'murales', 'murale', 'graffiti', 'writing', 'muro dipinto', 'muri', 'mural', 'walls'],
  },
  {
    id: 'arte_pubblica',
    label: { it: 'arte nello spazio pubblico', en: 'art in public space' },
    categories: ['arte pubblica', 'arte nello spazio pubblico', 'installazione', 'scultura'],
    keywords: ['arte pubblica', 'spazio pubblico', 'installazione', 'scultura', 'monumento', 'piazza', 'pubblico', 'public art', 'installation', 'sculpture'],
  },
  {
    id: 'urban_design',
    label: { it: 'design urbano e spazio pubblico', en: 'urban design & public space' },
    categories: ['urban design', 'design urbano', 'architettura', 'arredo urbano', 'spazio pubblico'],
    keywords: ['urban design', 'design urbano', 'architettura', 'arredo urbano', 'panchina', 'marciapiede', 'piazza', 'parco', 'cortile', 'cantiere', 'architecture', 'public space', 'bench', 'square', 'park'],
  },
  {
    id: 'festival',
    label: { it: 'festival e rassegne', en: 'festivals & programmes' },
    categories: ['festival', 'rassegna', 'rassegne', 'festival diffuso'],
    keywords: ['festival', 'rassegna', 'programma', 'edizione', 'pluriennale', 'festival diffuso', 'programme', 'edition', 'annual', 'biennial'],
  },
  {
    id: 'attivita_culturali',
    label: { it: 'attività culturali', en: 'cultural activities' },
    categories: ['attività culturali', 'cultura', 'teatro', 'cinema', 'laboratorio', 'musica'],
    keywords: ['attività', 'culturale', 'teatro', 'cinema', 'laboratorio', 'workshop', 'musica', 'concerto', 'mostra', 'visita', 'culture', 'theatre', 'cinema', 'music', 'exhibition'],
  },
  {
    id: 'azioni_istantanee',
    label: { it: 'azioni istantanee', en: 'instant actions' },
    categories: ['azione istantanea', 'azione', 'azione pubblica', 'azione privata', 'sopralluogo'],
    keywords: ['azione', 'istantanea', 'pulizia', 'sessione', 'ritrovo', 'collettiva', 'collettivo', 'privata', 'pubblica', 'sopralluogo', 'action', 'instant', 'clean-up', 'meeting', 'private', 'public'],
  },
  {
    id: 'comunita_partecipazione',
    label: { it: 'comunità e partecipazione', en: 'community & participation' },
    categories: ['comunità', 'partecipazione', 'quartiere', 'abitanti'],
    keywords: ['comunità', 'partecipazione', 'quartiere', 'abitanti', 'residenti', 'collettivo', 'assemblea', 'community', 'participation', 'neighbourhood', 'residents'],
  },
  {
    id: 'memoria_urbana',
    label: { it: 'memoria e patrimonio di quartiere', en: 'memory & neighbourhood heritage' },
    categories: ['memoria', 'patrimonio', 'storia', 'identità'],
    keywords: ['memoria', 'patrimonio', 'storia', 'identità', 'passato', 'tradizione', 'heritage', 'memory', 'history', 'identity'],
  },
]

function napoliThemes(): ThemeDefinition[] {
  return NAPOLI_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords],
  }))
}

/** Damascus book themes (Damasco, editorial project curated by Lorenzo Trombetta). */
export const DAMASCUS_THEMES: ThemeDefinition[] = [
  {
    id: 'potere_e_continuita',
    label: { it: 'potere e continuità', en: 'power and continuity' },
    categories: ['potere', 'continuità', 'regime', 'Asad', 'Makhluf'],
    keywords: ['potere', 'continuità', 'regime', 'Asad', 'Makhluf', 'Sharaa', 'Baath', 'stato', 'governo', 'intelligence', 'power', 'continuity', 'state'],
  },
  {
    id: 'quartieri_e_periferia',
    label: { it: 'quartieri e periferia', en: 'neighbourhoods and periphery' },
    categories: ['quartieri', 'periferia', 'campagne', 'circonvallazione'],
    keywords: ['quartiere', 'quartieri', 'periferia', 'circonvallazione', 'sobborgo', 'campagne', 'Ghuta', 'Jobar', 'Qabun', 'Yarmuk', 'Jaramana', 'periphery', 'neighbourhood'],
  },
  {
    id: 'minoranze_e_mosaico',
    label: { it: 'minoranze e mosaico sociale', en: 'minorities and social mosaic' },
    categories: ['minoranze', 'cristiani', 'ebrei', 'alawiti', 'mosaico'],
    keywords: ['minoranza', 'minoranze', 'cristiani', 'cristiano', 'ebrei', 'ebreo', 'sinagoga', 'alawiti', 'sciiti', 'mosaico', 'comunità', 'minorities', 'Christians', 'Jews', 'Alawites'],
  },
  {
    id: 'acqua_e_barada',
    label: { it: 'acqua e Barada', en: 'water and Barada' },
    categories: ['Barada', 'acqua', 'fiume', 'canali', 'oasi'],
    keywords: ['Barada', 'fiume', 'acqua', 'canale', 'canali', 'oasi', 'irrigazione', 'water', 'river'],
  },
  {
    id: 'memoria_e_carcere',
    label: { it: 'memoria, carcere e sparizioni', en: 'memory, prison and disappearances' },
    categories: ['carcere', 'prigione', 'sparizioni', 'memoria', 'Mukhabarat'],
    keywords: ['carcere', 'prigione', 'detenuto', 'detenuti', 'spariti', 'sparizione', 'Mukhabarat', 'sezione', 'tortura', 'memoria', 'prison', 'detention', 'memory'],
  },
  {
    id: 'patrimonio_e_ricostruzione',
    label: { it: 'patrimonio e ricostruzione', en: 'heritage and reconstruction' },
    categories: ['patrimonio', 'ricostruzione', 'città vecchia', 'suq', 'patrimonio storico'],
    keywords: ['patrimonio', 'ricostruzione', 'città vecchia', 'suq', 'moschea', 'mosaico', 'mosaici', 'khan', 'heritage', 'reconstruction', 'old city'],
  },
  {
    id: 'confini_e_geopolitica',
    label: { it: 'confini e geopolitica', en: 'borders and geopolitics' },
    categories: ['confini', 'geopolitica', 'regione', 'internazionale'],
    keywords: ['confine', 'confini', 'geopolitica', 'Libano', 'Israele', 'Turchia', 'Iran', 'Russia', 'sanzioni', 'internazionale', 'border', 'geopolitics', 'sanctions'],
  },
]

function damascusThemes(): ThemeDefinition[] {
  return DAMASCUS_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords],
  }))
}

function fabric(overrides: Partial<ProjectPack['fabric']> = {}): ProjectPack['fabric'] {
  return {
    ...DEFAULT_FABRIC,
    palette: { ...DEFAULT_FABRIC.palette, colors: [...DEFAULT_FABRIC.palette.colors] },
    ...overrides,
  }
}

/** Beirut pilot themes (Varchi di Beirut, curated by Lorenzo Trombetta).
 *  These are suggestions for narrators and vocabulary for state/fabric topics;
 *  each story also carries the themes entered by its narrator. */
export const BEIRUT_THEMES: ThemeDefinition[] = [
  {
    id: 'varco_aperto_chiuso_informale',
    label: { it: 'varco aperto, chiuso, informale', en: 'open, closed, informal passage' },
    categories: ['varco', 'varchi', 'passaggio', 'passaggio informale', 'soglia', 'apertura', 'chiusura'],
    keywords: ['varco', 'varchi', 'passaggio', 'passaggio informale', 'aperto', 'chiuso', 'chiusa', 'sbarra', 'cancello', 'recinzione', 'muro', 'rete', 'soglia', 'scavalcare', 'passare', 'opening', 'passage', 'gate', 'closed', 'informal', 'threshold', 'wall', 'fence'],
  },
  {
    id: 'varco_chi_ha_abitato',
    label: { it: 'varco che conosce solo chi ha abitato lì', en: 'passage only those who lived there know' },
    categories: ['chi ha abitato', 'abitanti', 'vicini', 'passaggio interno', 'memoria del quartiere'],
    keywords: ['chi ha abitato', 'abitato', 'abitanti', 'vicini', 'quartiere', 'casa', 'palazzo', 'androne', 'cortile', 'passaggio interno', 'conosce solo', 'residenti', 'residents', 'lived', 'neighbours', 'neighbors', 'local knowledge'],
  },
  {
    id: 'scala_scheda',
    label: { it: 'scala della scheda: locale, nazionale, regionale', en: 'card scale: local, national, regional' },
    categories: ['scala locale', 'scala nazionale', 'scala regionale', 'stato', 'esercito'],
    keywords: ['locale', 'nazionale', 'regionale', 'stato', 'esercito', 'ambasciata', 'presidente', 'politica', 'città', 'paese', 'scala', 'local', 'national', 'regional', 'state', 'army', 'embassy', 'president', 'politics'],
  },
  {
    id: 'parking_mode',
    label: { it: 'attività in “parking mode”', en: 'activity in “parking mode”' },
    categories: ['parking mode', 'attività sospesa', 'in attesa', 'chiuso'],
    keywords: ['parking mode', 'parcheggio', 'parcheggiata', 'chiuso', 'chiusa', 'mezza capacità', 'in attesa', 'sospeso', 'negozio', 'attività', 'hotel', 'commissariato', 'biblioteca', 'generatore', 'batterie', 'standby', 'waiting', 'half capacity', 'shop', 'business'],
  },
  {
    id: 'confine_sopra_testa',
    label: { it: 'confine che passa sopra la testa, come il drone a Manara', en: 'border passing overhead, like the drone at Manara' },
    categories: ['confine', 'drone', 'sorvolo', 'sorveglianza'],
    keywords: ['confine', 'confini', 'drone', 'sorvolo', 'cielo', 'sopra la testa', 'sorveglianza', 'aereo', 'elicottero', 'manara', 'border', 'overhead', 'sky', 'surveillance', 'checkpoint'],
  },
]

export const SEED_PACKS: ProjectPack[] = [
  {
    id: 'scicli_demo',
    name: 'Scicli',
    territoryId: 'scicli',
    territory: { bbox: [36.72, 14.6, 36.86, 14.82], center: [36.7931, 14.7075], zoom: 14 },
    themes: themes(),
    eventTemplates: [],
    events: [
      'scicli_cavalcata_san_giuseppe',
      'scicli_settimana_santa',
      'scicli_madonna_milizie',
      'scicli_macc',
      'scicli_taranta_sicily_fest',
      'scicli_memorial_peppe_greco',
      'scicli_infiorata_cavallo',
    ],
    includeNational: false,
    fabric: fabric(),
    copy: {
      title: { it: 'Scicli', en: 'Scicli' },
      subtitle: {
        it: 'Le strade di Scicli, tra barocco, mare e vita quotidiana: una lettura per temi, date e relazioni.',
        en: 'The streets of Scicli, between baroque, sea and everyday life: a reading by themes, dates and relations.',
      },
      emptyState: {
        it: 'Nessuna storia di Scicli corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.',
        en: 'No Scicli story matches this filter. The rest of the zone stays visible, attenuated.',
      },
      sparseState: {
        it: 'Poche storie a Scicli per questo stato: il fabric mostra ciò che può e dichiara l’insufficienza.',
        en: 'Few Scicli stories for this state: the fabric shows what it can and declares the shortfall.',
      },
    },
    defaults: {},
  },
  {
    id: 'beirut_demo',
    name: 'Beirut',
    territoryId: 'beirut',
    territory: { bbox: [33.82, 35.43, 33.96, 35.58], center: [33.8938, 35.5018], zoom: 13 },
    themes: beirutThemes(),
    eventTemplates: [],
    events: [
      'beirut_chants',
      'beirut_al_bustan',
      'beirut_spring_festival',
      'beirut_design_week',
      'beirut_fete_de_la_musique',
      'beirut_marathon',
      'beirut_jazz_festival',
      'national_baalbeck',
      'national_byblos',
      'national_beiteddine',
    ],
    includeNational: true,
    fabric: fabric({ proximityMeters: 2500 }),
    copy: {
      title: { it: 'Beirut', en: 'Beirut' },
      subtitle: {
        it: 'Beirut, tra Mediterraneo, ricostruzione e memoria: una lettura per temi, date e relazioni.',
        en: 'Beirut, between the Mediterranean, reconstruction and memory: a reading by themes, dates and relations.',
      },
      emptyState: {
        it: 'Nessuna storia di Beirut corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.',
        en: 'No Beirut story matches this filter. The rest of the zone stays visible, attenuated.',
      },
      sparseState: {
        it: 'Poche storie a Beirut per questo stato: il fabric mostra ciò che può e dichiara l’insufficienza.',
        en: 'Few Beirut stories for this state: the fabric shows what it can and declares the shortfall.',
      },
    },
    defaults: {},
  },
  {
    id: 'damasco_demo',
    name: 'Damasco',
    territoryId: 'damasco',
    territory: { bbox: [33.42, 36.15, 33.60, 36.45], center: [33.5111, 36.3064], zoom: 13 },
    themes: damascusThemes(),
    eventTemplates: [],
    events: [],
    includeNational: false,
    fabric: fabric({ proximityMeters: 2500 }),
    copy: {
      title: { it: 'Damasco', en: 'Damascus' },
      subtitle: {
        it: 'Damasco, crocevia millenario nello spazio euro-asiatico: una lettura per temi, luoghi e relazioni.',
        en: 'Damascus, a millennial crossroads in the Euro-Asian space: a reading by themes, places and relations.',
      },
      emptyState: {
        it: 'Nessuna storia di Damasco corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.',
        en: 'No Damascus story matches this filter. The rest of the zone stays visible, attenuated.',
      },
      sparseState: {
        it: 'Poche storie di Damasco per questo stato: il fabric mostra ciò che può e dichiara l’insufficienza.',
        en: 'Few Damascus stories for this state: the fabric shows what it can and declares the shortfall.',
      },
    },
    defaults: {},
  },
  {
    id: 'napoli_est_demo',
    name: 'Napoli Est · arte urbana e festival',
    territoryId: 'napoli_est',
    territory: { bbox: [40.78, 14.22, 40.91, 14.42], center: [40.8456, 14.3288], zoom: 13 },
    themes: napoliThemes(),
    eventTemplates: [],
    events: [
      'napoli_est_festival_arte_pubblica',
      'napoli_est_design_urbano_aperto',
      'napoli_est_festival_comunita',
      'napoli_est_cinema_cortili',
      'napoli_est_azione_murales',
      'napoli_est_azione_pulizia',
      'napoli_est_azione_privata_sopralluogo',
    ],
    includeNational: false,
    fabric: fabric(),
    copy: {
      title: { it: 'Napoli Est · arte urbana, design e festival', en: 'East Naples · urban art, design & festivals' },
      subtitle: {
        it: 'Barra, Ponticelli e San Giovanni a Teduccio: festival pluriennali, attività culturali e azioni istantanee, pubbliche e private.',
        en: 'Barra, Ponticelli and San Giovanni a Teduccio: pluriannual festivals, cultural activities and instant actions, public and private.',
      },
      emptyState: {
        it: 'Nessuna storia di Napoli Est corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.',
        en: 'No East Naples story matches this filter. The rest of the zone stays visible, attenuated.',
      },
      sparseState: {
        it: 'Poche storie a Napoli Est per questo stato: il fabric mostra ciò che può e dichiara l’insufficienza.',
        en: 'Few East Naples stories for this state: the fabric shows what it can and declares the shortfall.',
      },
    },
    defaults: { mode: 'field' },
  },
]

export const SEED_PACK_IDS = new Set(SEED_PACKS.map((pack) => pack.id))
