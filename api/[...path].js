// netlify/functions/lib/blob-store.ts
import { del, get as getBlob, head, list as listBlobs, put } from "@vercel/blob";
function toBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}
function storePrefix(storeName) {
  return `v1/${storeName}/`;
}
function blobPath(storeName, key) {
  return `${storePrefix(storeName)}${toBase64Url(key)}`;
}
function keyFromPathname(storeName, pathname) {
  const prefix = storePrefix(storeName);
  if (!pathname.startsWith(prefix)) return null;
  const encoded = pathname.slice(prefix.length).split("/")[0] ?? "";
  try {
    return fromBase64Url(encoded);
  } catch {
    return null;
  }
}
async function readBlob(storeName, key) {
  const result = await getBlob(blobPath(storeName, key), { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const bytes = await new Response(result.stream).arrayBuffer();
  return { bytes, contentType: result.blob.contentType || "application/octet-stream" };
}
function getStore(storeName, _options) {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async get(key, options) {
      const result = await readBlob(storeName, key);
      if (!result) return null;
      if (options?.type === "json") return JSON.parse(new TextDecoder().decode(result.bytes));
      if (options?.type === "arrayBuffer") return result.bytes;
      if (options?.type === "stream") return new Response(result.bytes).body;
      return new TextDecoder().decode(result.bytes);
    },
    async getMetadata(key) {
      try {
        const result = await head(blobPath(storeName, key));
        return { metadata: { contentType: result.contentType || "application/octet-stream" } };
      } catch {
        return null;
      }
    },
    async set(key, data, options) {
      const contentType = options?.metadata?.contentType;
      const body = typeof data === "string" ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      await put(blobPath(storeName, key), body, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        ...contentType ? { contentType } : {}
      });
    },
    async setJSON(key, value) {
      await put(blobPath(storeName, key), JSON.stringify(value), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json"
      });
    },
    async list(options) {
      const prefix = storePrefix(storeName);
      const wanted = options?.prefix ?? "";
      const keys = [];
      let cursor;
      do {
        const page = await listBlobs({ prefix, limit: 1e3, ...cursor ? { cursor } : {} });
        for (const blob of page.blobs) {
          const key = keyFromPathname(storeName, blob.pathname);
          if (key !== null && key.startsWith(wanted)) keys.push(key);
        }
        cursor = page.hasMore ? page.cursor : void 0;
      } while (cursor);
      keys.sort();
      return { blobs: keys.map((key) => ({ key })) };
    },
    async delete(key) {
      try {
        await del(blobPath(storeName, key));
      } catch {
      }
    }
  };
}

// src/assist-urban/pipeline/consent.ts
var POLICY_VERSION = "1.0.0";
var POLICY_VERSIONS = /* @__PURE__ */ new Set([POLICY_VERSION]);
var ConsentError = class extends Error {
};
function validateConsent(hasExactCoords, consent) {
  const policy = consent.policy_version ?? POLICY_VERSION;
  if (!POLICY_VERSIONS.has(policy)) {
    return { geoModeDispatch: "none", accepted: false, reason: `unsupported policy_version ${JSON.stringify(policy)}` };
  }
  if (!consent.allow_dispatch) {
    return { geoModeDispatch: "none", accepted: false, reason: "dispatch consent not granted" };
  }
  if (hasExactCoords) {
    if (consent.geo_mode === "grid") return { geoModeDispatch: "grid", accepted: true, reason: "coordinates downgraded to grid" };
    if (consent.geo_mode === "exact") return { geoModeDispatch: "grid", accepted: true, reason: "exact downgraded to grid for dispatch" };
    if (consent.geo_mode === "none") {
      throw new ConsentError(
        "coordinates present but geo consent is 'none'; citizen must either grant grid consent or strip coordinates"
      );
    }
    return { geoModeDispatch: "none", accepted: true, reason: `unknown geo_mode ${consent.geo_mode}` };
  }
  if (consent.geo_mode === "grid") {
    return { geoModeDispatch: "none", accepted: true, reason: "grid consent granted but no coordinates supplied; dispatching non-georeferenced" };
  }
  return { geoModeDispatch: "none", accepted: true, reason: "non-georeferenced note" };
}

// src/assist-urban/pipeline/pii.ts
var RE_EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
var RE_PHONE = /(?:(?:\+\d{1,3}[ .-]?)?(?:\(?\d{2,4}\)?[ .-]?){2,4}\d{2,4})(?!\d)/g;
var RE_URL = /https?:\/\/\S+|www\.\S+/gi;
var RE_PLATE = /\b[A-Z]{2}[- ]?\d{3}[- ]?[A-Z0-9]{2,3}\b|\b[A-Z]{2}\d{4,6}\b/g;
var RE_HANDLE = /(^|[\s(])@[\w.]{2,30}/g;
var RE_STREET = /\b(\d{1,4}[ \t]*(?:rue|avenue|av\.|boulevard|blvd|via|viale|strada|street|st\.|weg)[ \t]+[\w'-]+(?:[ \t]+[\w'-]+){0,3})/gi;
var RE_STREET_NAME = /\b(?:[Rr]ue|[Aa]venue|[Aa]v\.|[Bb]oulevard|[Bb]lvd|[Vv]ia|[Vv]iale|[Ss]trada|[Ss]treet|[Ss]t\.|[Ww]eg)[ \t]+[A-Z][\w'-]+(?:[ \t]+[A-Z][\w'-]+){0,3}/g;
var REDACT = "\u2588";
function scrubText(text, extraTerms = []) {
  let removed = 0;
  const sub = () => {
    removed += 1;
    return REDACT;
  };
  let out = text.replace(RE_URL, sub).replace(RE_EMAIL, sub).replace(RE_PHONE, sub).replace(RE_PLATE, sub);
  out = out.replace(RE_HANDLE, (m) => {
    removed += 1;
    return m.startsWith(" ") ? " " + REDACT : REDACT;
  });
  out = out.replace(RE_STREET, sub);
  out = out.replace(RE_STREET_NAME, sub);
  for (const term of extraTerms) {
    if (!term) continue;
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, sub);
  }
  return { text: out, removed };
}
var SALT = globalThis.process?.env?.PSEUDONYM_SALT ?? "assist-urban-demo-salt-v1";
async function hmac(message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(SALT),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", key, enc.encode(message));
}
var toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function pseudonym(seed, day) {
  const d = day ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  return "anon_" + toHex(await hmac(`${seed}|${d}`)).slice(0, 16);
}
async function textHash(text) {
  return "sha256:" + toHex(await hmac(text)).slice(0, 24);
}
var GRID_DEG = { 5: 0.08, 6: 0.03, 7: 0.012, 8: 5e-3, 9: 2e-3 };
function obfuscatePoint(lat, lon, resolution = 8) {
  const side = GRID_DEG[resolution] ?? 5e-3;
  const nlat = Math.floor(lat / side) * side + side / 2;
  const nlon = Math.floor(lon / side) * side + side / 2;
  return { index: `gr_r${resolution}_${nlat.toFixed(4)}_${nlon.toFixed(4)}`, kind: "grid" };
}

// src/core/packs/presets.ts
var PALETTE_PRESETS = [
  {
    name: "okabe_ito",
    colors: ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#000000"]
  },
  {
    name: "ocean_ink",
    colors: ["#0072B2", "#56B4E9", "#009E73", "#000000"]
  },
  {
    name: "warm_signal",
    colors: ["#E69F00", "#D55E00", "#CC79A7", "#000000"]
  },
  {
    name: "field_soft",
    colors: ["#009E73", "#56B4E9", "#E69F00", "#999999"]
  },
  {
    name: "mono_ink",
    colors: ["#000000", "#4A4A4A", "#0072B2"]
  }
];
var MIN_PALETTE_COLORS = 2;
var MAX_PALETTE_COLORS = 7;
var SAFE_PACK_COLORS = new Set(
  PALETTE_PRESETS.flatMap((preset) => preset.colors.map((color) => color.toUpperCase()))
);
function isSafeHexColor(color) {
  return /^#[0-9a-fA-F]{6}$/.test(color);
}

// src/core/packs/defaults.ts
var DEFAULT_THEMES = [
  {
    id: "mobilita",
    label: { it: "mobilit\xE0", en: "mobility" },
    categories: ["mobilit\xE0", "trasporti", "strade", "traffico"],
    keywords: ["bici", "ciclabile", "autobus", "treno", "strada", "traffico", "parcheggio", "marciapiede", "bus", "traffic", "bike", "street", "train", "parking"]
  },
  {
    id: "accessibilita",
    label: { it: "accessibilit\xE0", en: "accessibility" },
    categories: ["accessibilit\xE0", "barriere", "disabilit\xE0"],
    keywords: ["accesso", "accessibile", "disabile", "sedia a rotelle", "rampa", "ascensore", "barriera", "gradini", "wheelchair", "ramp", "stairs", "accessible"]
  },
  {
    id: "sicurezza",
    label: { it: "sicurezza percepita", en: "perceived safety" },
    categories: ["sicurezza percepita", "illuminazione"],
    keywords: ["sicurezza", "paura", "buio", "illuminazione", "lampioni", "notte", "sicuro", "safety", "dark", "lights", "night", "unsafe"]
  },
  {
    id: "commercio",
    label: { it: "commercio", en: "commerce" },
    categories: ["commercio", "negozi", "mercato"],
    keywords: ["negozio", "mercato", "bottega", "vendita", "commercianti", "shop", "market", "store", "business"]
  },
  {
    id: "cultura",
    label: { it: "cultura", en: "culture" },
    categories: ["cultura", "patrimonio", "festa"],
    keywords: ["cultura", "teatro", "festival", "festa", "musica", "chiesa", "monumento", "culture", "music", "church"]
  },
  {
    id: "servizi",
    label: { it: "servizi pubblici", en: "public services" },
    categories: ["servizi pubblici", "sanit\xE0", "scuola"],
    keywords: ["servizi", "scuola", "ospedale", "medico", "ufficio", "posta", "biblioteca", "school", "hospital", "service", "clinic"]
  },
  {
    id: "memoria",
    label: { it: "memoria", en: "memory" },
    categories: ["memoria", "storia", "passato"],
    keywords: ["memoria", "ricordo", "passato", "storia", "prima", "memory", "remember", "past", "history", "once"]
  },
  {
    id: "acqua",
    label: { it: "acqua", en: "water" },
    categories: ["acqua", "mare", "costa"],
    keywords: ["acqua", "mare", "costa", "spiaggia", "porto", "fontana", "water", "sea", "coast", "port", "beach"]
  },
  {
    id: "lavoro",
    label: { it: "lavoro", en: "work" },
    categories: ["lavoro", "occupazione"],
    keywords: ["lavoro", "disoccupazione", "turno", "stipendio", "work", "job", "shift", "salary", "unemployment"]
  }
];
var DEFAULT_FABRIC = {
  defaultMode: "filaments",
  defaultOpacity: 0.55,
  palette: PALETTE_PRESETS[1],
  curvature: 0.35,
  fieldBandMeters: 450,
  fieldBandMinutes: 8,
  nodeScale: 1,
  thickness: 1,
  halo: 0.4,
  labelZoom: 16,
  proximityMeters: 450
};
function defaultCopy(title, subtitle) {
  return {
    title,
    subtitle,
    emptyState: {
      it: "Nessuna storia su questo filtro in quest\u2019area: il vuoto \xE8 un dato, non una mappa vuota.",
      en: "No story matches this filter in this area: the gap is data, not an empty map."
    },
    sparseState: {
      it: "Poche storie per questo stato: il fabric mostra ci\xF2 che pu\xF2 e dichiara l\u2019insufficienza.",
      en: "Few stories for this state: the fabric shows what it can and declares the shortfall."
    }
  };
}

// src/core/packs/seeds.ts
function themes() {
  return DEFAULT_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords]
  }));
}
function beirutThemes() {
  return BEIRUT_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords]
  }));
}
var NAPOLI_THEMES = [
  {
    id: "street_art",
    label: { it: "street art e murales", en: "street art & murals" },
    categories: ["street art", "murales", "murale", "graffiti", "writing"],
    keywords: ["street art", "murales", "murale", "graffiti", "writing", "muro dipinto", "muri", "mural", "walls"]
  },
  {
    id: "arte_pubblica",
    label: { it: "arte nello spazio pubblico", en: "art in public space" },
    categories: ["arte pubblica", "arte nello spazio pubblico", "installazione", "scultura"],
    keywords: ["arte pubblica", "spazio pubblico", "installazione", "scultura", "monumento", "piazza", "pubblico", "public art", "installation", "sculpture"]
  },
  {
    id: "urban_design",
    label: { it: "design urbano e spazio pubblico", en: "urban design & public space" },
    categories: ["urban design", "design urbano", "architettura", "arredo urbano", "spazio pubblico"],
    keywords: ["urban design", "design urbano", "architettura", "arredo urbano", "panchina", "marciapiede", "piazza", "parco", "cortile", "cantiere", "architecture", "public space", "bench", "square", "park"]
  },
  {
    id: "festival",
    label: { it: "festival e rassegne", en: "festivals & programmes" },
    categories: ["festival", "rassegna", "rassegne", "festival diffuso"],
    keywords: ["festival", "rassegna", "programma", "edizione", "pluriennale", "festival diffuso", "programme", "edition", "annual", "biennial"]
  },
  {
    id: "attivita_culturali",
    label: { it: "attivit\xE0 culturali", en: "cultural activities" },
    categories: ["attivit\xE0 culturali", "cultura", "teatro", "cinema", "laboratorio", "musica"],
    keywords: ["attivit\xE0", "culturale", "teatro", "cinema", "laboratorio", "workshop", "musica", "concerto", "mostra", "visita", "culture", "theatre", "cinema", "music", "exhibition"]
  },
  {
    id: "azioni_istantanee",
    label: { it: "azioni istantanee", en: "instant actions" },
    categories: ["azione istantanea", "azione", "azione pubblica", "azione privata", "sopralluogo"],
    keywords: ["azione", "istantanea", "pulizia", "sessione", "ritrovo", "collettiva", "collettivo", "privata", "pubblica", "sopralluogo", "action", "instant", "clean-up", "meeting", "private", "public"]
  },
  {
    id: "comunita_partecipazione",
    label: { it: "comunit\xE0 e partecipazione", en: "community & participation" },
    categories: ["comunit\xE0", "partecipazione", "quartiere", "abitanti"],
    keywords: ["comunit\xE0", "partecipazione", "quartiere", "abitanti", "residenti", "collettivo", "assemblea", "community", "participation", "neighbourhood", "residents"]
  },
  {
    id: "memoria_urbana",
    label: { it: "memoria e patrimonio di quartiere", en: "memory & neighbourhood heritage" },
    categories: ["memoria", "patrimonio", "storia", "identit\xE0"],
    keywords: ["memoria", "patrimonio", "storia", "identit\xE0", "passato", "tradizione", "heritage", "memory", "history", "identity"]
  }
];
function napoliThemes() {
  return NAPOLI_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords]
  }));
}
var DAMASCUS_THEMES = [
  {
    id: "potere_e_continuita",
    label: { it: "potere e continuit\xE0", en: "power and continuity" },
    categories: ["potere", "continuit\xE0", "regime", "Asad", "Makhluf"],
    keywords: ["potere", "continuit\xE0", "regime", "Asad", "Makhluf", "Sharaa", "Baath", "stato", "governo", "intelligence", "power", "continuity", "state"]
  },
  {
    id: "quartieri_e_periferia",
    label: { it: "quartieri e periferia", en: "neighbourhoods and periphery" },
    categories: ["quartieri", "periferia", "campagne", "circonvallazione"],
    keywords: ["quartiere", "quartieri", "periferia", "circonvallazione", "sobborgo", "campagne", "Ghuta", "Jobar", "Qabun", "Yarmuk", "Jaramana", "periphery", "neighbourhood"]
  },
  {
    id: "minoranze_e_mosaico",
    label: { it: "minoranze e mosaico sociale", en: "minorities and social mosaic" },
    categories: ["minoranze", "cristiani", "ebrei", "alawiti", "mosaico"],
    keywords: ["minoranza", "minoranze", "cristiani", "cristiano", "ebrei", "ebreo", "sinagoga", "alawiti", "sciiti", "mosaico", "comunit\xE0", "minorities", "Christians", "Jews", "Alawites"]
  },
  {
    id: "acqua_e_barada",
    label: { it: "acqua e Barada", en: "water and Barada" },
    categories: ["Barada", "acqua", "fiume", "canali", "oasi"],
    keywords: ["Barada", "fiume", "acqua", "canale", "canali", "oasi", "irrigazione", "water", "river"]
  },
  {
    id: "memoria_e_carcere",
    label: { it: "memoria, carcere e sparizioni", en: "memory, prison and disappearances" },
    categories: ["carcere", "prigione", "sparizioni", "memoria", "Mukhabarat"],
    keywords: ["carcere", "prigione", "detenuto", "detenuti", "spariti", "sparizione", "Mukhabarat", "sezione", "tortura", "memoria", "prison", "detention", "memory"]
  },
  {
    id: "patrimonio_e_ricostruzione",
    label: { it: "patrimonio e ricostruzione", en: "heritage and reconstruction" },
    categories: ["patrimonio", "ricostruzione", "citt\xE0 vecchia", "suq", "patrimonio storico"],
    keywords: ["patrimonio", "ricostruzione", "citt\xE0 vecchia", "suq", "moschea", "mosaico", "mosaici", "khan", "heritage", "reconstruction", "old city"]
  },
  {
    id: "confini_e_geopolitica",
    label: { it: "confini e geopolitica", en: "borders and geopolitics" },
    categories: ["confini", "geopolitica", "regione", "internazionale"],
    keywords: ["confine", "confini", "geopolitica", "Libano", "Israele", "Turchia", "Iran", "Russia", "sanzioni", "internazionale", "border", "geopolitics", "sanctions"]
  }
];
function damascusThemes() {
  return DAMASCUS_THEMES.map((theme) => ({
    ...theme,
    label: { ...theme.label },
    categories: [...theme.categories],
    keywords: [...theme.keywords]
  }));
}
function fabric(overrides = {}) {
  return {
    ...DEFAULT_FABRIC,
    palette: { ...DEFAULT_FABRIC.palette, colors: [...DEFAULT_FABRIC.palette.colors] },
    ...overrides
  };
}
var BEIRUT_THEMES = [
  {
    id: "varco_aperto_chiuso_informale",
    label: { it: "varco aperto, chiuso, informale", en: "open, closed, informal passage" },
    categories: ["varco", "varchi", "passaggio", "passaggio informale", "soglia", "apertura", "chiusura"],
    keywords: ["varco", "varchi", "passaggio", "passaggio informale", "aperto", "chiuso", "chiusa", "sbarra", "cancello", "recinzione", "muro", "rete", "soglia", "scavalcare", "passare", "opening", "passage", "gate", "closed", "informal", "threshold", "wall", "fence"]
  },
  {
    id: "varco_chi_ha_abitato",
    label: { it: "varco che conosce solo chi ha abitato l\xEC", en: "passage only those who lived there know" },
    categories: ["chi ha abitato", "abitanti", "vicini", "passaggio interno", "memoria del quartiere"],
    keywords: ["chi ha abitato", "abitato", "abitanti", "vicini", "quartiere", "casa", "palazzo", "androne", "cortile", "passaggio interno", "conosce solo", "residenti", "residents", "lived", "neighbours", "neighbors", "local knowledge"]
  },
  {
    id: "scala_scheda",
    label: { it: "scala della scheda: locale, nazionale, regionale", en: "card scale: local, national, regional" },
    categories: ["scala locale", "scala nazionale", "scala regionale", "stato", "esercito"],
    keywords: ["locale", "nazionale", "regionale", "stato", "esercito", "ambasciata", "presidente", "politica", "citt\xE0", "paese", "scala", "local", "national", "regional", "state", "army", "embassy", "president", "politics"]
  },
  {
    id: "parking_mode",
    label: { it: "attivit\xE0 in \u201Cparking mode\u201D", en: "activity in \u201Cparking mode\u201D" },
    categories: ["parking mode", "attivit\xE0 sospesa", "in attesa", "chiuso"],
    keywords: ["parking mode", "parcheggio", "parcheggiata", "chiuso", "chiusa", "mezza capacit\xE0", "in attesa", "sospeso", "negozio", "attivit\xE0", "hotel", "commissariato", "biblioteca", "generatore", "batterie", "standby", "waiting", "half capacity", "shop", "business"]
  },
  {
    id: "confine_sopra_testa",
    label: { it: "confine che passa sopra la testa, come il drone a Manara", en: "border passing overhead, like the drone at Manara" },
    categories: ["confine", "drone", "sorvolo", "sorveglianza"],
    keywords: ["confine", "confini", "drone", "sorvolo", "cielo", "sopra la testa", "sorveglianza", "aereo", "elicottero", "manara", "border", "overhead", "sky", "surveillance", "checkpoint"]
  }
];
var SEED_PACKS = [
  {
    id: "scicli_demo",
    name: "Scicli",
    territoryId: "scicli",
    territory: { bbox: [36.72, 14.6, 36.86, 14.82], center: [36.7931, 14.7075], zoom: 14 },
    themes: themes(),
    eventTemplates: [],
    events: [
      "scicli_cavalcata_san_giuseppe",
      "scicli_settimana_santa",
      "scicli_madonna_milizie",
      "scicli_macc",
      "scicli_taranta_sicily_fest",
      "scicli_memorial_peppe_greco",
      "scicli_infiorata_cavallo"
    ],
    includeNational: false,
    fabric: fabric(),
    copy: {
      title: { it: "Scicli", en: "Scicli" },
      subtitle: {
        it: "Le strade di Scicli, tra barocco, mare e vita quotidiana: una lettura per temi, date e relazioni.",
        en: "The streets of Scicli, between baroque, sea and everyday life: a reading by themes, dates and relations."
      },
      emptyState: {
        it: "Nessuna storia di Scicli corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.",
        en: "No Scicli story matches this filter. The rest of the zone stays visible, attenuated."
      },
      sparseState: {
        it: "Poche storie a Scicli per questo stato: il fabric mostra ci\xF2 che pu\xF2 e dichiara l\u2019insufficienza.",
        en: "Few Scicli stories for this state: the fabric shows what it can and declares the shortfall."
      }
    },
    defaults: {}
  },
  {
    id: "beirut_demo",
    name: "Beirut",
    territoryId: "beirut",
    territory: { bbox: [33.82, 35.43, 33.96, 35.58], center: [33.8938, 35.5018], zoom: 13 },
    themes: beirutThemes(),
    eventTemplates: [],
    events: [
      "beirut_chants",
      "beirut_al_bustan",
      "beirut_spring_festival",
      "beirut_design_week",
      "beirut_fete_de_la_musique",
      "beirut_marathon",
      "beirut_jazz_festival",
      "national_baalbeck",
      "national_byblos",
      "national_beiteddine"
    ],
    includeNational: true,
    fabric: fabric({ proximityMeters: 2500 }),
    copy: {
      title: { it: "Beirut", en: "Beirut" },
      subtitle: {
        it: "Beirut, tra Mediterraneo, ricostruzione e memoria: una lettura per temi, date e relazioni.",
        en: "Beirut, between the Mediterranean, reconstruction and memory: a reading by themes, dates and relations."
      },
      emptyState: {
        it: "Nessuna storia di Beirut corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.",
        en: "No Beirut story matches this filter. The rest of the zone stays visible, attenuated."
      },
      sparseState: {
        it: "Poche storie a Beirut per questo stato: il fabric mostra ci\xF2 che pu\xF2 e dichiara l\u2019insufficienza.",
        en: "Few Beirut stories for this state: the fabric shows what it can and declares the shortfall."
      }
    },
    defaults: {}
  },
  {
    id: "damasco_demo",
    name: "Damasco",
    territoryId: "damasco",
    territory: { bbox: [33.42, 36.15, 33.6, 36.45], center: [33.5111, 36.3064], zoom: 13 },
    themes: damascusThemes(),
    eventTemplates: [],
    events: [],
    includeNational: false,
    fabric: fabric({ proximityMeters: 2500 }),
    copy: {
      title: { it: "Damasco", en: "Damascus" },
      subtitle: {
        it: "Damasco, crocevia millenario nello spazio euro-asiatico: una lettura per temi, luoghi e relazioni.",
        en: "Damascus, a millennial crossroads in the Euro-Asian space: a reading by themes, places and relations."
      },
      emptyState: {
        it: "Nessuna storia di Damasco corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.",
        en: "No Damascus story matches this filter. The rest of the zone stays visible, attenuated."
      },
      sparseState: {
        it: "Poche storie di Damasco per questo stato: il fabric mostra ci\xF2 che pu\xF2 e dichiara l\u2019insufficienza.",
        en: "Few Damascus stories for this state: the fabric shows what it can and declares the shortfall."
      }
    },
    defaults: {}
  },
  {
    id: "napoli_est_demo",
    name: "Napoli Est \xB7 arte urbana e festival",
    territoryId: "napoli_est",
    territory: { bbox: [40.78, 14.22, 40.91, 14.42], center: [40.8456, 14.3288], zoom: 13 },
    themes: napoliThemes(),
    eventTemplates: [],
    events: [
      "napoli_est_festival_arte_pubblica",
      "napoli_est_design_urbano_aperto",
      "napoli_est_festival_comunita",
      "napoli_est_cinema_cortili",
      "napoli_est_azione_murales",
      "napoli_est_azione_pulizia",
      "napoli_est_azione_privata_sopralluogo"
    ],
    includeNational: false,
    fabric: fabric(),
    copy: {
      title: { it: "Napoli Est \xB7 arte urbana, design e festival", en: "East Naples \xB7 urban art, design & festivals" },
      subtitle: {
        it: "Barra, Ponticelli e San Giovanni a Teduccio: festival pluriennali, attivit\xE0 culturali e azioni istantanee, pubbliche e private.",
        en: "Barra, Ponticelli and San Giovanni a Teduccio: pluriannual festivals, cultural activities and instant actions, public and private."
      },
      emptyState: {
        it: "Nessuna storia di Napoli Est corrisponde a questo filtro. Il resto della zona resta visibile, attenuato.",
        en: "No East Naples story matches this filter. The rest of the zone stays visible, attenuated."
      },
      sparseState: {
        it: "Poche storie a Napoli Est per questo stato: il fabric mostra ci\xF2 che pu\xF2 e dichiara l\u2019insufficienza.",
        en: "Few East Naples stories for this state: the fabric shows what it can and declares the shortfall."
      }
    },
    defaults: { mode: "field" }
  }
];
var SEED_PACK_IDS = new Set(SEED_PACKS.map((pack) => pack.id));

// src/assist-urban/story-themes.ts
var BEIRUT_SUGGESTED_THEMES = BEIRUT_THEMES.map((theme) => ({
  id: theme.id,
  it: theme.label.it,
  en: theme.label.en
}));
var DAMASCUS_SUGGESTED_THEMES = DAMASCUS_THEMES.map((theme) => ({
  id: theme.id,
  it: theme.label.it,
  en: theme.label.en
}));
var ALL_SUGGESTED_THEMES = [...BEIRUT_SUGGESTED_THEMES, ...DAMASCUS_SUGGESTED_THEMES];
var MAX_STORY_THEMES = 8;
function fold(value) {
  return value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
}
function matchSuggestedTheme(value, suggestions = ALL_SUGGESTED_THEMES) {
  const folded = fold(value);
  if (!folded) return null;
  return suggestions.find((theme) => fold(theme.id) === folded || fold(theme.it) === folded || fold(theme.en) === folded) ?? null;
}
function normalizeStoryTheme(raw, suggestions = ALL_SUGGESTED_THEMES) {
  if (typeof raw !== "string") return null;
  const clean = raw.replace(/\s+/g, " ").trim().slice(0, 60);
  if (clean.length < 2) return null;
  const suggested = matchSuggestedTheme(clean, suggestions);
  return suggested ? suggested.id : clean;
}

// src/assist-urban/story.ts
var MAX_TEXT = 4e3;
var KINDS = /* @__PURE__ */ new Set(["image", "video", "audio", "text"]);
async function publishStory(noteRaw, consentRaw) {
  const note = noteRaw ?? {};
  const consent = consentRaw ?? {};
  if (typeof note.text !== "string" || note.text.trim().length === 0) {
    throw new Error("story text required");
  }
  const hasCoords = typeof note.lat === "number" && typeof note.lon === "number";
  const decision = validateConsent(hasCoords, { ...consent, allow_dispatch: true });
  if (!decision.accepted) throw new Error(decision.reason);
  const { text, removed } = scrubText(note.text.slice(0, MAX_TEXT));
  let scrubbed = removed;
  const media = Array.isArray(note.media) ? note.media.filter((m) => m && typeof m.id === "string" && /^[a-f0-9]{18}$/.test(m.id) && KINDS.has(String(m.kind)) && Number.isFinite(m.size) && m.size >= 0).slice(0, 12).map((m) => {
    const timelineRaw = typeof m.timeline === "string" ? m.timeline.slice(0, 120) : "";
    const timelineScrub = timelineRaw.trim() ? scrubText(timelineRaw) : null;
    if (timelineScrub) scrubbed += timelineScrub.removed;
    const timeline = timelineScrub?.text.trim().slice(0, 40) || void 0;
    const captionRaw = typeof m.caption === "string" ? m.caption.slice(0, 200) : "";
    const captionScrub = captionRaw.trim() ? scrubText(captionRaw) : null;
    if (captionScrub) scrubbed += captionScrub.removed;
    const caption = captionScrub?.text.trim().slice(0, 80) || void 0;
    return {
      id: m.id,
      kind: m.kind,
      size: Math.min(m.size, 50 * 1024 * 1024),
      ...timeline ? { timeline } : {},
      ...caption ? { caption } : {}
    };
  }) : [];
  const total = media.reduce((n, m) => n + m.size, 0);
  if (total > 50 * 1024 * 1024) throw new Error("media budget exceeded (50 MB)");
  const comparative = note.comparative === true;
  if (comparative) {
    if (media.length < 2) throw new Error("comparative stories need at least 2 media items");
    const timelines = new Set(media.map((m) => (m.timeline ?? "").toLowerCase()).filter(Boolean));
    if (timelines.size < 2) throw new Error("comparative stories need at least 2 different timelines");
  }
  const id = "st_" + randomHex(8);
  const ts = typeof note.ts === "string" ? note.ts : (/* @__PURE__ */ new Date()).toISOString();
  const lang = ["en", "fr", "it"].includes(note.lang ?? "") ? note.lang : "it";
  const dz = typeof note.dz === "string" && /^[a-z0-9][a-z0-9_-]{1,63}$/.test(note.dz) ? note.dz : null;
  const cleanTranslations = sanitizeTranslations(note.translations);
  scrubbed += cleanTranslations.removed;
  const translationStatus = sanitizeTranslationStatus(note.translations_status);
  const themes2 = [];
  if (Array.isArray(note.themes)) {
    for (const raw of note.themes.slice(0, 24)) {
      if (typeof raw !== "string") continue;
      const cleanTheme = scrubText(raw.trim().replace(/\s+/g, " ").slice(0, 120));
      scrubbed += cleanTheme.removed;
      const normalized = normalizeStoryTheme(cleanTheme.text);
      if (!normalized) continue;
      if (themes2.some((theme) => theme.toLowerCase() === normalized.toLowerCase())) continue;
      themes2.push(normalized);
      if (themes2.length >= MAX_STORY_THEMES) break;
    }
  }
  let area;
  if (typeof note.area === "string" && note.area.trim()) {
    const cleanArea = scrubText(note.area.trim().replace(/\s+/g, " ").slice(0, 120));
    scrubbed += cleanArea.removed;
    area = cleanArea.text.replace(/\s+/g, " ").trim().slice(0, 80) || void 0;
  }
  let chapter;
  if (typeof note.chapter === "string" && note.chapter.trim()) {
    const cleanChapter = scrubText(note.chapter.trim().replace(/\s+/g, " ").slice(0, 120));
    scrubbed += cleanChapter.removed;
    chapter = cleanChapter.text.replace(/\s+/g, " ").trim().slice(0, 100) || void 0;
  }
  let geo = null;
  if (decision.geoModeDispatch === "grid" && hasCoords) {
    const ob = obfuscatePoint(note.lat, note.lon, consent.geo_resolution ?? 8);
    geo = { index: ob.index, res: consent.geo_resolution ?? 8 };
  } else if ((consent.geo_mode === "grid" || consent.geo_mode === "exact") && note.geo_index) {
    geo = validGeoIndex(note.geo_index);
  }
  const story = {
    id,
    author_pseudonym: await pseudonym(note.note_id || id),
    text,
    text_hash: await textHash(text),
    lang,
    ts,
    geo,
    dz,
    ...area ? { area } : {},
    ...chapter ? { chapter } : {},
    ...themes2.length > 0 ? { themes: themes2 } : {},
    comparative,
    media,
    scrubbed_terms: scrubbed,
    ...Object.keys(cleanTranslations.value).length > 0 ? { translations: cleanTranslations.value } : {},
    ...Object.keys(translationStatus).length > 0 ? { translations_status: translationStatus } : {}
  };
  if (JSON.stringify(story).match(/"(?:lat|lon|latitude|longitude)"\s*:/)) {
    throw new Error("coordinate-like keys must never be published");
  }
  return { story, integrity: { pii_scrubbed: true, geo_mode: geo ? "grid" : "none", scrubbed_terms: scrubbed } };
}
var TRANSLATION_LANGS = ["it", "en", "ar"];
function sanitizeTranslationStatus(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const language of TRANSLATION_LANGS) {
    const value = raw[language];
    if (value === "reviewed" || value === "unreviewed") out[language] = value;
  }
  return out;
}
function sanitizeTranslations(raw) {
  const value = {};
  if (!raw || typeof raw !== "object") return { value, removed: 0 };
  let removed = 0;
  for (const language of TRANSLATION_LANGS) {
    const candidate = raw[language];
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    const scrubbed = scrubText(trimmed.slice(0, MAX_TEXT));
    removed += scrubbed.removed;
    if (scrubbed.text.trim()) value[language] = scrubbed.text;
  }
  return { value, removed };
}
function randomHex(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
function validGeoIndex(raw) {
  if (!raw || typeof raw.index !== "string") return null;
  const match = raw.index.match(/^gr_r([5-9])_(-?\d{1,3}\.\d{4})_(-?\d{1,3}\.\d{4})$/);
  if (!match) return null;
  const lat = Number(match[2]);
  const lon = Number(match[3]);
  if (Math.abs(lat) > 90.01 || Math.abs(lon) > 180.01) return null;
  return { index: raw.index, res: Number(match[1]) };
}

// netlify/functions/lib/stories.ts
var STORIES_STORE = "assist-urban-stories";
var MAX_STORED_STORIES = 48;
var DZ_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
function normalizeDz(value) {
  if (typeof value !== "string") return null;
  return DZ_RE.test(value) ? value : null;
}
function storyPrefix(dz) {
  return `dz:${dz}:`;
}
function storyKey(story, now = Date.now()) {
  return `${storyPrefix(story.dz ?? "none")}${String(now).padStart(13, "0")}:${story.id}`;
}
function newestFirst(items) {
  return items.slice().reverse();
}

// netlify/functions/story.ts
var MEDIA_STORE = "assist-urban-media";
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function curatorSecret() {
  const proc = globalThis.process;
  return proc?.env?.CURATOR_TOKEN?.trim() ?? "";
}
function makeDeleteToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
var story_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") {
    const dz = normalizeDz(new URL(req.url).searchParams.get("dz"));
    if (!dz) return json(400, { error: "valid dz required" });
    try {
      const store = getStore(STORIES_STORE, { consistency: "strong" });
      const listed = await store.list({ prefix: storyPrefix(dz) });
      const keys = listed.blobs.map((blob) => blob.key).slice(-MAX_STORED_STORIES);
      const stories = [];
      for (const key of keys) {
        const stored = await store.get(key, { type: "json" });
        if (stored && stored.dz === dz) {
          const { editToken: _editToken, ...story } = stored;
          stories.push(story);
        }
      }
      return json(200, { stories: newestFirst(stories) });
    } catch (err) {
      return json(503, { error: "story storage unavailable", detail: messageOf(err) });
    }
  }
  if (req.method === "DELETE") {
    try {
      const body = await req.json();
      const id = typeof body.id === "string" ? body.id : "";
      const dz = normalizeDz(body.dz);
      const token3 = typeof body.token === "string" ? body.token : "";
      const curatorToken = typeof body.curatorToken === "string" ? body.curatorToken : "";
      if (!/^st_[a-f0-9]{16}$/.test(id) || !dz || !token3 && !curatorToken) {
        return json(400, { error: "id, dz and token required" });
      }
      const store = getStore(STORIES_STORE, { consistency: "strong" });
      const listed = await store.list({ prefix: storyPrefix(dz) });
      const key = listed.blobs.map((blob) => blob.key).find((candidate) => candidate.endsWith(`:${id}`));
      if (!key) return json(404, { error: "story not found" });
      const stored = await store.get(key, { type: "json" });
      const authorOk = !!stored?.editToken && !!token3 && stored.editToken === token3;
      const secret = curatorSecret();
      const curatorOk = secret.length >= 8 && curatorToken === secret;
      if (!stored || !authorOk && !curatorOk) {
        return json(403, { error: "not allowed" });
      }
      await store.delete(key);
      if (stored.media.length > 0) {
        try {
          const mediaStore = getStore(MEDIA_STORE, { consistency: "strong" });
          for (const media of stored.media) await mediaStore.delete(`media:${media.id}`);
        } catch {
        }
      }
      return json(200, { deleted: true, id });
    } catch (err) {
      return json(500, { error: messageOf(err) });
    }
  }
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  try {
    const body = await req.json();
    const out = await publishStory(body?.note, body?.consent);
    const editToken = makeDeleteToken();
    await persistStory({ ...out.story, editToken }).catch(() => void 0);
    return json(200, { ...out, editToken });
  } catch (err) {
    const message = messageOf(err);
    const status = /consent|required|budget/i.test(message) ? 422 : 500;
    return json(status, { error: message });
  }
};
async function persistStory(story) {
  const store = getStore(STORIES_STORE, { consistency: "strong" });
  const dz = story.dz ?? "none";
  await store.setJSON(storyKey(story), story);
  const listed = await store.list({ prefix: storyPrefix(dz) });
  const keys = listed.blobs.map((blob) => blob.key);
  const excess = keys.slice(0, Math.max(0, keys.length - MAX_STORED_STORIES));
  for (const key of excess) await store.delete(key);
}
function messageOf(err) {
  return err instanceof Error ? err.message : "story failure";
}
function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" }
  });
}

// src/assist-urban/zone-geometry.ts
var MIN_ZONE_VERTICES = 4;
var MAX_ZONE_VERTICES = 64;
var EUPS = 1e-9;
function geometryToLatLngs(geometry) {
  const ring = geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const points = [];
  for (const coordinate of ring) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) continue;
    const lng = Number(coordinate[0]);
    const lat = Number(coordinate[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    points.push([lat, lng]);
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first[0] - last[0]) < EUPS && Math.abs(first[1] - last[1]) < EUPS) points.pop();
  }
  return points;
}
function latLngsToGeometry(ring) {
  const closed = ring.length > 0 ? [...ring, ring[0]] : [];
  return { type: "Polygon", coordinates: [closed.map(([lat, lng]) => [lng, lat])] };
}
function simplifyOrthogonalRing(points) {
  const out = [];
  for (const point of points) {
    const previous = out[out.length - 1];
    if (previous && Math.abs(previous[0] - point[0]) < EUPS && Math.abs(previous[1] - point[1]) < EUPS) continue;
    out.push([point[0], point[1]]);
  }
  let changed = true;
  while (changed && out.length >= 3) {
    changed = false;
    for (let index = 0; index < out.length; index += 1) {
      const count = out.length;
      if (count <= 3) break;
      const prev = out[(index - 1 + count) % count];
      const curr = out[index];
      const next = out[(index + 1) % count];
      const sameLat = Math.abs(prev[0] - curr[0]) < EUPS && Math.abs(curr[0] - next[0]) < EUPS;
      const sameLng = Math.abs(prev[1] - curr[1]) < EUPS && Math.abs(curr[1] - next[1]) < EUPS;
      if (sameLat || sameLng) {
        out.splice(index, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}
function isOrthogonalRing(ring) {
  if (ring.length < MIN_ZONE_VERTICES) return false;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const horizontal = Math.abs(a[0] - b[0]) < EUPS && Math.abs(a[1] - b[1]) > EUPS;
    const vertical = Math.abs(a[1] - b[1]) < EUPS && Math.abs(a[0] - b[0]) > EUPS;
    if (!horizontal && !vertical) return false;
  }
  return true;
}
function orientation(a, b, c) {
  const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return Math.abs(value) < EUPS ? 0 : value > 0 ? 1 : -1;
}
function onSegment(a, b, p) {
  return Math.min(a[0], b[0]) - EUPS <= p[0] && p[0] <= Math.max(a[0], b[0]) + EUPS && Math.min(a[1], b[1]) - EUPS <= p[1] && p[1] <= Math.max(a[1], b[1]) + EUPS;
}
function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;
  return false;
}
function isSimpleRing(ring) {
  const count = ring.length;
  for (let i = 0; i < count; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % count];
    for (let j = i + 1; j < count; j += 1) {
      if (j === i || (j + 1) % count === i || (i + 1) % count === j) continue;
      const c = ring[j];
      const d = ring[(j + 1) % count];
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}
function polygonAreaKm2(ring) {
  if (ring.length < 3) return 0;
  const meanLat = ring.reduce((sum2, point) => sum2 + point[0], 0) / ring.length;
  const kmPerLat = 110.574;
  const kmPerLng = 111.32 * Math.cos(meanLat * Math.PI / 180);
  let sum = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const ax = a[1] * kmPerLng;
    const ay = a[0] * kmPerLat;
    const bx = b[1] * kmPerLng;
    const by = b[0] * kmPerLat;
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}
function validateZoneRing(ring) {
  if (ring.length < MIN_ZONE_VERTICES || ring.length > MAX_ZONE_VERTICES) return "vertices";
  if (!isOrthogonalRing(ring)) return "straight";
  if (!isSimpleRing(ring)) return "simple";
  if (polygonAreaKm2(ring) < 1e-4) return "area";
  return null;
}
function sanitizeZoneGeometry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw;
  if (candidate.type !== "Polygon" || !Array.isArray(candidate.coordinates) || !Array.isArray(candidate.coordinates[0])) return null;
  for (const coordinate of candidate.coordinates[0]) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) return null;
    const lng = Number(coordinate[0]);
    const lat = Number(coordinate[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  }
  const ring = geometryToLatLngs(candidate);
  const simplified = simplifyOrthogonalRing(ring);
  if (validateZoneRing(simplified)) return null;
  return latLngsToGeometry(simplified);
}

// src/assist-urban/pipeline/dramaturgical-zones.ts
var SEED_ZONES = [
  {
    id: "scicli",
    name: "Scicli",
    label: "Scicli",
    status: "coming",
    city: "Scicli",
    origin: "curated",
    focus: {
      it: "le strade di Scicli, tra barocco, mare e vita quotidiana",
      en: "the streets of Scicli, between baroque, sea and everyday life"
    },
    center: [36.7931, 14.7075],
    zoom: 15,
    themeHint: {
      it: "i vicoli del centro storico, la costa e i luoghi che chiedono di essere raccontati",
      en: "the alleys of the old town, the coast and the places asking to be told"
    },
    presets: [
      {
        label: "IT \xB7 il centro storico",
        lang: "it",
        text: "Nel centro storico di Scicli, tra i vicoli e le facciate barocche, c'\xE8 un angolo che nessuno attraversa pi\xF9. Da bambino ci passavo ogni giorno: oggi chiedo cosa lo abbia fatto diventare invisibile."
      },
      {
        label: "IT \xB7 la costa",
        lang: "it",
        text: "La strada verso la costa di Scicli cambia a ogni stagione: d'estate \xE8 piena di gente, d'inverno resta un nastro vuoto. Chi la abita tutto l'anno sa cosa manca."
      },
      {
        label: "EN \xB7 a street memory",
        lang: "en",
        text: "There is a street in Scicli where the same three neighbours have met every evening for forty years. The benches are gone now. The conversation is not."
      }
    ]
  },
  {
    id: "napoli_est",
    name: "Napoli Est \xB7 arte urbana e festival",
    label: "Napoli Est",
    status: "active",
    city: "Napoli",
    origin: "curated",
    focus: {
      it: "Design urbano, street art, arte nello spazio pubblico e festival: Barra, Ponticelli e San Giovanni a Teduccio",
      en: "Urban design, street art, art in public space and festivals: Barra, Ponticelli and San Giovanni a Teduccio"
    },
    center: [40.8456, 14.3288],
    zoom: 13,
    themeHint: {
      it: "festival pluriennali, attivit\xE0 culturali e azioni istantanee pubbliche e private",
      en: "pluriannual festivals, cultural activities and instant actions, public and private"
    },
    presets: [
      {
        label: "IT \xB7 festival pluriennale",
        lang: "it",
        text: "Il festival di arte pubblica di Napoli Est attraversa Barra, Ponticelli e San Giovanni a Teduccio: le date cambiano ogni anno, il percorso dei luoghi resta."
      },
      {
        label: "IT \xB7 azione istantanea",
        lang: "it",
        text: "Un pomeriggio di pittura condivisa su un muro di quartiere: si parte dal ritrovo, si sceglie insieme il segno da lasciare, si documenta ci\xF2 che resta."
      },
      {
        label: "EN \xB7 public art",
        lang: "en",
        text: "A mural is never only paint: it is a negotiation between residents, artists and the street. I want to record where that negotiation happened and what it changed."
      }
    ],
    closed: false,
    curator: {
      it: "Progetto editoriale a cura di Danilo Capasso \xB7 MUSI-CO",
      en: "Editorial project curated by Danilo Capasso \xB7 MUSI-CO"
    },
    suggestedThemes: [
      "street_art",
      "arte_pubblica",
      "urban_design",
      "festival",
      "attivita_culturali",
      "azioni_istantanee",
      "comunita_partecipazione",
      "memoria_urbana"
    ]
  },
  {
    id: "beirut",
    name: "Beirut",
    label: "Beirut",
    status: "active",
    city: "Beirut",
    origin: "curated",
    focus: {
      it: "Beirut, tra Mediterraneo, ricostruzione e memoria",
      en: "Beirut, between the Mediterranean, reconstruction and memory"
    },
    center: [33.8938, 35.5018],
    zoom: 13,
    themeHint: {
      it: "la vita quotidiana a Beirut tra strade, caff\xE8, cantieri e luoghi che chiedono di essere raccontati",
      en: "everyday life in Beirut between streets, caf\xE9s, construction sites and places asking to be told"
    },
    presets: [],
    closed: true,
    curator: {
      it: "Progetto editoriale a cura di Lorenzo Trombetta",
      en: "Editorial project curated by Lorenzo Trombetta"
    },
    suggestedThemes: [
      "varco_aperto_chiuso_informale",
      "varco_chi_ha_abitato",
      "scala_scheda",
      "parking_mode",
      "confine_sopra_testa"
    ]
  },
  {
    id: "damasco",
    name: "Damasco",
    label: "Damasco",
    status: "active",
    city: "Damasco",
    origin: "curated",
    focus: {
      it: "Damasco, crocevia millenario nello spazio euro-asiatico",
      en: "Damascus, a millennial crossroads in the Euro-Asian space"
    },
    center: [33.5111, 36.3064],
    zoom: 13,
    themeHint: {
      it: "la citt\xE0 storica, i quartieri, il potere, le minoranze e la memoria raccontati da chi ci abita",
      en: "the historic city, neighbourhoods, power, minorities and memory told by those who live there"
    },
    presets: [],
    closed: true,
    curator: {
      it: "Progetto editoriale a cura di Lorenzo Trombetta",
      en: "Editorial project curated by Lorenzo Trombetta"
    },
    suggestedThemes: [
      "potere_e_continuita",
      "quartieri_e_periferia",
      "minoranze_e_mosaico",
      "acqua_e_barada",
      "memoria_e_carcere",
      "patrimonio_e_ricostruzione",
      "confini_e_geopolitica"
    ]
  }
];
var SEED_IDS = new Set(SEED_ZONES.map((zone) => zone.id));
function makeZoneId(name) {
  const slug2 = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "zone";
  const bytes = new Uint8Array(2);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `dz_${slug2}_${suffix}`;
}
var MAX_NAME = 60;
var MAX_COPY = 160;
function validateZoneInput(input) {
  if (input.name.trim().length < 2 || input.name.trim().length > MAX_NAME) return "name";
  if (input.city.trim().length < 2 || input.city.trim().length > MAX_NAME) return "city";
  if (input.focusIt.trim().length < 4 || input.focusEn.trim().length < 4) return "focus";
  const lat = Number(input.lat);
  const lon = Number(input.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return "center";
  const zoom = Number(input.zoom);
  if (!Number.isFinite(zoom) || zoom < 1 || zoom > 19) return "zoom";
  if (input.geometry !== void 0 && input.geometry !== null) {
    if (!sanitizeZoneGeometry(input.geometry)) return "geometry";
  }
  if (input.color !== void 0 && input.color !== null && input.color !== "") {
    if (typeof input.color !== "string" || !/^#[0-9a-f]{6}$/i.test(input.color.trim())) return "color";
  }
  return null;
}
function createPilotZone(input) {
  const error = validateZoneInput(input);
  if (error) throw new Error(`invalid zone: ${error}`);
  const name = input.name.trim();
  const city = input.city.trim();
  const focusIt = input.focusIt.trim().slice(0, MAX_COPY);
  const focusEn = input.focusEn.trim().slice(0, MAX_COPY);
  const themeIt = input.themeIt.trim().slice(0, MAX_COPY) || focusIt;
  const themeEn = input.themeEn.trim().slice(0, MAX_COPY) || focusEn;
  const geometry = input.geometry ? sanitizeZoneGeometry(input.geometry) ?? void 0 : void 0;
  const semanticThemes = Array.isArray(input.themes) ? [...new Set(input.themes.filter((value) => typeof value === "string").map((value) => value.trim().slice(0, 60)).filter(Boolean))].slice(0, 8) : [];
  const color = typeof input.color === "string" && /^#[0-9a-f]{6}$/i.test(input.color.trim()) ? input.color.trim().toLowerCase() : void 0;
  return {
    id: makeZoneId(name),
    name,
    label: city && city.toLowerCase() !== name.toLowerCase() ? `${name} \xB7 ${city}` : name,
    status: "active",
    city,
    origin: "pilot",
    focus: { it: focusIt, en: focusEn },
    center: [Number(input.lat), Number(input.lon)],
    zoom: Math.round(Number(input.zoom)),
    themeHint: { it: themeIt, en: themeEn },
    presets: [],
    ...geometry ? { geometry } : {},
    ...semanticThemes.length > 0 ? { semanticThemes } : {},
    ...color ? { color } : {},
    ...input.closed === true ? { closed: true } : {},
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// netlify/functions/zones.ts
var ZONES_STORE = "assist-urban-zones";
var ZONE_PREFIX = "zone:";
var CORS2 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function token() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function normalize(raw) {
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    city: typeof raw.city === "string" ? raw.city : "",
    focusIt: typeof raw.focusIt === "string" ? raw.focusIt : "",
    focusEn: typeof raw.focusEn === "string" ? raw.focusEn : "",
    themeIt: typeof raw.themeIt === "string" ? raw.themeIt : "",
    themeEn: typeof raw.themeEn === "string" ? raw.themeEn : "",
    lat: typeof raw.lat === "number" || typeof raw.lat === "string" ? raw.lat : Number.NaN,
    lon: typeof raw.lon === "number" || typeof raw.lon === "string" ? raw.lon : Number.NaN,
    zoom: typeof raw.zoom === "number" || typeof raw.zoom === "string" ? raw.zoom : Number.NaN,
    ...raw.geometry ? { geometry: raw.geometry } : {},
    ...Array.isArray(raw.themes) ? { themes: raw.themes } : {},
    ...typeof raw.color === "string" ? { color: raw.color } : {},
    ...typeof raw.closed === "boolean" ? { closed: raw.closed } : {}
  };
}
var zones_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS2 });
  try {
    const store = getStore(ZONES_STORE, { consistency: "strong" });
    if (req.method === "GET") {
      const listed = await store.list({ prefix: ZONE_PREFIX });
      const zones = [];
      for (const blob of listed.blobs) {
        const stored = await store.get(blob.key, { type: "json" });
        if (!stored) continue;
        const { editToken: _editToken, ...zone } = stored;
        zones.push(zone);
      }
      zones.sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
      return json2(200, { zones });
    }
    if (req.method === "POST") {
      const body = await req.json();
      const input = normalize(body.zone ?? {});
      const clean = {
        ...input,
        name: scrubText(input.name).text.trim(),
        city: scrubText(input.city).text.trim(),
        focusIt: scrubText(input.focusIt).text.trim(),
        focusEn: scrubText(input.focusEn).text.trim(),
        themeIt: scrubText(input.themeIt).text.trim(),
        themeEn: scrubText(input.themeEn).text.trim(),
        ...input.geometry ? { geometry: input.geometry } : {},
        ...Array.isArray(input.themes) ? { themes: input.themes.map((value) => scrubText(String(value)).text.trim()).filter(Boolean).slice(0, 8) } : {},
        ...typeof input.color === "string" ? { color: input.color } : {},
        ...typeof input.closed === "boolean" ? { closed: input.closed } : {}
      };
      const invalid = validateZoneInput(clean);
      if (invalid) return json2(400, { error: invalid });
      const editingId = typeof body.id === "string" ? body.id : "";
      if (editingId) {
        const editToken2 = typeof body.token === "string" ? body.token : "";
        if (!/^dz_[a-z0-9_]{1,64}$/.test(editingId)) return json2(400, { error: "valid id required" });
        const key = `${ZONE_PREFIX}${editingId}`;
        const existing = await store.get(key, { type: "json" });
        if (!existing) return json2(404, { error: "zone not found" });
        if (editToken2 && existing.editToken && existing.editToken !== editToken2) return json2(403, { error: "not allowed" });
        const built = createPilotZone(clean);
        const zone2 = { ...built, id: existing.id, createdAt: existing.createdAt ?? built.createdAt };
        const keptToken = existing.editToken ?? editToken2;
        await store.setJSON(key, { ...zone2, ...keptToken ? { editToken: keptToken } : {} });
        return json2(200, { zone: zone2, ...keptToken ? { editToken: keptToken } : {} });
      }
      const zone = createPilotZone(clean);
      const editToken = token();
      await store.setJSON(`${ZONE_PREFIX}${zone.id}`, { ...zone, editToken });
      return json2(200, { zone, editToken });
    }
    if (req.method === "DELETE") {
      const body = await req.json();
      const id = typeof body.id === "string" ? body.id : "";
      const editToken = typeof body.token === "string" ? body.token : "";
      if (!/^dz_[a-z0-9_]{1,64}$/.test(id)) return json2(400, { error: "valid id required" });
      const key = `${ZONE_PREFIX}${id}`;
      const stored = await store.get(key, { type: "json" });
      if (!stored) return json2(404, { error: "zone not found" });
      if (editToken && stored.editToken && stored.editToken !== editToken) return json2(403, { error: "not allowed" });
      await store.delete(key);
      return json2(200, { deleted: true, id });
    }
    return json2(405, { error: "method not allowed" });
  } catch (err) {
    return json2(503, { error: err instanceof Error ? err.message : "zone storage failure" });
  }
};
function json2(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS2, "Content-Type": "application/json" }
  });
}

// src/assist-urban/cities.ts
function makeCityId(name) {
  const slug2 = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "city";
  const bytes = new Uint8Array(2);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return `city_${slug2}_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

// netlify/functions/cities.ts
var STORE = "assist-urban-cities";
var PREFIX = "city:";
var CORS3 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
var cities_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS3 });
  try {
    const store = getStore(STORE, { consistency: "strong" });
    if (req.method === "GET") {
      const listed2 = await store.list({ prefix: PREFIX });
      const cities = [];
      for (const blob of listed2.blobs) {
        const city2 = await store.get(blob.key, { type: "json" });
        if (city2) cities.push(city2);
      }
      cities.sort((a, b) => a.name.localeCompare(b.name));
      return json3(200, { cities });
    }
    if (req.method !== "POST") return json3(405, { error: "method not allowed" });
    const body = await req.json();
    const raw = body.city ?? {};
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
    const lat = Number(raw.lat);
    const lon = Number(raw.lon);
    const zoom = Number(raw.zoom);
    if (name.length < 2) return json3(400, { error: "city name required" });
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return json3(400, { error: "valid city coordinates required" });
    }
    const listed = await store.list({ prefix: PREFIX });
    for (const blob of listed.blobs) {
      const existing = await store.get(blob.key, { type: "json" });
      if (existing && existing.name.toLowerCase() === name.toLowerCase()) return json3(200, { city: existing });
    }
    const city = {
      id: makeCityId(name),
      name,
      center: [lat, lon],
      zoom: Number.isFinite(zoom) ? Math.min(16, Math.max(6, Math.round(zoom))) : 12,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await store.setJSON(`${PREFIX}${city.id}`, city);
    return json3(200, { city });
  } catch (err) {
    return json3(503, { error: err instanceof Error ? err.message : "city storage failure" });
  }
};
function json3(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS3, "Content-Type": "application/json" }
  });
}

// netlify/functions/curator.ts
function env(name) {
  const proc = globalThis.process;
  return proc?.env?.[name];
}
function json4(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
async function handler(request) {
  if (request.method !== "POST") return json4(405, { error: "Method not allowed" });
  const text = await request.text();
  if (text.length > 2e3) return json4(413, { error: "request too large" });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json4(400, { error: "invalid JSON body" });
  }
  const password = typeof body.password === "string" ? body.password.trim() : "";
  if (!password) return json4(400, { error: "password required" });
  const secret = env("CURATOR_TOKEN")?.trim() ?? "";
  if (secret.length < 4) return json4(503, { error: "curator password not configured" });
  if (password !== secret) return json4(403, { error: "invalid curator password" });
  return json4(200, { ok: true });
}

// src/core/types.ts
function asLocalized(value, fallback = "") {
  if (typeof value === "string") return { it: value, en: value };
  if (value && typeof value === "object") {
    const raw = value;
    const it = typeof raw.it === "string" ? raw.it : fallback;
    const en = typeof raw.en === "string" ? raw.en : it;
    return { it, en };
  }
  return { it: fallback, en: fallback };
}

// src/core/packs/validate.ts
var ID_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
var MAX_THEMES = 24;
var MAX_KEYWORDS = 32;
var MAX_EVENTS = 100;
var MAX_COPY2 = 400;
function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function cleanString(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function cleanList(value, maxItems, maxLen) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const text = entry.trim().slice(0, maxLen);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}
function parseQuery(value, path, issues) {
  if (value === void 0) return void 0;
  if (!isRecord(value)) {
    issues.push({ code: "pack.defaults.query", path });
    return void 0;
  }
  const kind = value.kind;
  if (kind === "theme" && typeof value.themeId === "string") {
    return { kind: "theme", themeId: value.themeId.trim().slice(0, 64) };
  }
  if (kind === "search" && typeof value.text === "string") {
    return { kind: "search", text: value.text.slice(0, 200) };
  }
  if (kind === "event" && typeof value.eventId === "string") {
    const year = num(value.year);
    return { kind: "event", eventId: value.eventId.trim().slice(0, 64), ...year ? { year } : {} };
  }
  if (kind === "free") {
    const text = typeof value.text === "string" ? value.text.slice(0, 200) : void 0;
    const themeId = typeof value.themeId === "string" ? value.themeId.trim().slice(0, 64) : void 0;
    const eventId = typeof value.eventId === "string" ? value.eventId.trim().slice(0, 64) : void 0;
    const year = num(value.year);
    return { kind: "free", ...text ? { text } : {}, ...themeId ? { themeId } : {}, ...eventId ? { eventId } : {}, ...year ? { year } : {} };
  }
  issues.push({ code: "pack.defaults.query", path });
  return void 0;
}
function parseTheme(value, index, issues) {
  const path = `themes[${index}]`;
  if (!isRecord(value)) {
    issues.push({ code: "pack.theme.object", path });
    return null;
  }
  const id = cleanString(value.id, 64);
  if (!ID_RE.test(id)) issues.push({ code: "pack.theme.id", path: `${path}.id` });
  const label = asLocalized(value.label);
  if (!label.it.trim() || !label.en.trim()) issues.push({ code: "pack.theme.label", path: `${path}.label` });
  const categories = cleanList(value.categories, 12, 80);
  const keywords = cleanList(value.keywords, MAX_KEYWORDS, 80);
  if (!keywords.length && !categories.length) issues.push({ code: "pack.theme.vocabulary", path, params: { index } });
  return {
    id,
    label: { it: label.it.slice(0, 80), en: label.en.slice(0, 80) },
    categories,
    keywords
  };
}
function parsePalette(value, issues, path) {
  const raw = isRecord(value) ? value : {};
  const name = cleanString(raw.name, 40) || "custom";
  const colorsRaw = Array.isArray(raw.colors) ? raw.colors : [];
  const colors = [];
  for (const color of colorsRaw) {
    if (typeof color !== "string") continue;
    const hex = color.trim();
    if (!isSafeHexColor(hex)) {
      issues.push({ code: "pack.fabric.palette.hex", path: `${path}.colors`, params: { color: hex.slice(0, 10) } });
    } else if (!SAFE_PACK_COLORS.has(hex.toUpperCase())) {
      issues.push({ code: "pack.fabric.palette.unsafe", path: `${path}.colors`, params: { color: hex.slice(0, 10) } });
    } else {
      colors.push(hex.toUpperCase());
    }
  }
  if (colors.length < MIN_PALETTE_COLORS) issues.push({ code: "pack.fabric.palette.min", path: `${path}.colors`, params: { min: MIN_PALETTE_COLORS } });
  if (colors.length > MAX_PALETTE_COLORS) issues.push({ code: "pack.fabric.palette.max", path: `${path}.colors`, params: { max: MAX_PALETTE_COLORS } });
  return { name, colors: colors.slice(0, MAX_PALETTE_COLORS) };
}
var RECURRENCE_KINDS = ["annual_month", "annual_easter", "annual_nth_weekday", "fixed"];
var CONFIDENCES = ["verified", "approximate", "client"];
var STATUSES = ["expected", "confirmed", "cancelled", "tbd"];
var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseEventTemplate(value, index, issues) {
  const path = `eventTemplates[${index}]`;
  if (!isRecord(value)) {
    issues.push({ code: "pack.event.object", path });
    return null;
  }
  const id = cleanString(value.id, 64);
  if (!ID_RE.test(id)) issues.push({ code: "pack.event.id", path: `${path}.id` });
  const name = cleanString(value.name, 120);
  if (name.length < 2) issues.push({ code: "pack.event.name", path: `${path}.name` });
  const territory = cleanString(value.territory, 64);
  if (!ID_RE.test(territory)) issues.push({ code: "pack.event.territory", path: `${path}.territory` });
  const scope = value.scope === "national" ? "national" : "local";
  if (value.scope !== "local" && value.scope !== "national") issues.push({ code: "pack.event.scope", path: `${path}.scope` });
  const category = cleanString(value.category, 60);
  if (!category) issues.push({ code: "pack.event.category", path: `${path}.category` });
  const recurrenceRaw = isRecord(value.recurrence) ? value.recurrence : {};
  const kind = RECURRENCE_KINDS.includes(recurrenceRaw.kind) ? recurrenceRaw.kind : null;
  if (!kind) issues.push({ code: "pack.event.recurrence", path: `${path}.recurrence.kind` });
  const rule = cleanString(recurrenceRaw.rule, 200);
  if (rule.length < 3) issues.push({ code: "pack.event.rule", path: `${path}.recurrence.rule` });
  const month = num(recurrenceRaw.month);
  if (recurrenceRaw.month !== void 0 && (month === null || month < 1 || month > 12)) {
    issues.push({ code: "pack.event.month", path: `${path}.recurrence.month` });
  }
  const day = num(recurrenceRaw.day);
  if (recurrenceRaw.day !== void 0 && (day === null || day < 1 || day > 31)) {
    issues.push({ code: "pack.event.day", path: `${path}.recurrence.day` });
  }
  const weekday = num(recurrenceRaw.weekday);
  if (recurrenceRaw.weekday !== void 0 && (weekday === null || weekday < 0 || weekday > 6)) {
    issues.push({ code: "pack.event.weekday", path: `${path}.recurrence.weekday` });
  }
  const nthRaw = recurrenceRaw.nth;
  const nth = typeof nthRaw === "number" && nthRaw >= 1 && nthRaw <= 5 ? nthRaw : nthRaw === "last" || nthRaw === "after" ? nthRaw : void 0;
  if (nthRaw !== void 0 && nth === void 0) issues.push({ code: "pack.event.nth", path: `${path}.recurrence.nth` });
  const referenceDay = num(recurrenceRaw.referenceDay);
  const duration = num(recurrenceRaw.durationDays);
  if (recurrenceRaw.durationDays !== void 0 && (duration === null || duration < 1 || duration > 365)) {
    issues.push({ code: "pack.event.duration", path: `${path}.recurrence.durationDays` });
  }
  const typical = num(value.typicalDurationDays);
  if (typical === null || typical < 1 || typical > 365) issues.push({ code: "pack.event.duration", path: `${path}.typicalDurationDays` });
  const sourceRaw = isRecord(value.source) ? value.source : {};
  const url = cleanString(sourceRaw.url, 300);
  const retrievedAt = cleanString(sourceRaw.retrievedAt, 10);
  if (!/^https?:\/\//.test(url)) issues.push({ code: "pack.event.source", path: `${path}.source.url` });
  if (!DAY_RE.test(retrievedAt)) issues.push({ code: "pack.event.retrieved", path: `${path}.source.retrievedAt` });
  const confidence = CONFIDENCES.includes(value.confidence) ? value.confidence : "approximate";
  if (!CONFIDENCES.includes(value.confidence)) {
    issues.push({ code: "pack.event.confidence", path: `${path}.confidence` });
  }
  const defaultStatus = STATUSES.includes(value.defaultStatus) ? value.defaultStatus : void 0;
  return {
    id,
    name,
    ...typeof value.nameEn === "string" && value.nameEn.trim() ? { nameEn: value.nameEn.trim().slice(0, 120) } : {},
    territory,
    scope,
    recurrence: {
      kind: kind ?? "fixed",
      rule,
      ...month !== null ? { month } : {},
      ...day !== null ? { day } : {},
      ...weekday !== null ? { weekday } : {},
      ...nth !== void 0 ? { nth } : {},
      ...referenceDay !== null ? { referenceDay } : {},
      ...duration !== null ? { durationDays: duration } : {}
    },
    typicalDurationDays: typical !== null && typical >= 1 && typical <= 365 ? Math.round(typical) : 1,
    category: category || "cultura",
    source: { url, retrievedAt },
    confidence,
    ...typeof value.notes === "string" && value.notes.trim() ? { notes: value.notes.trim().slice(0, 400) } : {},
    ...typeof value.notesEn === "string" && value.notesEn.trim() ? { notesEn: value.notesEn.trim().slice(0, 400) } : {},
    ...defaultStatus ? { defaultStatus } : {}
  };
}
function parseProjectPack(raw) {
  const issues = [];
  if (!isRecord(raw)) return { ok: false, pack: null, issues: [{ code: "pack.not_object", path: "" }] };
  const id = cleanString(raw.id, 64);
  if (!ID_RE.test(id)) issues.push({ code: "pack.id", path: "id" });
  const name = cleanString(raw.name, 80);
  if (name.length < 2) issues.push({ code: "pack.name", path: "name" });
  const territoryId = cleanString(raw.territoryId, 64);
  if (!ID_RE.test(territoryId)) issues.push({ code: "pack.territory_id", path: "territoryId" });
  const territoryRaw = isRecord(raw.territory) ? raw.territory : {};
  const bboxRaw = Array.isArray(territoryRaw.bbox) ? territoryRaw.bbox : [];
  const bboxNums = bboxRaw.map((entry) => num(entry));
  const bboxOk = bboxNums.length === 4 && bboxNums.every((entry) => entry !== null) && bboxNums[0] >= -90 && bboxNums[2] <= 90 && bboxNums[1] >= -180 && bboxNums[3] <= 180 && bboxNums[0] < bboxNums[2] && bboxNums[1] < bboxNums[3];
  if (!bboxOk) issues.push({ code: "pack.bbox", path: "territory.bbox" });
  const centerRaw = Array.isArray(territoryRaw.center) ? territoryRaw.center : [];
  const centerNums = centerRaw.map((entry) => num(entry));
  const centerOk = centerNums.length === 2 && centerNums.every((entry) => entry !== null) && Math.abs(centerNums[0]) <= 90 && Math.abs(centerNums[1]) <= 180;
  if (!centerOk) issues.push({ code: "pack.center", path: "territory.center" });
  const zoomRaw = num(territoryRaw.zoom);
  if (zoomRaw === null || zoomRaw < 1 || zoomRaw > 19) issues.push({ code: "pack.zoom", path: "territory.zoom" });
  const themesRaw = Array.isArray(raw.themes) ? raw.themes : [];
  if (!themesRaw.length || themesRaw.length > MAX_THEMES) {
    issues.push({ code: "pack.themes", path: "themes", params: { max: MAX_THEMES } });
  }
  const themes2 = [];
  const themeIds = /* @__PURE__ */ new Set();
  themesRaw.slice(0, MAX_THEMES).forEach((entry, index) => {
    const theme = parseTheme(entry, index, issues);
    if (!theme) return;
    if (themeIds.has(theme.id)) issues.push({ code: "pack.theme.duplicate", path: `themes[${index}].id`, params: { id: theme.id } });
    themeIds.add(theme.id);
    themes2.push(theme);
  });
  const eventsRaw = Array.isArray(raw.events) ? raw.events : [];
  const events = [];
  eventsRaw.slice(0, MAX_EVENTS).forEach((entry, index) => {
    if (typeof entry !== "string" || !ID_RE.test(entry.trim())) {
      issues.push({ code: "pack.events.id", path: `events[${index}]` });
      return;
    }
    const eventId = entry.trim();
    if (!events.includes(eventId)) events.push(eventId);
  });
  if (eventsRaw.length > MAX_EVENTS) issues.push({ code: "pack.events.max", path: "events", params: { max: MAX_EVENTS } });
  const templatesRaw = Array.isArray(raw.eventTemplates) ? raw.eventTemplates : [];
  if (templatesRaw.length > 60) issues.push({ code: "pack.events.templates_max", path: "eventTemplates", params: { max: 60 } });
  const eventTemplates = [];
  const templateIds = /* @__PURE__ */ new Set();
  templatesRaw.slice(0, 60).forEach((entry, index) => {
    const template = parseEventTemplate(entry, index, issues);
    if (!template) return;
    if (templateIds.has(template.id)) {
      issues.push({ code: "pack.event.duplicate", path: `eventTemplates[${index}].id`, params: { id: template.id } });
      return;
    }
    templateIds.add(template.id);
    if (template.scope === "local" && template.territory !== territoryId) {
      issues.push({
        code: "pack.event.territory_mismatch",
        path: `eventTemplates[${index}].territory`,
        params: { territory: template.territory, pack: territoryId }
      });
    }
    eventTemplates.push(template);
  });
  const fabricRaw = isRecord(raw.fabric) ? raw.fabric : {};
  const mode = fabricRaw.defaultMode === "field" ? "field" : fabricRaw.defaultMode === "filaments" ? "filaments" : null;
  if (!mode) issues.push({ code: "pack.fabric.mode", path: "fabric.defaultMode" });
  const opacity = num(fabricRaw.defaultOpacity);
  if (opacity === null || opacity < 0 || opacity > 1) issues.push({ code: "pack.fabric.opacity", path: "fabric.defaultOpacity" });
  const curvature = num(fabricRaw.curvature);
  if (curvature === null || curvature < 0 || curvature > 1) issues.push({ code: "pack.fabric.curvature", path: "fabric.curvature" });
  const thickness = num(fabricRaw.thickness);
  if (thickness === null || thickness < 0.5 || thickness > 6) issues.push({ code: "pack.fabric.thickness", path: "fabric.thickness" });
  const halo = num(fabricRaw.halo);
  if (halo === null || halo < 0 || halo > 1) issues.push({ code: "pack.fabric.halo", path: "fabric.halo" });
  const nodeScale = num(fabricRaw.nodeScale);
  if (nodeScale === null || nodeScale < 0.4 || nodeScale > 2.5) issues.push({ code: "pack.fabric.node_scale", path: "fabric.nodeScale" });
  const labelZoom = num(fabricRaw.labelZoom);
  if (labelZoom === null || labelZoom < 10 || labelZoom > 19) issues.push({ code: "pack.fabric.label_zoom", path: "fabric.labelZoom" });
  const fieldBandMeters = num(fabricRaw.fieldBandMeters);
  if (fieldBandMeters === null || fieldBandMeters < 100 || fieldBandMeters > 5e3) issues.push({ code: "pack.fabric.band_meters", path: "fabric.fieldBandMeters" });
  const fieldBandMinutes = num(fabricRaw.fieldBandMinutes);
  if (fieldBandMinutes === null || fieldBandMinutes < 1 || fieldBandMinutes > 240) issues.push({ code: "pack.fabric.band_minutes", path: "fabric.fieldBandMinutes" });
  const proximityMeters = num(fabricRaw.proximityMeters ?? DEFAULT_FABRIC.proximityMeters);
  if (proximityMeters === null || proximityMeters < 100 || proximityMeters > 3e3) issues.push({ code: "pack.fabric.proximity", path: "fabric.proximityMeters" });
  const palette = parsePalette(fabricRaw.palette, issues, "fabric");
  const copyRaw = isRecord(raw.copy) ? raw.copy : {};
  const fallbackCopy = defaultCopy(
    { it: name || "territorio", en: name || "territory" },
    { it: "lettura del territorio", en: "reading of the territory" }
  );
  const copy = {
    title: asLocalized(copyRaw.title, fallbackCopy.title.it),
    subtitle: asLocalized(copyRaw.subtitle, fallbackCopy.subtitle.it),
    emptyState: asLocalized(copyRaw.emptyState, fallbackCopy.emptyState.it),
    sparseState: asLocalized(copyRaw.sparseState, fallbackCopy.sparseState.it)
  };
  for (const [key, value] of Object.entries(copy)) {
    if (!value.it.trim() || !value.en.trim()) issues.push({ code: "pack.copy", path: `copy.${key}` });
    if (value.it.length > MAX_COPY2 || value.en.length > MAX_COPY2) issues.push({ code: "pack.copy.length", path: `copy.${key}`, params: { max: MAX_COPY2 } });
  }
  const defaultsRaw = isRecord(raw.defaults) ? raw.defaults : {};
  const defaultsQuery = parseQuery(defaultsRaw.query, "defaults.query", issues);
  const defaultOpacity = num(defaultsRaw.opacity);
  if (defaultsRaw.opacity !== void 0 && (defaultOpacity === null || defaultOpacity < 0 || defaultOpacity > 1)) {
    issues.push({ code: "pack.fabric.opacity", path: "defaults.opacity" });
  }
  const defaultMode = defaultsRaw.mode === "field" || defaultsRaw.mode === "filaments" ? defaultsRaw.mode : void 0;
  if (defaultsRaw.mode !== void 0 && !defaultMode) issues.push({ code: "pack.fabric.mode", path: "defaults.mode" });
  if (issues.length > 0) return { ok: false, pack: null, issues };
  const pack = {
    id,
    name,
    territoryId,
    territory: {
      bbox: [bboxNums[0], bboxNums[1], bboxNums[2], bboxNums[3]],
      center: [centerNums[0], centerNums[1]],
      zoom: Math.round(zoomRaw)
    },
    themes: themes2,
    events,
    eventTemplates,
    includeNational: raw.includeNational === true,
    fabric: {
      defaultMode: mode,
      defaultOpacity: clamp(opacity, 0, 1),
      palette,
      curvature: clamp(curvature, 0, 1),
      fieldBandMeters: Math.round(fieldBandMeters),
      fieldBandMinutes: Math.round(fieldBandMinutes),
      nodeScale: clamp(nodeScale, 0.4, 2.5),
      thickness: clamp(thickness, 0.5, 6),
      halo: clamp(halo, 0, 1),
      labelZoom: Math.round(labelZoom),
      proximityMeters: Math.round(proximityMeters)
    },
    copy,
    defaults: {
      ...defaultsQuery ? { query: defaultsQuery } : {},
      ...defaultOpacity !== null ? { opacity: defaultOpacity } : {},
      ...defaultMode ? { mode: defaultMode } : {}
    }
  };
  return { ok: true, pack, issues: [] };
}

// netlify/functions/packs.ts
var STORE2 = "assist-urban-packs";
var PREFIX2 = "pack:";
var CORS4 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function json5(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS4, "Content-Type": "application/json" }
  });
}
function token2() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function listStored() {
  const store = getStore(STORE2, { consistency: "strong" });
  const listed = await store.list({ prefix: PREFIX2 });
  const packs = [];
  for (const blob of listed.blobs) {
    const raw = await store.get(blob.key, { type: "json" });
    if (!raw) continue;
    const parsed = parseProjectPack(raw);
    if (parsed.ok) packs.push({ ...parsed.pack, ...raw.editToken ? { editToken: raw.editToken } : {} });
  }
  return packs;
}
var packs_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS4 });
  if (req.method === "GET") {
    try {
      const stored = await listStored();
      const id = new URL(req.url).searchParams.get("id");
      const publicPacks = [...SEED_PACKS, ...stored.map(({ editToken: _editToken, ...pack }) => pack)];
      if (id) {
        const match = publicPacks.find((pack) => pack.id === id);
        return match ? json5(200, { pack: match }) : json5(404, { error: "pack not found" });
      }
      return json5(200, { packs: publicPacks });
    } catch (err) {
      return json5(503, { error: err instanceof Error ? err.message : "pack storage failure" });
    }
  }
  if (req.method !== "POST") return json5(405, { error: "method not allowed" });
  try {
    const body = await req.json();
    const parsed = parseProjectPack(body.pack);
    if (!parsed.ok) return json5(400, { error: "invalid pack", issues: parsed.issues });
    const pack = parsed.pack;
    if (SEED_PACK_IDS.has(pack.id)) {
      return json5(409, { error: "seed pack is read-only: duplicate it under a new id" });
    }
    const store = getStore(STORE2, { consistency: "strong" });
    const key = `${PREFIX2}${pack.id}`;
    const existing = await store.get(key, { type: "json" });
    const supplied = typeof body.token === "string" ? body.token : "";
    if (existing?.editToken && existing.editToken !== supplied) return json5(403, { error: "not allowed" });
    const editToken = existing?.editToken ?? token2();
    await store.setJSON(key, { ...pack, editToken });
    return json5(200, { pack, editToken });
  } catch (err) {
    return json5(503, { error: err instanceof Error ? err.message : "pack storage failure" });
  }
};

// src/core/calendar/recurrence.ts
function pad(value) {
  return String(value).padStart(2, "0");
}
function iso(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}
function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
function weekdayOf(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = (h + l - 7 * m + 114) % 31 + 1;
  return { month, day };
}
function addDays(year, month, day, offset) {
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}
function nthWeekday(year, month, weekday, nth, referenceDay = 1) {
  const total = daysInMonth(year, month);
  if (nth === "last") {
    const lastWeekday = weekdayOf(year, month, total);
    return total - (lastWeekday - weekday + 7) % 7;
  }
  if (nth === "after") {
    const ref = Math.min(Math.max(1, referenceDay), total);
    const refWeekday = weekdayOf(year, month, ref);
    return ref + (weekday - refWeekday + 7) % 7;
  }
  const firstWeekday = weekdayOf(year, month, 1);
  const day = 1 + (weekday - firstWeekday + 7) % 7 + (nth - 1) * 7;
  return day <= total ? day : null;
}
function resolveInstance(template, year) {
  const duration = Math.max(1, template.recurrence.durationDays ?? template.typicalDurationDays);
  const status = template.defaultStatus ?? "tbd";
  let from = "";
  let to = "";
  if (template.recurrence.kind === "annual_easter") {
    const easter = easterSunday(year);
    const start = addDays(year, easter.month, easter.day, -7);
    const end = addDays(year, easter.month, easter.day, duration - 8);
    from = iso(start.year, start.month, start.day);
    to = iso(end.year, end.month, end.day);
  } else if (template.recurrence.kind === "annual_nth_weekday") {
    const month = template.recurrence.month;
    const weekday = template.recurrence.weekday;
    const nth = template.recurrence.nth;
    if (month && weekday !== void 0 && nth !== void 0) {
      const day = nthWeekday(year, month, weekday, nth, template.recurrence.referenceDay);
      if (day !== null && day >= 1 && day <= daysInMonth(year, month)) {
        const end = addDays(year, month, day, duration - 1);
        from = iso(year, month, day);
        to = iso(end.year, end.month, end.day);
      }
    }
  } else {
    const month = template.recurrence.month;
    const day = template.recurrence.day ?? 1;
    if (month && month >= 1 && month <= 12) {
      const start = addDays(year, month, Math.min(day, daysInMonth(year, month)), 0);
      const end = addDays(year, month, start.day, duration - 1);
      from = iso(start.year, start.month, start.day);
      to = iso(end.year, end.month, end.day);
    }
  }
  return {
    templateId: template.id,
    name: template.name,
    ...template.nameEn ? { nameEn: template.nameEn } : {},
    year,
    from,
    to,
    status: from ? status : "tbd",
    rule: template.recurrence.rule,
    confidence: template.confidence,
    source: { ...template.source },
    category: template.category,
    scope: template.scope,
    ...template.notes ? { notes: template.notes } : {},
    ...template.notesEn ? { notesEn: template.notesEn } : {},
    ...template.kind ? { kind: template.kind } : {},
    ...template.visibility ? { visibility: template.visibility } : {}
  };
}
function buildCalendar(templates, territoryId, year, includeNational, allowedEventIds) {
  const allowed = allowedEventIds ? new Set(allowedEventIds) : null;
  const permitted = (template) => !allowed || allowed.has(template.id);
  const local = templates.filter((template) => template.scope === "local" && template.territory === territoryId && permitted(template));
  const national = includeNational ? templates.filter((template) => template.scope === "national" && permitted(template)) : [];
  const applicable = [...local, ...national].filter((template) => !template.years || template.years.includes(year));
  const instances = applicable.map((template) => resolveInstance(template, year)).sort((a, b) => (a.from || "9999").localeCompare(b.from || "9999"));
  return {
    territoryId,
    year,
    curated: local.length > 0,
    nationalIncluded: includeNational && national.length > 0,
    templates: applicable,
    instances
  };
}

// src/core/calendar/seeds.ts
var RETRIEVED_AT = "2026-11-14";
var TBD_NOTE = "Date da confermare presso l\u2019organizzatore: la regola indica il periodo, non un giorno certo.";
var TBD_NOTE_EN = "Dates to be confirmed with the organiser: the rule gives the period, not a certain day.";
var EVENT_TEMPLATES = [
  // ---------------------------------------------------------------- Scicli
  {
    id: "scicli_cavalcata_san_giuseppe",
    name: "Cavalcata di San Giuseppe",
    nameEn: "Cavalcade of Saint Joseph",
    territory: "scicli",
    scope: "local",
    recurrence: {
      kind: "annual_nth_weekday",
      rule: "sabato successivo al 19 marzo",
      month: 3,
      weekday: 6,
      nth: "after",
      referenceDay: 19,
      durationDays: 1
    },
    typicalDurationDays: 1,
    category: "cultura",
    source: { url: "https://www.visitvigata.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Cavalcata con bardature fiorite e sfilata in piazza. Confermare l\u2019edizione presso gli organizzatori.",
    notesEn: "Cavalcade with flowered harnesses and a parade in the square. Confirm the edition with the organisers.",
    defaultStatus: "expected"
  },
  {
    id: "scicli_settimana_santa",
    name: "Settimana Santa / Uomo Vivo",
    nameEn: "Holy Week / Uomo Vivo",
    territory: "scicli",
    scope: "local",
    recurrence: {
      kind: "annual_easter",
      rule: "dalla Domenica delle Palme al Luned\xEC dell\u2019Angelo (Pasqua)",
      durationDays: 9
    },
    typicalDurationDays: 9,
    category: "cultura",
    source: { url: "https://www.visitvigata.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Processioni, \u201CScisa a Cruci\u201D e sollevamento del Cristo Risorto. Le date seguono la Pasqua.",
    notesEn: "Processions, the \u201CScisa a Cruci\u201D and the raising of the Risen Christ. Dates follow Easter.",
    defaultStatus: "expected"
  },
  {
    id: "scicli_madonna_milizie",
    name: "Madonna delle Milizie",
    nameEn: "Madonna delle Milizie",
    territory: "scicli",
    scope: "local",
    recurrence: {
      kind: "annual_nth_weekday",
      rule: "ultimo sabato di maggio",
      month: 5,
      weekday: 6,
      nth: "last",
      durationDays: 1
    },
    typicalDurationDays: 1,
    category: "cultura",
    source: { url: "https://www.comune.scicli.rg.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Rievocazione storica in piazza Italia.",
    notesEn: "Historical re-enactment in piazza Italia.",
    defaultStatus: "expected"
  },
  {
    id: "scicli_macc",
    name: "MACC Music Festival",
    nameEn: "MACC Music Festival",
    territory: "scicli",
    scope: "local",
    recurrence: {
      kind: "annual_month",
      rule: "estate, Chiostro del Carmine",
      month: 6,
      durationDays: 92
    },
    typicalDurationDays: 92,
    category: "cultura",
    source: { url: "https://www.ilovescicli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Finestra estiva (giugno\u2013settembre): date esatte da confermare.",
    notesEn: "Summer window (June\u2013September): exact dates to be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "scicli_taranta_sicily_fest",
    name: "Taranta Sicily Fest",
    nameEn: "Taranta Sicily Fest",
    territory: "scicli",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "agosto", month: 8, durationDays: 31 },
    typicalDurationDays: 31,
    category: "cultura",
    source: { url: "https://www.visitvigata.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: TBD_NOTE,
    notesEn: TBD_NOTE_EN,
    defaultStatus: "tbd"
  },
  {
    id: "scicli_memorial_peppe_greco",
    name: "Memorial Peppe Greco",
    nameEn: "Memorial Peppe Greco",
    territory: "scicli",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "fine settembre, corsa podistica 10 km", month: 9, durationDays: 30 },
    typicalDurationDays: 30,
    category: "cultura",
    source: { url: "https://www.ilovescicli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Corsa podistica di 10 km; il giorno esatto va confermato.",
    notesEn: "10 km road race; the exact day must be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "scicli_infiorata_cavallo",
    name: "Infiorata a cavallo",
    nameEn: "Infiorata a cavallo",
    territory: "scicli",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "agosto", month: 8, durationDays: 31 },
    typicalDurationDays: 31,
    category: "cultura",
    source: { url: "https://www.ilovescicli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: TBD_NOTE,
    notesEn: TBD_NOTE_EN,
    defaultStatus: "tbd"
  },
  // ---------------------------------------------------------------- Beirut
  {
    id: "beirut_chants",
    name: "Beirut Chants Festival",
    nameEn: "Beirut Chants Festival",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "1\u201323 dicembre, chiese storiche", month: 12, day: 1, durationDays: 23 },
    typicalDurationDays: 23,
    category: "cultura",
    source: { url: "https://www.beirutchants.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Ingresso gratuito con prenotazione; confermare l\u2019edizione 2026.",
    notesEn: "Free entry with reservation; confirm the 2026 edition.",
    defaultStatus: "expected"
  },
  {
    id: "beirut_al_bustan",
    name: "Al Bustan Festival",
    nameEn: "Al Bustan Festival",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "febbraio\u2013marzo, Beit Mery", month: 2, durationDays: 59 },
    typicalDurationDays: 59,
    category: "cultura",
    source: { url: "https://www.thingstodoinbeirut.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Musica classica e lirica; periodo indicato dalle fonti, date da confermare.",
    notesEn: "Classical and lyric music; period given by the sources, dates to be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "beirut_spring_festival",
    name: "Beirut Spring Festival",
    nameEn: "Beirut Spring Festival",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "agosto\u2013settembre", month: 8, durationDays: 62 },
    typicalDurationDays: 62,
    category: "cultura",
    source: { url: "https://www.beirutspringfestival.org", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Programma multidisciplinare gratuito; date da confermare.",
    notesEn: "Free multidisciplinary programme; dates to be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "beirut_design_week",
    name: "Beirut Design Week",
    nameEn: "Beirut Design Week",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "giugno", month: 6, durationDays: 30 },
    typicalDurationDays: 30,
    category: "cultura",
    source: { url: "https://www.thingstodoinbeirut.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: TBD_NOTE,
    notesEn: TBD_NOTE_EN,
    defaultStatus: "tbd"
  },
  {
    id: "beirut_fete_de_la_musique",
    name: "F\xEAte de la Musique",
    nameEn: "F\xEAte de la Musique",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "fixed", rule: "21 giugno, concerti diffusi gratuiti", month: 6, day: 21, durationDays: 1 },
    typicalDurationDays: 1,
    category: "cultura",
    source: { url: "https://www.madeinliban.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "La data \xE8 fissa; confermare i luoghi dell\u2019edizione.",
    notesEn: "The date is fixed; confirm the venues of the edition.",
    defaultStatus: "expected"
  },
  {
    id: "beirut_marathon",
    name: "Beirut International Marathon",
    nameEn: "Beirut International Marathon",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "gennaio o marzo secondo l\u2019edizione", month: 1, durationDays: 90 },
    typicalDurationDays: 90,
    category: "cultura",
    source: { url: "https://www.thingstodoinlebanon.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Le fonti divergono tra gennaio e marzo: data non confermata (tbd).",
    notesEn: "Sources differ between January and March: date not confirmed (tbd).",
    defaultStatus: "tbd"
  },
  {
    id: "beirut_jazz_festival",
    name: "Beirut Jazz Festival",
    nameEn: "Beirut Jazz Festival",
    territory: "beirut",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "settembre", month: 9, durationDays: 30 },
    typicalDurationDays: 30,
    category: "cultura",
    source: { url: "https://www.thingstodoinbeirut.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: TBD_NOTE,
    notesEn: TBD_NOTE_EN,
    defaultStatus: "tbd"
  },
  // ----------------------------------------------------------- Napoli Est
  {
    id: "napoli_est_festival_arte_pubblica",
    name: "Festival di arte pubblica di Napoli Est",
    nameEn: "East Naples Public Art Festival",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "settembre \xB7 festival diffuso tra Barra, Ponticelli e San Giovanni a Teduccio", month: 9, durationDays: 30 },
    typicalDurationDays: 30,
    category: "festival",
    kind: "festival",
    visibility: "public",
    years: [2026, 2027, 2028, 2029],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Scheda di curatela: periodo e programma da confermare con gli organizzatori.",
    notesEn: "Curatorial card: period and programme to be confirmed with the organisers.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_design_urbano_aperto",
    name: "Architettura e design aperto",
    nameEn: "Open Architecture & Urban Design",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "maggio \xB7 giornate di design urbano e cantieri aperti", month: 5, durationDays: 12 },
    typicalDurationDays: 12,
    category: "design",
    kind: "cultural",
    visibility: "public",
    years: [2026, 2027, 2028],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Scheda di curatela: date e sedi da confermare.",
    notesEn: "Curatorial card: dates and venues to be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_festival_comunita",
    name: "Festival delle comunit\xE0 di Napoli Est",
    nameEn: "East Naples Communities Festival",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "ottobre \xB7 restituzione dei percorsi di quartiere", month: 10, durationDays: 18 },
    typicalDurationDays: 18,
    category: "festival",
    kind: "festival",
    visibility: "public",
    years: [2026, 2027, 2028, 2029],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Scheda di curatela: programma in via di definizione.",
    notesEn: "Curatorial card: programme still being defined.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_cinema_cortili",
    name: "Cinema nei cortili",
    nameEn: "Courtyard Cinema",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "annual_month", rule: "luglio \xB7 proiezioni nei cortili e nelle piazze", month: 7, durationDays: 25 },
    typicalDurationDays: 25,
    category: "cultura",
    kind: "cultural",
    visibility: "public",
    years: [2026, 2027, 2028],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Scheda di curatela: calendario delle proiezioni da confermare.",
    notesEn: "Curatorial card: screening calendar to be confirmed.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_azione_murales",
    name: "Sessione aperta di pittura murale",
    nameEn: "Open mural painting session",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "fixed", rule: "azione istantanea \xB7 data unica da confermare", month: 12, day: 27, durationDays: 1 },
    typicalDurationDays: 1,
    category: "azione",
    kind: "action",
    visibility: "public",
    years: [2026],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "client",
    notes: "Azione pubblica istantanea: ritrovo e luogo comunicati dal curatore.",
    notesEn: "Public instant action: meeting point and place announced by the curator.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_azione_pulizia",
    name: "Pulizia collettiva dello spazio pubblico",
    nameEn: "Collective clean-up of public space",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "fixed", rule: "azione istantanea \xB7 data unica da confermare", month: 12, day: 28, durationDays: 1 },
    typicalDurationDays: 1,
    category: "azione",
    kind: "action",
    visibility: "public",
    years: [2026],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "client",
    notes: "Azione pubblica istantanea: attrezzi e punto di ritrovo comunicati dal curatore.",
    notesEn: "Public instant action: tools and meeting point announced by the curator.",
    defaultStatus: "tbd"
  },
  {
    id: "napoli_est_azione_privata_sopralluogo",
    name: "Sopralluogo privato di curatela",
    nameEn: "Private curatorial site visit",
    territory: "napoli_est",
    scope: "local",
    recurrence: { kind: "fixed", rule: "azione istantanea privata \xB7 data da confermare", month: 12, day: 29, durationDays: 1 },
    typicalDurationDays: 1,
    category: "azione",
    kind: "action",
    visibility: "private",
    years: [2026, 2027],
    source: { url: "https://www.comune.napoli.it", retrievedAt: RETRIEVED_AT },
    confidence: "client",
    notes: "Dettagli visibili solo al curatore.",
    notesEn: "Details visible to the curator only.",
    defaultStatus: "tbd"
  },
  // -------------------------------------------------------------- National
  {
    id: "national_baalbeck",
    name: "Baalbeck International Festival",
    nameEn: "Baalbeck International Festival",
    territory: "national",
    scope: "national",
    recurrence: { kind: "annual_month", rule: "estate (luglio\u2013agosto)", month: 7, durationDays: 62 },
    typicalDurationDays: 62,
    category: "cultura",
    source: { url: "https://www.tripbase.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Edizione 2026 rinviata o cancellata secondo le fonti: non mostrata come certa.",
    notesEn: "2026 edition postponed or cancelled according to the sources: not shown as certain.",
    defaultStatus: "tbd"
  },
  {
    id: "national_byblos",
    name: "Byblos International Festival",
    nameEn: "Byblos International Festival",
    territory: "national",
    scope: "national",
    recurrence: { kind: "annual_month", rule: "estate (luglio\u2013agosto)", month: 7, durationDays: 62 },
    typicalDurationDays: 62,
    category: "cultura",
    source: { url: "https://www.madeinliban.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Edizione 2026 rinviata o cancellata secondo le fonti: non mostrata come certa.",
    notesEn: "2026 edition postponed or cancelled according to the sources: not shown as certain.",
    defaultStatus: "tbd"
  },
  {
    id: "national_beiteddine",
    name: "Beiteddine Art Festival",
    nameEn: "Beiteddine Art Festival",
    territory: "national",
    scope: "national",
    recurrence: { kind: "annual_month", rule: "estate (giugno\u2013luglio)", month: 6, durationDays: 46 },
    typicalDurationDays: 46,
    category: "cultura",
    source: { url: "https://www.tripbase.com", retrievedAt: RETRIEVED_AT },
    confidence: "approximate",
    notes: "Edizione 2026 rinviata o cancellata secondo le fonti: non mostrata come certa.",
    notesEn: "2026 edition postponed or cancelled according to the sources: not shown as certain.",
    defaultStatus: "tbd"
  }
];
var EVENT_TEMPLATE_IDS = new Set(EVENT_TEMPLATES.map((template) => template.id));

// src/core/packs/derive.ts
var ID_RE2 = /^[a-z0-9][a-z0-9_-]{1,63}$/;
function slug(text, fallback) {
  const clean = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return clean || fallback;
}
function derivedPackId(zoneId) {
  const candidate = `pack_${slug(zoneId, "zone")}`;
  return candidate.length >= 2 && ID_RE2.test(candidate) ? candidate : `pack_${slug(zoneId, "zone").slice(0, 50)}`;
}
function zoneTerritoryId(zone) {
  return slug(zone.city || zone.name || zone.id, zone.id);
}
function bboxForZoom(center, zoom) {
  const lat = Math.max(-85, Math.min(85, center[0]));
  const metersPerPixel = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom);
  const halfHeight = metersPerPixel * 360 / 2;
  const halfWidth = metersPerPixel * 520 / 2;
  const dLat = halfHeight / 111320;
  const dLon = halfWidth / (111320 * Math.max(0.15, Math.cos(lat * Math.PI / 180)));
  const south = Math.max(-90, center[0] - dLat);
  const north = Math.min(90, center[0] + dLat);
  const west = Math.max(-180, center[1] - dLon);
  const east = Math.min(180, center[1] + dLon);
  return [Number(south.toFixed(6)), Number(west.toFixed(6)), Number(north.toFixed(6)), Number(east.toFixed(6))];
}
function derivePackFromZone(zone) {
  const name = zone.name.trim() || zone.city.trim() || zone.id;
  return {
    id: derivedPackId(zone.id),
    name,
    territoryId: zoneTerritoryId(zone),
    territory: {
      bbox: bboxForZoom(zone.center, Math.round(zone.zoom)),
      center: [zone.center[0], zone.center[1]],
      zoom: Math.max(1, Math.min(19, Math.round(zone.zoom)))
    },
    themes: DEFAULT_THEMES.map((theme) => ({
      ...theme,
      label: { ...theme.label },
      categories: [...theme.categories],
      keywords: [...theme.keywords]
    })),
    eventTemplates: [],
    events: [],
    includeNational: false,
    fabric: {
      ...DEFAULT_FABRIC,
      palette: { ...DEFAULT_FABRIC.palette, colors: [...DEFAULT_FABRIC.palette.colors] }
    },
    copy: defaultCopy({ it: name, en: name }, zone.focus),
    defaults: {}
  };
}

// src/core/packs/registry.ts
function findSeedPack(id) {
  return SEED_PACKS.find((pack) => pack.id === id) ?? null;
}
function findPack(id, stored = []) {
  return stored.find((pack) => pack.id === id) ?? findSeedPack(id);
}
function packForTerritory(zone, stored = []) {
  const territoryId = zoneTerritoryId(zone);
  return stored.find((pack) => pack.territoryId === territoryId) ?? SEED_PACKS.find((pack) => pack.territoryId === territoryId) ?? SEED_PACKS.find((pack) => pack.territoryId === zone.id) ?? null;
}
function resolvePackForZone(zone, options = {}) {
  const stored = options.stored ?? [];
  if (options.packId) {
    const explicit = findPack(options.packId, stored);
    if (explicit) return explicit;
  }
  return packForTerritory(zone, stored) ?? derivePackFromZone(zone);
}

// src/core/state/geo.ts
var CELL_RE = /^gr_r(\d)_(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)$/;
function pointFromCell(index) {
  if (!index) return null;
  const match = index.match(CELL_RE);
  if (!match) return null;
  const lat = Number.parseFloat(match[2]);
  const lon = Number.parseFloat(match[3]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return [lat, lon];
}
function haversineMeters(a, b) {
  const R = 6371e3;
  const toRad = (value) => value * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function storyDay(ts) {
  if (typeof ts !== "string") return null;
  const match = ts.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

// src/core/state/explain.ts
function windowLabel(window) {
  if (!window.from || !window.to) return "\u2014";
  return window.from === window.to ? window.from : `${window.from} \u2192 ${window.to}`;
}
function explainState(input) {
  const { lang, query, matched, total, sparse, suggestions } = input;
  const parts = [];
  if (query.kind === "theme" && input.themeLabel) {
    parts.push(lang === "en" ? `Theme \u201C${input.themeLabel}\u201D` : `Tema \xAB${input.themeLabel}\xBB`);
  }
  if ((query.kind === "search" || query.kind === "free") && query.text?.trim()) {
    const text = query.text.trim().slice(0, 60);
    parts.push(lang === "en" ? `Search \u201C${text}\u201D` : `Ricerca \xAB${text}\xBB`);
  }
  if ((query.kind === "event" || query.kind === "free") && query.eventId && input.event) {
    const name = lang === "en" ? input.event.nameEn ?? input.event.name : input.event.name;
    const status = lang === "en" ? input.event.status : { expected: "atteso", confirmed: "confermato", cancelled: "annullato", tbd: "da confermare" }[input.event.status] ?? input.event.status;
    parts.push(lang === "en" ? `Event \u201C${name}\u201D (${input.event.year}) \xB7 rule: ${input.event.rule} \xB7 status: ${status}` : `Evento \xAB${name}\xBB (${input.event.year}) \xB7 regola: ${input.event.rule} \xB7 stato: ${status}`);
  } else if ((query.kind === "event" || query.kind === "free") && query.eventId) {
    parts.push(lang === "en" ? "Event selected \xB7 window not resolvable" : "Evento selezionato \xB7 finestra non calcolabile");
  }
  if (input.window) {
    parts.push(lang === "en" ? `window ${windowLabel(input.window)}` : `finestra ${windowLabel(input.window)}`);
  }
  if (!parts.length) {
    const base = lang === "en" ? `Ordinary state \xB7 ${total} stories in the corpus \xB7 no active filter.` : `Stato ordinario \xB7 ${total} storie nel corpus \xB7 nessun filtro attivo.`;
    return sparse ? `${base} ${lang === "en" ? "Few stories: the fabric declares the shortfall." : "Poche storie: il fabric dichiara l\u2019insufficienza."}` : base;
  }
  const coverage = lang === "en" ? `${matched} of ${total} stories relevant` : `${matched} storie rilevanti su ${total}`;
  let out = `${parts.join(" \xB7 ")} \xB7 ${coverage}`;
  if (input.activeParts > 1) out += lang === "en" ? " \xB7 criteria combined with AND" : " \xB7 criteri combinati in AND";
  out += lang === "en" ? " \xB7 lexical + entity fallback (no embeddings)" : " \xB7 fallback lessicale + entit\xE0 (nessun embedding)";
  if (matched === 0) {
    const base = lang === "en" ? `No story matches all criteria; the other ${total} remain in the attenuated context.` : `Nessuna storia corrisponde a tutti i criteri; le altre ${total} restano nel contesto attenuato.`;
    const hint = suggestions.length ? lang === "en" ? ` Nearby themes with stories: ${suggestions.map((item) => `${lang === "en" ? item.label.en : item.label.it} (${item.count})`).join(", ")}.` : ` Temi vicini con storie: ${suggestions.map((item) => item.label.it).join(", ")}.` : lang === "en" ? " No nearby theme has matching stories yet: the gap is data." : " Nessun tema vicino ha ancora storie: il vuoto \xE8 un dato.";
    return `${out} \xB7 ${base}${hint}`;
  }
  if (sparse) {
    out += lang === "en" ? " \xB7 Few stories for this state: declared in the fabric." : " \xB7 Poche storie per questo stato: dichiarato nel fabric.";
  }
  return out;
}
function explainEdge(facts, lang) {
  const en = lang === "en";
  switch (facts.type) {
    case "proximity":
      return en ? `\u2248 ${Math.round((facts.meters ?? 0) / 10) * 10} m \xB7 proximity (radius ${facts.radiusM ?? 0} m)` : `\u2248 ${Math.round((facts.meters ?? 0) / 10) * 10} m \xB7 prossimit\xE0 (raggio ${facts.radiusM ?? 0} m)`;
    case "place":
      if (facts.place) return en ? `Shared place: ${facts.place}` : `Luogo condiviso: ${facts.place}`;
      return en ? `Same anonymous cell ${facts.cell ?? "\u2014"} \xB7 shared place` : `Stessa cella anonima ${facts.cell ?? "\u2014"} \xB7 luogo condiviso`;
    case "cooccurrence": {
      const terms = (facts.sharedTerms ?? []).slice(0, 2).map((term) => `\xAB${term}\xBB`).join(", ");
      return en ? `${facts.sharedTerms?.length ?? 0} shared terms${terms ? `: ${terms}` : ""}` : `${facts.sharedTerms?.length ?? 0} termini in comune${terms ? `: ${terms}` : ""}`;
    }
    case "topic": {
      const themes2 = (facts.sharedThemes ?? []).join(", ");
      return en ? `Shared themes: ${themes2}` : `Temi in comune: ${themes2}`;
    }
    case "author_community":
      return en ? "Recurring pseudonym \xB7 same anonymous voice" : "Pseudonimo ricorrente \xB7 stessa voce anonima";
    case "semantic":
      return en ? `Local semantic similarity ${(facts.similarity ?? 0).toFixed(2)} \xB7 lexical-semantic vectors` : `Somiglianza semantica locale ${(facts.similarity ?? 0).toFixed(2)} \xB7 vettori lessico-semantici`;
    default:
      return en ? "Relation available" : "Relazione disponibile";
  }
}

// src/core/state/text.ts
var STOPWORDS = /* @__PURE__ */ new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "have",
  "has",
  "had",
  "was",
  "were",
  "are",
  "but",
  "not",
  "you",
  "your",
  "they",
  "their",
  "there",
  "here",
  "what",
  "when",
  "where",
  "who",
  "how",
  "why",
  "all",
  "any",
  "can",
  "could",
  "would",
  "should",
  "will",
  "just",
  "into",
  "over",
  "under",
  "again",
  "very",
  "more",
  "most",
  "some",
  "such",
  "than",
  "then",
  "them",
  "these",
  "those",
  "been",
  "being",
  "because",
  "while",
  "about",
  "after",
  "before",
  "between",
  "through",
  "during",
  "without",
  "che",
  "non",
  "per",
  "con",
  "una",
  "uno",
  "gli",
  "della",
  "delle",
  "dello",
  "degli",
  "dei",
  "del",
  "nel",
  "nella",
  "nelle",
  "negli",
  "sul",
  "sulla",
  "sulle",
  "come",
  "anche",
  "pi\xF9",
  "meno",
  "sono",
  "era",
  "erano",
  "essere",
  "questo",
  "questa",
  "questi",
  "queste",
  "quello",
  "quella",
  "suo",
  "sua",
  "loro",
  "mio",
  "mia",
  "tuo",
  "tua",
  "qui",
  "qua",
  "l\xE0",
  "dove",
  "quando",
  "perch\xE9",
  "cosa",
  "chi",
  "tutto",
  "tutta",
  "tutti",
  "tutte",
  "sempre",
  "mai",
  "gi\xE0",
  "ancora",
  "dopo",
  "prima",
  "senza",
  "tra",
  "fra",
  "dal",
  "dalla",
  "dalle",
  "dagli",
  "allo",
  "alla",
  "alle",
  "agli",
  "les",
  "des",
  "une",
  "dans",
  "pour",
  "avec",
  "sur",
  "pas",
  "plus",
  "mais",
  "est",
  "sont",
  "\xE9tait",
  "\xEAtre",
  "cette",
  "ces",
  "qui",
  "que",
  "quoi",
  "dont",
  "o\xF9",
  "quand",
  "comme",
  "tout",
  "tous",
  "toute",
  "toutes",
  "encore",
  "d\xE9j\xE0",
  "sans",
  "entre",
  "chez",
  "leur",
  "leurs",
  "nous",
  "vous",
  "ils",
  "elles",
  "mon",
  "ton",
  "son"
]);
function normalizeText(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}
function tokenize(text) {
  const normalized = normalizeText(text);
  return normalized.split(/[^a-z0-9]+/).filter((token3) => token3.length >= 3 && !STOPWORDS.has(token3));
}
var ENTITY_RE = /\b[A-ZÀ-Ý][\wÀ-ÿ'’-]{2,}(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’-]{2,})*/g;
function extractEntities(text) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const match of text.matchAll(ENTITY_RE)) {
    const normalized = normalizeText(match[0]);
    if (!normalized || STOPWORDS.has(normalized) || normalized.length < 3) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= 24) break;
  }
  return out;
}
function buildTextIndex(parts) {
  const text = parts.filter((part) => typeof part === "string" && part.trim().length > 0).join(" ");
  return {
    normalized: normalizeText(text),
    tokens: new Set(tokenize(text)),
    entities: new Set(extractEntities(text))
  };
}
function matchText(query, index, documentFrequency, corpusSize) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) {
    return { score: /[\p{L}\p{N}]/u.test(query) ? index.normalized.includes(normalizeText(query)) ? 0.6 : 0 : 0, matched: [] };
  }
  const unique = [...new Set(queryTokens)];
  let total = 0;
  let hit = 0;
  const matched = [];
  for (const token3 of unique) {
    const df = documentFrequency.get(token3) ?? 0;
    const weight = Math.log(2 + corpusSize / (1 + df));
    total += weight;
    if (index.tokens.has(token3)) {
      hit += weight;
      matched.push(token3);
    }
  }
  let score = total > 0 ? hit / total : 0;
  const phrase = normalizeText(query);
  if (phrase.length >= 4 && index.normalized.includes(phrase)) score = Math.min(1, score + 0.35);
  const queryEntities = extractEntities(query);
  for (const entity of queryEntities) {
    if (index.entities.has(entity)) {
      score = Math.min(1, score + 0.2);
      matched.push(entity);
    }
  }
  return { score: Math.min(1, score), matched: [...new Set(matched)].slice(0, 8) };
}
function matchTheme(vocabulary, index) {
  const matched = [];
  const terms = vocabulary.filter((term) => typeof term === "string" && term.trim().length > 1);
  for (const term of terms) {
    const normalized = normalizeText(term);
    if (!normalized) continue;
    const singleWord = !normalized.includes(" ");
    if (singleWord ? index.tokens.has(normalized) : index.normalized.includes(normalized)) {
      matched.push(term);
    }
  }
  if (!matched.length) return { score: 0, matched: [] };
  return { score: Math.min(1, 0.6 + 0.2 * (matched.length - 1)), matched: matched.slice(0, 6) };
}
function documentFrequencyFor(indexes) {
  const counts = /* @__PURE__ */ new Map();
  for (const index of indexes) {
    for (const token3 of index.tokens) counts.set(token3, (counts.get(token3) ?? 0) + 1);
  }
  return counts;
}

// src/core/state/types.ts
var RELATION_TYPES = [
  "proximity",
  "place",
  "cooccurrence",
  "topic",
  "semantic",
  "author_community"
];

// src/core/state/compute.ts
var SPARSE_THRESHOLD = 5;
var MAX_EDGES = 240;
var MAX_EDGES_PER_NODE = 8;
function isoDay(value) {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : match[0];
}
function activeThemeId(query) {
  return query.kind === "theme" ? query.themeId : query.kind === "free" ? query.themeId : void 0;
}
function activeText(query) {
  if (query.kind === "search") return query.text.trim();
  if (query.kind === "free") return (query.text ?? "").trim();
  return "";
}
function activeEventId(query) {
  return query.kind === "event" ? query.eventId : query.kind === "free" ? query.eventId : void 0;
}
var SEMANTIC_MIN = 0.09;
function storyPlaceLabel(story) {
  const area = typeof story.area === "string" ? story.area.trim() : "";
  if (area) return area.slice(0, 60);
  const lines = story.text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (/^\d+[.)]\s/.test(line)) continue;
    const parts = line.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2 && line.length <= 200) {
      const place = parts.slice(1, 3).join(", ").replace(/[.;]+$/, "").trim();
      if (place) return place.slice(0, 60);
    }
    if (line.length >= 3) return line.slice(0, 48);
  }
  return story.id.slice(0, 12);
}
function foldTheme(value) {
  return value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
}
function sharedAuthoredThemes(left, right) {
  const rightSet = new Set((right.themes ?? []).map(foldTheme).filter(Boolean));
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const value of left.themes ?? []) {
    const key = foldTheme(value);
    if (!key || !rightSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(value.trim());
  }
  return out;
}
var AREA_STOPWORDS = /* @__PURE__ */ new Set(["the", "and", "del", "della", "dei", "degli", "delle", "di", "da", "in", "a", "e", "il", "lo", "la", "le", "i", "gli", "un", "una", "of", "near", "via"]);
function areaTokens(value) {
  return new Set(value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).map((token3) => token3.trim()).filter((token3) => token3.length >= 4 && !AREA_STOPWORDS.has(token3)));
}
function areasOverlap(left, right) {
  if (!left || !right) return false;
  if (left.trim().toLowerCase() === right.trim().toLowerCase()) return true;
  const a = areaTokens(left);
  for (const token3 of areaTokens(right)) if (a.has(token3)) return true;
  return false;
}
function semanticSimilarity(left, right, frequency, corpusSize) {
  if (left.tokens.size === 0 || right.tokens.size === 0) return 0;
  const weight = (token3) => {
    const df = frequency.get(token3) ?? 0;
    return Math.log((corpusSize + 1) / (df + 1)) + 1;
  };
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (const token3 of left.tokens) {
    const w = weight(token3);
    leftNorm += w * w;
    if (right.tokens.has(token3)) dot += w * weight(token3);
  }
  for (const token3 of right.tokens) {
    const w = weight(token3);
    rightNorm += w * w;
  }
  return dot / Math.sqrt(leftNorm * rightNorm || 1);
}
function requestedYear(query, calendar) {
  if (query.kind === "event") return query.year ?? calendar.year;
  if (query.kind === "free") return query.year ?? calendar.year;
  return calendar.year;
}
function resolveEvent(calendar, eventId, year) {
  const fromSnapshot = calendar.instances.find((instance) => instance.templateId === eventId && instance.year === year);
  if (fromSnapshot) return fromSnapshot;
  const template = calendar.templates.find((candidate) => candidate.id === eventId);
  return template ? resolveInstance(template, year) : null;
}
function themeVocabulary(theme) {
  return [...theme.categories, ...theme.keywords];
}
function localizedTheme(theme, lang) {
  if (!theme) return "";
  return lang === "en" ? theme.label.en : theme.label.it;
}
function computeState(input) {
  const { stories, pack, calendar, query } = input;
  const lang = input.options?.lang ?? "it";
  const dzId = input.options?.dzId ?? pack.territoryId;
  const now = input.options?.now ?? /* @__PURE__ */ new Date();
  const themeId = activeThemeId(query);
  const theme = themeId ? pack.themes.find((candidate) => candidate.id === themeId) : void 0;
  const themeActive = !!theme;
  const text = activeText(query);
  const textActive = text.length > 0;
  const eventId = activeEventId(query);
  const event = eventId ? resolveEvent(calendar, eventId, requestedYear(query, calendar) ?? calendar.year) : null;
  const notes = [];
  notes.push(lang === "en" ? "lexical + entity fallback + local lexical-semantic similarity; captions and timelines included, audio transcriptions excluded" : "fallback lessicale + entit\xE0 + somiglianza semantica locale; didascalie e timeline incluse, trascrizioni audio escluse");
  if (themeId && !theme) notes.push(lang === "en" ? `theme ${themeId} not declared in this pack` : `tema ${themeId} non dichiarato in questo pack`);
  if (eventId && !event) notes.push(lang === "en" ? `event ${eventId} not in this territory calendar` : `evento ${eventId} non nel calendario di questo territorio`);
  const explicitFrom = query.kind === "free" ? isoDay(query.from) : null;
  const explicitTo = query.kind === "free" ? isoDay(query.to) : null;
  const eventFrom = event && event.from ? event.from : null;
  const eventTo = event && event.to ? event.to : null;
  const fromCandidates = [eventFrom, explicitFrom].filter((value) => !!value);
  const toCandidates = [eventTo, explicitTo].filter((value) => !!value);
  const windowFrom = fromCandidates.length ? fromCandidates.sort().at(-1) : null;
  const windowTo = toCandidates.length ? toCandidates.sort()[0] : null;
  const window = windowFrom || windowTo ? { from: windowFrom ?? "0000-01-01", to: windowTo ?? "9999-12-31" } : void 0;
  const indexes = stories.map((story) => buildTextIndex([
    story.text,
    ...story.media.map((media) => media.caption),
    ...story.media.map((media) => media.timeline)
  ]));
  const documentFrequency = documentFrequencyFor(indexes);
  const corpusSize = Math.max(1, stories.length);
  const details = stories.map((story, position) => {
    const index = indexes[position];
    const themeScores = /* @__PURE__ */ new Map();
    const authoredThemes = new Set((story.themes ?? []).map(foldTheme).filter(Boolean));
    for (const candidate of pack.themes) {
      const textMatch2 = matchTheme(themeVocabulary(candidate), index);
      const authored = authoredThemes.has(foldTheme(candidate.id)) || authoredThemes.has(foldTheme(candidate.label.it)) || authoredThemes.has(foldTheme(candidate.label.en));
      themeScores.set(candidate.id, authored ? { score: Math.max(1, textMatch2.score), matched: [.../* @__PURE__ */ new Set([...textMatch2.matched, candidate.label[lang]])] } : textMatch2);
    }
    const textMatch = textActive ? matchText(text, index, documentFrequency, corpusSize) : { score: 1, matched: [] };
    const activeThemeMatch = themeActive ? themeScores.get(theme.id) ?? { score: 0, matched: [] } : { score: 1, matched: [] };
    const day = storyDay(story.ts);
    const timeScore = window ? day && day >= window.from && day <= window.to ? 1 : 0 : 1;
    const qualify = (!textActive || textMatch.score > 0) && (!themeActive || activeThemeMatch.score > 0) && (!window || timeScore > 0);
    const partial = 0.5 * textMatch.score + 0.3 * activeThemeMatch.score + 0.2 * timeScore;
    const weight = stories.length === 0 ? 0 : !themeActive && !textActive && !window ? 1 : qualify ? 0.45 + 0.55 * partial : Math.min(0.2, 0.04 + 0.16 * partial);
    const matchedTerms = themeActive ? [.../* @__PURE__ */ new Set([...activeThemeMatch.matched, ...textMatch.matched])] : [...new Set(textMatch.matched)];
    return {
      story,
      index,
      point: pointFromCell(story.geo?.index),
      cell: story.geo?.index ?? null,
      day,
      themeScores,
      text: textMatch,
      qualify,
      weight,
      matchedTerms
    };
  });
  const matched = details.filter((detail) => detail.qualify).length;
  const total = stories.length;
  const sparse = matched < SPARSE_THRESHOLD;
  const nodeByStory = /* @__PURE__ */ new Map();
  for (const detail of details) {
    const themeIds = pack.themes.filter((candidate) => (detail.themeScores.get(candidate.id)?.score ?? 0) > 0).map((candidate) => candidate.id);
    nodeByStory.set(detail.story.id, {
      storyId: detail.story.id,
      weight: Number(detail.weight.toFixed(3)),
      band: detail.qualify ? "foreground" : "context",
      point: detail.point,
      cell: detail.cell,
      ts: detail.story.ts || null,
      lang: detail.story.lang || null,
      author: detail.story.author_pseudonym,
      mediaKinds: [...new Set(detail.story.media.map((media) => media.kind))],
      themeIds,
      matchedTerms: detail.matchedTerms.slice(0, 8),
      excerpt: detail.story.text.slice(0, 140),
      label: storyPlaceLabel(detail.story),
      noGeo: detail.point === null
    });
  }
  const nodes = [...nodeByStory.values()].sort((a, b) => {
    if (a.band !== b.band) return a.band === "foreground" ? -1 : 1;
    return b.weight - a.weight || a.storyId.localeCompare(b.storyId);
  });
  const themesById = new Map(pack.themes.map((candidate) => [candidate.id, candidate]));
  const relationCounts = /* @__PURE__ */ new Map();
  const candidates = [];
  for (let i = 0; i < details.length; i += 1) {
    for (let j = i + 1; j < details.length; j += 1) {
      const left = details[i];
      const right = details[j];
      const band = left.qualify && right.qualify ? "foreground" : "context";
      const add = (type, weight, explanation2) => {
        if (weight < 0.15) return;
        relationCounts.set(type, (relationCounts.get(type) ?? 0) + 1);
        candidates.push({
          id: `${type}:${left.story.id}:${right.story.id}`,
          from: left.story.id,
          to: right.story.id,
          type,
          weight: Number(weight.toFixed(3)),
          band,
          explanation: explanation2
        });
      };
      if (left.point && right.point) {
        const meters = haversineMeters(left.point, right.point);
        if (meters <= pack.fabric.proximityMeters) {
          const weight = 0.35 + 0.65 * (1 - meters / pack.fabric.proximityMeters);
          add("proximity", weight, explainEdge({ type: "proximity", meters, radiusM: pack.fabric.proximityMeters }, lang));
        }
      }
      const leftArea = left.story.area?.trim() ?? "";
      const rightArea = right.story.area?.trim() ?? "";
      const sameArea = leftArea.length > 1 && rightArea.length > 1 && areasOverlap(leftArea, rightArea);
      if (left.cell && right.cell && left.cell === right.cell) {
        add("place", 0.9, explainEdge({ type: "place", cell: left.cell, ...sameArea ? { place: leftArea } : {} }, lang));
      } else if (sameArea) {
        add("place", 0.85, explainEdge({ type: "place", place: leftArea }, lang));
      }
      const sharedTerms = [...left.index.tokens].filter((token3) => right.index.tokens.has(token3));
      const sharedEntities = [...left.index.entities].filter((entity) => right.index.entities.has(entity));
      if (sharedTerms.length >= 2 || sharedEntities.length >= 1) {
        const weight = Math.min(0.85, 0.28 + Math.log1p(sharedTerms.length) * 0.12 + (sharedEntities.length ? 0.12 : 0));
        add("cooccurrence", weight, explainEdge({ type: "cooccurrence", sharedTerms: [...sharedEntities, ...sharedTerms].slice(0, 4) }, lang));
      }
      const leftThemes = [...left.themeScores.entries()].filter(([, value]) => value.score > 0).map(([id]) => id);
      const rightThemes = new Set([...right.themeScores.entries()].filter(([, value]) => value.score > 0).map(([id]) => id));
      const sharedThemes = leftThemes.filter((id) => rightThemes.has(id));
      const topicLabels = [];
      const seenTopic = /* @__PURE__ */ new Set();
      const pushTopic = (label) => {
        const key = label.trim().toLowerCase();
        if (!key || seenTopic.has(key)) return;
        seenTopic.add(key);
        topicLabels.push(label);
      };
      for (const id of sharedThemes.slice(0, 3)) {
        const label = localizedTheme(themesById.get(id), lang);
        if (label) pushTopic(label);
      }
      for (const authored of sharedAuthoredThemes(left.story, right.story)) {
        const packTheme = pack.themes.find((candidate) => foldTheme(candidate.id) === foldTheme(authored) || foldTheme(candidate.label.it) === foldTheme(authored) || foldTheme(candidate.label.en) === foldTheme(authored));
        pushTopic(packTheme ? localizedTheme(packTheme, lang) : authored);
      }
      if (topicLabels.length) {
        add("topic", Math.min(1, 0.4 + topicLabels.length * 0.2), explainEdge({ type: "topic", sharedThemes: topicLabels.slice(0, 4) }, lang));
      }
      const similarity = semanticSimilarity(left.index, right.index, documentFrequency, corpusSize);
      if (similarity >= SEMANTIC_MIN) {
        add("semantic", Math.min(1, 0.3 + similarity), explainEdge({ type: "semantic", similarity }, lang));
      }
      if (left.story.author_pseudonym && left.story.author_pseudonym === right.story.author_pseudonym) {
        add("author_community", 0.75, explainEdge({ type: "author_community" }, lang));
      }
    }
  }
  const sorted = candidates.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  const queues = /* @__PURE__ */ new Map();
  for (const edge of sorted) {
    const list = queues.get(edge.type) ?? [];
    list.push(edge);
    queues.set(edge.type, list);
  }
  const orderedTypes = [...queues.keys()].sort((a, b) => (queues.get(b)[0]?.weight ?? 0) - (queues.get(a)[0]?.weight ?? 0));
  const perNode = /* @__PURE__ */ new Map();
  const edges = [];
  let progress = true;
  while (edges.length < MAX_EDGES && progress) {
    progress = false;
    for (const type of orderedTypes) {
      const queue = queues.get(type);
      while (queue.length > 0 && edges.length < MAX_EDGES) {
        const edge = queue.shift();
        const leftCount = perNode.get(edge.from) ?? 0;
        const rightCount = perNode.get(edge.to) ?? 0;
        if (leftCount >= MAX_EDGES_PER_NODE || rightCount >= MAX_EDGES_PER_NODE) continue;
        edges.push(edge);
        perNode.set(edge.from, leftCount + 1);
        perNode.set(edge.to, rightCount + 1);
        progress = true;
        break;
      }
      if (edges.length >= MAX_EDGES) break;
    }
  }
  const zoneMap = /* @__PURE__ */ new Map();
  for (const detail of details) {
    if (!detail.qualify || !detail.point || !detail.cell) continue;
    const label = nodeByStory.get(detail.story.id)?.label ?? storyPlaceLabel(detail.story);
    const current = zoneMap.get(detail.cell);
    if (current) {
      current.count += 1;
      current.weight = Number(Math.max(current.weight, detail.weight).toFixed(3));
      if (label && !current.labels.includes(label)) current.labels.push(label);
    } else {
      zoneMap.set(detail.cell, {
        cell: detail.cell,
        center: detail.point,
        count: 1,
        weight: Number(detail.weight.toFixed(3)),
        labels: label ? [label] : []
      });
    }
  }
  const zones = [...zoneMap.values()].sort((a, b) => b.count - a.count || b.weight - a.weight).slice(0, 24).map((zone) => {
    const label = zone.labels.slice(0, 2).join(" \xB7 ") || (lang === "en" ? "Place" : "Luogo");
    return {
      cell: zone.cell,
      center: zone.center,
      count: zone.count,
      weight: zone.weight,
      label,
      explanation: lang === "en" ? `${zone.count} relevant ${zone.count === 1 ? "story" : "stories"} in ${label}` : `${zone.count} storie rilevanti in ${label}`
    };
  });
  const suggestions = [];
  if (matched === 0) {
    for (const candidate of pack.themes) {
      if (candidate.id === themeId) continue;
      const count = details.filter((detail) => (detail.themeScores.get(candidate.id)?.score ?? 0) > 0).length;
      if (count > 0) suggestions.push({ themeId: candidate.id, label: candidate.label, count });
    }
    suggestions.sort((a, b) => b.count - a.count);
    suggestions.splice(3);
  }
  const geoForeground = details.filter((detail) => detail.qualify && detail.point).length;
  const degradedReasons = [];
  if (total < SPARSE_THRESHOLD) degradedReasons.push("few_stories");
  if (matched < SPARSE_THRESHOLD) degradedReasons.push("few_foreground");
  if (matched > 0 && geoForeground === 0) degradedReasons.push("no_geo");
  if (matched <= 1) degradedReasons.push("single_story");
  if (edges.length === 0) degradedReasons.push("no_edges");
  const relations = RELATION_TYPES.map((type) => {
    const count = edges.filter((edge) => edge.type === type).length;
    return { type, available: count > 0, count };
  });
  const resolvedFilter = {
    places: [.../* @__PURE__ */ new Set([dzId, pack.territoryId])].filter(Boolean),
    ...theme ? { categories: [...theme.categories], themeId: theme.id } : {},
    ...window ? { timeWindow: window } : {},
    ...textActive ? { textMatch: text } : {},
    radiusM: pack.fabric.proximityMeters,
    matchMode: themeActive || textActive || window ? "lexical+entities" : "ordinary",
    ...event ? { eventId: event.templateId } : {},
    notes
  };
  const activeParts = (themeActive ? 1 : 0) + (textActive ? 1 : 0) + (window ? 1 : 0);
  const explanation = explainState({
    lang,
    query,
    themeLabel: localizedTheme(theme, lang),
    event: event ?? void 0,
    window: window && window.from !== "0000-01-01" && window.to !== "9999-12-31" ? window : void 0,
    matched,
    total,
    sparse,
    suggestions,
    activeParts
  });
  const coverage = { matched, total, sparse };
  return {
    query,
    resolvedFilter,
    stories: nodes,
    fabric: {
      modes: ["filaments", "field"],
      excludedModes: ["weave"],
      nodes,
      edges,
      zones,
      indicators: {
        stories: total,
        foreground: matched,
        context: total - matched,
        edges: edges.length,
        sparse,
        degradedReasons
      },
      relations
    },
    explanation,
    coverage,
    suggestions,
    lang,
    computedAt: now.toISOString()
  };
}

// src/core/state/url.ts
var ID_RE3 = /^[a-z0-9][a-z0-9_-]{1,63}$/;
function cleanId(value) {
  return value && ID_RE3.test(value) ? value : void 0;
}
function cleanText(value) {
  if (!value) return void 0;
  const text = value.trim().slice(0, 200);
  return text || void 0;
}
function cleanDay(value) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : void 0;
}
function cleanYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : void 0;
}
function composeQuery(parts) {
  const themeId = parts.themeId?.trim() || void 0;
  const eventId = parts.eventId?.trim() || void 0;
  const text = parts.text?.trim() || void 0;
  const from = parts.from?.trim() || void 0;
  const to = parts.to?.trim() || void 0;
  if (themeId && !text && !eventId && !from && !to) return { kind: "theme", themeId };
  if (eventId && !text && !themeId && !from && !to) {
    return { kind: "event", eventId, ...parts.year ? { year: parts.year } : {} };
  }
  if (text && !themeId && !eventId && !from && !to) return { kind: "search", text };
  return {
    kind: "free",
    ...themeId ? { themeId } : {},
    ...eventId ? { eventId } : {},
    ...text ? { text } : {},
    ...parts.year ? { year: parts.year } : {},
    ...from ? { from } : {},
    ...to ? { to } : {}
  };
}
function parseUrlParams(search) {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const themeId = cleanId(params.get("theme"));
  const text = cleanText(params.get("q"));
  const eventId = cleanId(params.get("event"));
  const from = cleanDay(params.get("from"));
  const to = cleanDay(params.get("to"));
  const year = cleanYear(params.get("year"));
  const dz = cleanId(params.get("dz"));
  const pack = cleanId(params.get("pack"));
  const pm = params.get("pm") === "1";
  const opacityRaw = Number(params.get("fo"));
  const curvatureRaw = Number(params.get("cur"));
  const thicknessRaw = Number(params.get("th"));
  const haloRaw = Number(params.get("hal"));
  const palette = params.get("pal");
  const fabricParamPresent = ["fm", "fo", "pal", "cur", "th", "hal"].some((key) => params.get(key) !== null);
  const fabricOn = params.get("fab") === "1" || params.get("fab") !== "0" && fabricParamPresent;
  const fabric2 = {
    ...fabricOn ? { on: true } : {},
    ...params.get("fm") === "field" || params.get("fm") === "filaments" ? { mode: params.get("fm") } : {},
    ...Number.isFinite(opacityRaw) && params.get("fo") !== null ? { opacity: Math.min(1, Math.max(0, opacityRaw / 100)) } : {},
    ...palette && /^[a-z0-9_]{2,30}$/.test(palette) ? { palette } : {},
    ...Number.isFinite(curvatureRaw) && params.get("cur") !== null ? { curvature: Math.min(1, Math.max(0, curvatureRaw / 100)) } : {},
    ...Number.isFinite(thicknessRaw) && params.get("th") !== null ? { thickness: Math.min(6, Math.max(0.5, thicknessRaw / 10)) } : {},
    ...Number.isFinite(haloRaw) && params.get("hal") !== null ? { halo: Math.min(1, Math.max(0, haloRaw / 100)) } : {}
  };
  const query = composeQuery({ ...themeId ? { themeId } : {}, ...text ? { text } : {}, ...eventId ? { eventId } : {}, ...year ? { year } : {}, ...from ? { from } : {}, ...to ? { to } : {} });
  return { ...dz ? { dz } : {}, ...pack ? { pack } : {}, pm, query, fabric: fabric2, ...year ? { year } : {} };
}

// netlify/functions/state.ts
var PACKS_STORE = "assist-urban-packs";
var ZONES_STORE2 = "assist-urban-zones";
var PACK_KEY = "pack:";
var CORS5 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
var ID_RE4 = /^[a-z0-9][a-z0-9_-]{1,63}$/;
var DAY_RE2 = /^\d{4}-\d{2}-\d{2}$/;
var MAX_TEXT2 = 200;
function json6(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS5, "Content-Type": "application/json" }
  });
}
function messageOf2(err) {
  return err instanceof Error ? err.message : "state failure";
}
async function storedPacks() {
  try {
    const store = getStore(PACKS_STORE, { consistency: "strong" });
    const listed = await store.list({ prefix: PACK_KEY });
    const packs = [];
    for (const blob of listed.blobs) {
      const raw = await store.get(blob.key, { type: "json" });
      const parsed = parseProjectPack(raw);
      if (parsed.ok) packs.push(parsed.pack);
    }
    return packs;
  } catch {
    return [];
  }
}
async function storedZones() {
  try {
    const store = getStore(ZONES_STORE2, { consistency: "strong" });
    const listed = await store.list({ prefix: "zone:" });
    const zones = [];
    for (const blob of listed.blobs) {
      const zone = await store.get(blob.key, { type: "json" });
      if (zone) zones.push(zone);
    }
    return zones;
  } catch {
    return [];
  }
}
function zoneLike(zone) {
  return {
    id: zone.id,
    name: zone.name,
    city: zone.city,
    center: zone.center,
    zoom: zone.zoom,
    focus: zone.focus
  };
}
async function resolveZone(dz, pack) {
  const zones = [...SEED_ZONES, ...await storedZones()];
  const found = zones.find((zone) => zone.id === dz);
  if (found) return zoneLike(found);
  if (pack) {
    return {
      id: dz,
      name: pack.name,
      city: pack.territoryId,
      center: pack.territory.center,
      zoom: pack.territory.zoom,
      focus: pack.copy.title
    };
  }
  return null;
}
function queryFromRecord(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const themeId = typeof input.themeId === "string" && ID_RE4.test(input.themeId) ? input.themeId : void 0;
  const eventId = typeof input.eventId === "string" && ID_RE4.test(input.eventId) ? input.eventId : void 0;
  const text = typeof input.text === "string" ? input.text.trim().slice(0, MAX_TEXT2) : "";
  const from = typeof input.from === "string" && DAY_RE2.test(input.from) ? input.from : void 0;
  const to = typeof input.to === "string" && DAY_RE2.test(input.to) ? input.to : void 0;
  const year = Number(input.year);
  const safeYear = Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : void 0;
  if (input.kind === "theme" && themeId) return { kind: "theme", themeId };
  if (input.kind === "search" && text) return { kind: "search", text };
  if (input.kind === "event" && eventId) return { kind: "event", eventId, ...safeYear ? { year: safeYear } : {}, ...from ? { from } : {}, ...to ? { to } : {} };
  return {
    kind: "free",
    ...text ? { text } : {},
    ...themeId ? { themeId } : {},
    ...eventId ? { eventId } : {},
    ...safeYear ? { year: safeYear } : {},
    ...from ? { from } : {},
    ...to ? { to } : {}
  };
}
async function loadStories(dz) {
  const store = getStore(STORIES_STORE, { consistency: "strong" });
  const listed = await store.list({ prefix: storyPrefix(dz) });
  const keys = listed.blobs.map((blob) => blob.key).slice(-MAX_STORED_STORIES);
  const stories = [];
  for (const key of keys) {
    const stored = await store.get(key, { type: "json" });
    if (stored && stored.dz === dz) stories.push(stored);
  }
  return stories;
}
function calendarFor(pack, year) {
  const templates = new Map(EVENT_TEMPLATES.map((template) => [template.id, template]));
  for (const template of pack.eventTemplates) templates.set(template.id, template);
  return buildCalendar([...templates.values()], pack.territoryId, year, pack.includeNational, pack.events);
}
function langOf(value) {
  return value === "en" ? "en" : "it";
}
var state_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS5 });
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const parsed = parseUrlParams(url.search);
      const dz2 = normalizeDz(parsed.dz);
      if (!dz2) return json6(400, { error: "valid dz required" });
      const packs = await storedPacks();
      const zone2 = await resolveZone(dz2);
      if (!zone2) return json6(404, { error: "zone not found" });
      let pack2;
      if (parsed.pack) {
        const explicit = findPack(parsed.pack, packs);
        if (!explicit) return json6(404, { error: "pack not found" });
        pack2 = explicit;
      } else {
        pack2 = resolvePackForZone(zone2, { stored: packs });
      }
      const year2 = parsed.year ?? (/* @__PURE__ */ new Date()).getUTCFullYear();
      const calendar2 = calendarFor(pack2, year2);
      const stories2 = await loadStories(dz2);
      const state2 = computeState({
        stories: stories2,
        pack: pack2,
        calendar: calendar2,
        query: parsed.query,
        options: { lang: langOf(url.searchParams.get("lang")), dzId: dz2 }
      });
      return json6(200, { state: state2, pack: pack2, calendar: calendar2 });
    }
    if (req.method !== "POST") return json6(405, { error: "method not allowed" });
    const body = await req.json();
    const dz = normalizeDz(body.dz);
    if (!dz) return json6(400, { error: "valid dz required" });
    let pack = null;
    if (body.pack) {
      const parsed = parseProjectPack(body.pack);
      if (!parsed.ok) return json6(400, { error: "invalid pack", issues: parsed.issues });
      pack = parsed.pack;
    }
    const zone = await resolveZone(dz, pack ?? void 0);
    if (!zone) return json6(404, { error: "zone not found" });
    if (!pack) {
      pack = resolvePackForZone(zone, { stored: await storedPacks() });
    }
    const yearRaw = Number(body.year);
    const year = Number.isInteger(yearRaw) && yearRaw >= 1900 && yearRaw <= 2200 ? yearRaw : (/* @__PURE__ */ new Date()).getUTCFullYear();
    const calendar = calendarFor(pack, year);
    const stories = await loadStories(dz);
    const state = computeState({
      stories,
      pack,
      calendar,
      query: queryFromRecord(body.query),
      options: { lang: langOf(body.lang), dzId: dz }
    });
    return json6(200, { state, pack, calendar });
  } catch (err) {
    return json6(503, { error: "state unavailable", detail: messageOf2(err) });
  }
};

// netlify/functions/telemetry.ts
var STORE3 = "assist-urban-telemetry";
var PREFIX3 = "ev:";
var MAX_EVENTS2 = 500;
var MAX_STRING = 200;
var EVENT_RE = /^[a-z][a-z0-9_.-]{2,40}$/;
var ALLOWED_KEYS = /* @__PURE__ */ new Set([
  "build",
  "route",
  "status",
  "durationMs",
  "kind",
  "network",
  "dz",
  "error",
  "count",
  "note",
  "online",
  "pack",
  "mode",
  "queryKind",
  "matched",
  "total"
]);
var CORS6 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function json7(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS6, "Content-Type": "application/json" }
  });
}
function cleanData(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (typeof value === "string") out[key] = value.slice(0, MAX_STRING);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
  }
  return out;
}
function eventKey() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${PREFIX3}${String(Date.now()).padStart(13, "0")}:${suffix}`;
}
var telemetry_default = async (req, _ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS6 });
  if (req.method !== "POST") return json7(405, { error: "method not allowed" });
  try {
    const body = await req.json();
    const event = typeof body.event === "string" ? body.event : "";
    if (!EVENT_RE.test(event)) return json7(400, { error: "valid event required" });
    const data = cleanData(body.data);
    const store = getStore(STORE3, { consistency: "strong" });
    await store.setJSON(eventKey(), { event, data, at: (/* @__PURE__ */ new Date()).toISOString() });
    const listed = await store.list({ prefix: PREFIX3 });
    const keys = listed.blobs.map((blob) => blob.key);
    const excess = keys.slice(0, Math.max(0, keys.length - MAX_EVENTS2));
    for (const key of excess) await store.delete(key);
    return json7(202, { accepted: true });
  } catch {
    return json7(202, { accepted: false });
  }
};

// netlify/functions/media.ts
var media_default = async (req, _ctx) => {
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[a-f0-9]{18}$/.test(id)) return new Response(JSON.stringify({ error: "bad id" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  const store = getStore("assist-urban-media", { consistency: "strong" });
  const blob = await store.get(`media:${id}`, { type: "arrayBuffer" });
  if (!blob) return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { ...cors, "Content-Type": "application/json" } });
  const rawMeta = await store.getMetadata(`media:${id}`);
  const meta = rawMeta && typeof rawMeta === "object" && "metadata" in rawMeta ? rawMeta.metadata : rawMeta;
  const contentType = meta?.contentType ?? "application/octet-stream";
  return new Response(blob, {
    status: 200,
    headers: { ...cors, "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" }
  });
};

// netlify/functions/lib/media.ts
var MEDIA_MAX_TOTAL = 50 * 1024 * 1024;
var MEDIA_MAX_PER_FILE = 50 * 1024 * 1024;
var CHUNK_SIZE = 4 * 1024 * 1024;
function kindOf(contentType) {
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "video";
  if (contentType.startsWith("audio/")) return "audio";
  if (contentType.startsWith("text/") || contentType === "application/json" || contentType === "application/pdf") return "text";
  return null;
}
function isAllowedType(contentType) {
  return kindOf(contentType) !== null;
}
function validateMediaFile(contentType, size) {
  if (!isAllowedType(contentType)) return { ok: false, error: `type not allowed: ${contentType}` };
  if (size > MEDIA_MAX_PER_FILE) return { ok: false, error: `file exceeds 50 MB` };
  return { ok: true };
}
function chunksFor(size) {
  return Math.max(1, Math.ceil(size / CHUNK_SIZE));
}
function mediaId() {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// netlify/functions/media-upload.ts
var media_upload_default = async (req, _ctx) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-media-id, x-chunk-index, x-chunk-total"
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const store = getStore("assist-urban-media", { consistency: "strong" });
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const session = url.searchParams.get("session");
      if (session !== null) {
        if (!/^[a-f0-9]{18}$/.test(session)) return json8(400, { error: "bad session" }, cors);
        const init = await store.get(`init:${session}`, { type: "json" });
        if (!init) return json8(404, { error: "upload session not found" }, cors);
        const listed = await store.list({ prefix: `chunk:${session}:` });
        const received = listed.blobs.map((blob2) => Number(blob2.key.split(":").at(-1))).filter((index2) => Number.isInteger(index2) && index2 >= 0 && index2 < init.chunks).sort((a, b) => a - b);
        return json8(200, { id: session, chunks: init.chunks, received }, cors);
      }
      const id2 = url.searchParams.get("id");
      if (!id2 || !/^[a-f0-9]{18}$/.test(id2)) return json8(400, { error: "bad id" }, cors);
      const blob = await store.get(`media:${id2}`, { type: "arrayBuffer" });
      if (!blob) return json8(404, { error: "not found" }, cors);
      const rawMeta = await store.getMetadata(`media:${id2}`);
      const meta = rawMeta && typeof rawMeta === "object" && "metadata" in rawMeta ? rawMeta.metadata : rawMeta;
      const contentType = meta?.contentType ?? "application/octet-stream";
      return new Response(blob, {
        status: 200,
        headers: { ...cors, "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" }
      });
    }
    if (req.method !== "POST") return json8(405, { error: "method not allowed" }, cors);
    const contentTypeHeader = req.headers.get("content-type") ?? "";
    if (contentTypeHeader.includes("application/json")) {
      const body = await req.json();
      const init = body?.init;
      if (!init || typeof init.contentType !== "string" || typeof init.size !== "number") {
        return json8(400, { error: "expected { init: { contentType, size } }" }, cors);
      }
      const check = validateMediaFile(init.contentType, init.size);
      if (!check.ok) return json8(415, { error: check.error }, cors);
      const id2 = mediaId();
      await store.setJSON(`init:${id2}`, {
        contentType: init.contentType,
        size: init.size,
        chunks: chunksFor(init.size)
      });
      return json8(200, { id: id2, chunkSize: CHUNK_SIZE, chunks: chunksFor(init.size) }, cors);
    }
    const id = req.headers.get("x-media-id") ?? "";
    const index = Number(req.headers.get("x-chunk-index") ?? "0");
    const total = Number(req.headers.get("x-chunk-total") ?? "0");
    if (!/^[a-f0-9]{18}$/.test(id) || !Number.isInteger(index) || index < 0 || !Number.isInteger(total) || total < 1) {
      return json8(400, { error: "bad chunk headers" }, cors);
    }
    const initRaw = await store.get(`init:${id}`, { type: "json" });
    if (!initRaw) return json8(404, { error: "upload session not found" }, cors);
    if (total !== initRaw.chunks) return json8(400, { error: "chunk count mismatch" }, cors);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.byteLength > CHUNK_SIZE) return json8(413, { error: "chunk too large" }, cors);
    await store.set(`chunk:${id}:${index}`, bytes.buffer);
    if (index < total - 1) return json8(200, { received: index + 1, done: false }, cors);
    const parts = [];
    let assembled = 0;
    for (let i = 0; i < total; i++) {
      const chunk = await store.get(`chunk:${id}:${i}`, { type: "arrayBuffer" });
      if (!chunk) return json8(400, { error: `missing chunk ${i}` }, cors);
      parts.push(new Uint8Array(chunk));
      assembled += chunk.byteLength;
    }
    if (assembled !== initRaw.size || assembled > MEDIA_MAX_TOTAL) {
      return json8(400, { error: "assembled size mismatch / over budget" }, cors);
    }
    const blobData = new Uint8Array(assembled);
    let offset = 0;
    for (const part of parts) {
      blobData.set(part, offset);
      offset += part.byteLength;
    }
    await store.set(`media:${id}`, blobData.buffer, {
      metadata: { contentType: initRaw.contentType, size: assembled }
    });
    for (let i = 0; i < total; i++) await store.delete(`chunk:${id}:${i}`);
    await store.delete(`init:${id}`);
    return json8(200, { id, done: true, kind: kindOf(initRaw.contentType) }, cors);
  } catch (err) {
    return json8(500, { error: err instanceof Error ? err.message : "media upload failure" }, cors);
  }
};
function json8(status, body, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" }
  });
}

// netlify/functions/geocode.ts
var PHOTON_SEARCH_URL = "https://photon.komoot.io/api/";
var PHOTON_REVERSE_URL = "https://photon.komoot.io/reverse";
var MAX_QUERY = 200;
function json9(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
function validCoord(latRaw, lonRaw) {
  if (latRaw === null || lonRaw === null) return null;
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}
async function handler2(request) {
  if (request.method !== "GET") return json9(405, { error: "Method not allowed" });
  const requestUrl = new URL(request.url);
  const reverseRaw = requestUrl.searchParams.get("reverse");
  const reverse = reverseRaw === "1" || reverseRaw === "true";
  let upstreamUrl;
  if (reverse) {
    const coords = validCoord(requestUrl.searchParams.get("lat"), requestUrl.searchParams.get("lon"));
    if (!coords) return json9(400, { error: "reverse lookup needs valid lat and lon" });
    upstreamUrl = `${PHOTON_REVERSE_URL}?${new URLSearchParams({ lat: String(coords.lat), lon: String(coords.lon), limit: "1" }).toString()}`;
  } else {
    const q = (requestUrl.searchParams.get("q") ?? "").trim();
    if (!q || q.length > MAX_QUERY) return json9(400, { error: "q is required (1\u2013200 characters)" });
    const params = new URLSearchParams({ q, limit: "5" });
    const coords = validCoord(requestUrl.searchParams.get("lat"), requestUrl.searchParams.get("lon"));
    if (coords) {
      params.set("lat", String(coords.lat));
      params.set("lon", String(coords.lon));
    }
    upstreamUrl = `${PHOTON_SEARCH_URL}?${params.toString()}`;
  }
  try {
    const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(15e3) : void 0;
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: "application/json", "User-Agent": "urban-assist-lab/1.0" },
      ...signal ? { signal } : {}
    });
    if (!upstream.ok) return json9(502, { error: `Geocoder upstream error (${upstream.status})` });
    const text = await upstream.text();
    return new Response(text, {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "geocoder unreachable";
    return json9(502, { error: "Geocoder unreachable", detail: message.slice(0, 200) });
  }
}

// netlify/functions/llm.ts
var MAX_BODY_CHARS = 12e4;
var MAX_NODES = 60;
var MAX_EDGES2 = 120;
var MAX_EXCERPT = 320;
var MAX_QUESTION = 800;
var MAX_CATEGORIES = 40;
var MAX_OUTPUT = 12e3;
var DEFAULT_TIMEOUT_MS = 6e4;
var ALLOWED_TASKS = /* @__PURE__ */ new Set(["interpret", "predict"]);
var ALLOWED_MEDIA = /* @__PURE__ */ new Set(["image", "video", "audio", "text"]);
function env2(name) {
  const proc = globalThis.process;
  return proc?.env?.[name];
}
function json10(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
function textField(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function safeId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{3,64}$/.test(value) ? value : null;
}
function safeCell(value) {
  return typeof value === "string" && /^gr_r[5-9]_-?\d+(?:\.\d+)?_-?\d+(?:\.\d+)?$/.test(value) ? value.slice(0, 48) : null;
}
function chatUrl(base) {
  const trimmed = base.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/chat/completions") ? trimmed : `${trimmed}/chat/completions`;
}
function normalizedConfig() {
  const base = env2("LLM_BASE_URL")?.trim();
  const model = env2("LLM_MODEL")?.trim();
  if (!base || !model) return null;
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { url: chatUrl(base), model, apiKey: env2("LLM_API_KEY")?.trim() ?? "" };
}
function visitorConfig(raw) {
  if (raw === void 0 || raw === null) return null;
  if (typeof raw !== "object") return { error: "invalid config" };
  const record = raw;
  const base = typeof record.baseUrl === "string" ? record.baseUrl.trim().slice(0, 500) : "";
  const model = typeof record.model === "string" ? record.model.trim().slice(0, 120) : "";
  const apiKey = typeof record.apiKey === "string" ? record.apiKey.trim().slice(0, 500) : "";
  if (!base || !model) return { error: "config requires baseUrl and model" };
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return { error: "config baseUrl must be http(s)" };
  } catch {
    return { error: "config baseUrl is invalid" };
  }
  return { url: chatUrl(base), model, apiKey };
}
function cleanInput(raw) {
  if (!raw || typeof raw !== "object") return { error: "invalid JSON body" };
  const body = raw;
  const task = typeof body.task === "string" && ALLOWED_TASKS.has(body.task) ? body.task : null;
  if (!task) return { error: "task must be interpret or predict" };
  const lang = body.lang === "en" ? "en" : "it";
  const zoneRaw = body.zone && typeof body.zone === "object" ? body.zone : {};
  const zone = {
    id: textField(zoneRaw.id, 64) || "dz",
    label: textField(zoneRaw.label, 80),
    city: textField(zoneRaw.city, 80),
    focus: textField(zoneRaw.focus, 240)
  };
  const question = textField(body.question, MAX_QUESTION);
  const statsRaw = body.stats && typeof body.stats === "object" ? body.stats : {};
  const stats = {};
  for (const key of ["stories", "nodes", "edges", "geolocated", "withMedia", "categories"]) {
    const value = Number(statsRaw[key]);
    if (Number.isFinite(value)) stats[key] = Math.max(0, Math.floor(value));
  }
  const categories = Array.isArray(body.categories) ? body.categories.slice(0, MAX_CATEGORIES).map((item) => {
    const record = item && typeof item === "object" ? item : {};
    return { id: textField(record.id, 48), label: textField(record.label, 60) };
  }).filter((item) => item.id && item.label) : [];
  const nodes = Array.isArray(body.nodes) ? body.nodes.slice(0, MAX_NODES).map((item) => {
    const record = item && typeof item === "object" ? item : {};
    const id = safeId(record.id);
    if (!id) return null;
    const media = Array.isArray(record.media) ? record.media.filter((kind) => typeof kind === "string" && ALLOWED_MEDIA.has(kind)).slice(0, 6) : [];
    const nodeCategories = Array.isArray(record.categories) ? record.categories.filter((value) => typeof value === "string").map((value) => value.slice(0, 60)).slice(0, 12) : [];
    return {
      id,
      cell: safeCell(record.cell),
      ts: typeof record.ts === "string" ? record.ts.slice(0, 32) : null,
      lang: typeof record.lang === "string" ? record.lang.slice(0, 8) : null,
      media,
      excerpt: textField(record.excerpt, MAX_EXCERPT),
      categories: nodeCategories
    };
  }).filter((node) => !!node) : [];
  const ids = new Set(nodes.map((node) => node.id));
  const edges = Array.isArray(body.edges) ? body.edges.slice(0, MAX_EDGES2).map((item) => {
    const record = item && typeof item === "object" ? item : {};
    const from = safeId(record.from);
    const to = safeId(record.to);
    if (!from || !to || !ids.has(from) || !ids.has(to)) return null;
    const weight = Number(record.weight);
    return {
      from,
      to,
      type: textField(record.type, 32) || "relation",
      weight: Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0,
      explanation: textField(record.explanation, 200)
    };
  }).filter((edge) => !!edge) : [];
  return { task, lang, zone, question, stats, categories, nodes, edges };
}
var SYSTEM_IT = `Sei un analista drammaturgico assistivo. Lavori SOLO sul corpus strutturato fornito (versioni ancorate a fatto, luogo, tempo e autore; celle geografiche anonime; archi tipizzati) e non inventi fatti, fonti o coordinate.
Regole vincolanti:
- Non decidi che cosa \xE8 vero e non dichiari quale versione sia la verit\xE0; rendi ispezionabile il ragionamento.
- Non etichetti attori, testate o comunit\xE0 come manipolatori.
- Distingui sempre ci\xF2 che \xE8 osservato nel corpus da ci\xF2 che \xE8 ipotesi interpretativa o previsione condizionale.
- Cita i nodi con il loro id (es. st_\u2026) o la cella anonima; non inventare id.
- Non localizzare persone n\xE9 ricostruire traiettorie: ragiona per celle aggregate.
- Se i dati sono scarsi o il grafo \xE8 incompleto, dichiaralo tra i limiti.
Formato della risposta: 1) Lettura del grafo; 2) Relazioni, contraddizioni, riusi e silenzi; 3) Ipotesi interpretative (o scenari predittivi condizionali, se il task \xE8 predict); 4) Che cosa verificare o chiedere; 5) Limiti. Rispondi in italiano, in modo conciso e operativo.`;
var SYSTEM_EN = `You are an assistive dramaturgical analyst. You work ONLY on the structured corpus provided (versions anchored to a fact, place, time and author; anonymous geographic cells; typed edges) and you do not invent facts, sources or coordinates.
Binding rules:
- You do not decide what is true and do not declare which version is true; you make the reasoning inspectable.
- You do not label actors, outlets or communities as manipulators.
- Always separate what is observed in the corpus from interpretive hypotheses or conditional predictions.
- Cite nodes by their id (e.g. st_\u2026) or anonymous cell; never invent ids.
- Do not locate people or reconstruct trajectories: reason by aggregated cells.
- If data is sparse or the graph incomplete, say so under limits.
Response format: 1) Reading of the graph; 2) Relations, contradictions, reuses and silences; 3) Interpretive hypotheses (or conditional predictive scenarios when task is predict); 4) What to verify or ask next; 5) Limits. Answer in English, concisely and operationally.`;
function systemPrompt(input) {
  const base = input.lang === "en" ? SYSTEM_EN : SYSTEM_IT;
  const taskLine = input.task === "predict" ? input.lang === "en" ? "Task: PREDICTIVE. Produce conditional, clearly hypothetical trajectories and signals to watch; never present them as forecasts or truth." : "Task: PREDITTIVO. Produci traiettorie condizionali e chiaramente ipotetiche e segnali da osservare; non presentarli mai come previsioni o verit\xE0." : input.lang === "en" ? "Task: INTERPRETIVE. Read the dramaturgical graph: dominant relations, contradictions, reuses, attribution shifts and silences." : "Task: INTERPRETATIVO. Leggi il grafo drammaturgico: relazioni dominanti, contraddizioni, riusi, slittamenti di attribuzione e silenzi.";
  return `${base}

${taskLine}`;
}
function userPrompt(input) {
  const payload = {
    zone: input.zone,
    stats: input.stats,
    categories: input.categories,
    nodes: input.nodes,
    edges: input.edges,
    ...input.question ? { question: input.question } : {}
  };
  return JSON.stringify(payload);
}
function extractContent(body) {
  if (!body || typeof body !== "object") return "";
  const choices = body.choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const message = choices[0].message;
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && typeof part.text === "string") return part.text;
      return "";
    }).join("");
  }
  return "";
}
async function handlePost(request) {
  const rawText = await request.text();
  if (rawText.length > MAX_BODY_CHARS) return json10(413, { error: "request too large" });
  let raw;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return json10(400, { error: "invalid JSON body" });
  }
  const rawRecord = raw && typeof raw === "object" ? raw : {};
  const visitor = visitorConfig(rawRecord.config);
  if (visitor && "error" in visitor) return json10(400, { error: visitor.error });
  const config = visitor ?? normalizedConfig();
  if (!config) {
    return json10(503, {
      error: "LLM not configured",
      code: "llm_not_configured",
      hint: "Set LLM_BASE_URL and LLM_MODEL on the server, or provide your own OpenAI-compatible API config (baseUrl, model, optional apiKey) with the request."
    });
  }
  const clean = cleanInput(raw);
  if ("error" in clean) return json10(400, { error: clean.error });
  const timeoutRaw = Number(env2("LLM_TIMEOUT_MS"));
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 5e3 && timeoutRaw <= 12e4 ? timeoutRaw : DEFAULT_TIMEOUT_MS;
  let upstream;
  try {
    const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(timeoutMs) : void 0;
    upstream = await fetch(config.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: systemPrompt(clean) },
          { role: "user", content: userPrompt(clean) }
        ],
        temperature: 0.2,
        max_tokens: 900,
        stream: false
      }),
      ...signal ? { signal } : {}
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "upstream request failed";
    return json10(502, { error: "LLM upstream unreachable", detail: message.slice(0, 200) });
  }
  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    return json10(502, {
      error: `LLM upstream error (${upstream.status})`,
      detail: detail.slice(0, 300)
    });
  }
  let body;
  try {
    body = await upstream.json();
  } catch {
    return json10(502, { error: "LLM upstream returned invalid JSON" });
  }
  const text = extractContent(body).trim().slice(0, MAX_OUTPUT);
  if (!text) return json10(502, { error: "LLM upstream returned an empty response" });
  const model = typeof body.model === "string" ? body.model : config.model;
  const usage = body.usage;
  return json10(200, { text, model, ...usage && typeof usage === "object" ? { usage } : {} });
}
async function handler3(request) {
  if (request.method === "GET") {
    const config = normalizedConfig();
    if (!config) {
      return json10(200, {
        configured: false,
        model: null,
        provider: null,
        hint: "Set LLM_BASE_URL and LLM_MODEL (open-source OpenAI-compatible endpoint, e.g. vLLM or Ollama); LLM_API_KEY is optional for local models."
      });
    }
    let provider = "";
    try {
      provider = new URL(config.url).host;
    } catch {
      provider = "";
    }
    return json10(200, { configured: true, model: config.model, provider });
  }
  if (request.method === "POST") return handlePost(request);
  return json10(405, { error: "Method not allowed" });
}

// server/api-entry.ts
var ROUTES = {
  "story": story_default,
  "zones": zones_default,
  "cities": cities_default,
  "curator": handler,
  "packs": packs_default,
  "state": state_default,
  "telemetry": telemetry_default,
  "media": media_default,
  "media-upload": media_upload_default,
  "geocode": handler2,
  "llm": handler3
};
async function readBody(req) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return void 0;
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (chunks.length === 0) return void 0;
  return new Uint8Array(Buffer.concat(chunks));
}
async function handler4(req, res) {
  const rawUrl = req.url || "/api";
  const route = rawUrl.split("?")[0].replace(/^\/api\//, "").replace(/\/+$/, "");
  const page = ROUTES[route];
  if (!page) {
    res.status(404).json({ error: "not found" });
    return;
  }
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(key, value.join(", "));
      else if (typeof value === "string") headers.set(key, value);
    }
    const body = await readBody(req);
    const url = `https://${req.headers.host || "localhost"}${rawUrl}`;
    const request = new Request(url, {
      method: req.method || "GET",
      headers,
      ...body ? { body } : {}
    });
    const response = await page(request, {});
    res.status(response.status);
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === "set-cookie") return;
      res.setHeader(key, value);
    });
    const payload = new Uint8Array(await response.arrayBuffer());
    res.send(Buffer.from(payload));
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "server error" });
  }
}
export {
  handler4 as default
};
