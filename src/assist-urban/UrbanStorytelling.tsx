import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mediaUrl } from './media-url'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  loadActiveZoneId,
  loadPilotMode,
  loadPilotZones,
  mergeZones,
  saveActiveZoneId,
  savePilotMode,
  savePilotZones,
  validateZoneInput,
  zoneById,
  type DramaturgicalZone,
  type PilotZoneInput,
} from './pipeline/dramaturgical-zones'
import type { PublishedStory } from './story.js'
import { MEDIA_TOTAL_BUDGET, guessMediaType, totalSize, uploadFile, validateBudget, type UploadResult } from './media-upload'
import { loadUiLang, storeUiLang, STR, type Strings, type UiLang } from './i18n'
import { loadMyStories, saveMyStories, type MyStories } from './my-stories'
import { loadZoneTokens, saveZoneTokens, type ZoneTokens } from './my-zones'
import { geocodePlace, geocodePlaceInCity, reverseGeocode } from './geocode'
import { nearestActiveZone } from './nearest-zone'
import { spreadMarkerPoints } from './marker-layout'
import { isBilingualZone, placeLabelForLang, placesForZone, type MapLang } from './map-places'
import { damascusTopoiForStory } from './book/network'
import { FORK_ZONE_ID, NAPOLI_SEED_DZ, NAPOLI_SEED_STORIES } from './seed-stories'
import { isChromaticColor, storyAccent } from './story-accent'
import {
  bboxCenterZoom,
  closeOrthogonalRing,
  geometryToLatLngs,
  latLngsToGeometry,
  orthogonalPoint,
  polygonAreaKm2,
  rectangleRing,
  snapPoint,
  validateZoneRing,
  type LatLng,
  type ZonePolygonGeometry,
} from './zone-geometry'
import {
  MAX_STORY_THEMES,
  findSuggestedTheme,
  normalizeStoryTheme,
  suggestedThemesForZone,
  themeLabel,
  type SuggestedTheme,
} from './story-themes'
import type { City } from './cities'
import StatePanel from './state-panel'
import AgendaPanel from './AgendaPanel'
import ProjectPanel from './project-panel'
import DocxImportPanel from './DocxImportPanel'
import StoryDetailDialog from './StoryDetailDialog'
import WhitepaperSection from './WhitepaperSection'
import ArchiveView from './ArchiveView'
import ReasoningPanel from './ReasoningPanel'
import { conicRing, loadImagePalette, type StoryPalette } from './dominant-color'
import { storyFabricPalette } from './filament-palette'
import { FabricOverlay, type FabricPick } from './fabric-overlay'
import { cacheState, fetchState, loadCachedState, type StateBundle } from './state-client'
import { cacheStories, isPublishedStory, loadCachedStories } from './story-cache'
import { OfflineBanner, ReportPanel, VersionBadge } from './robustness-panel'
import { installTelemetry, logTechnical, technicalContext, type TelemetryData } from './telemetry'
import { parseUrlParams, serializeUrlParams } from '../core/state/url.js'
import { RELATION_TYPES, type FabricConfig, type Query, type RelationType } from '../core/state/types.js'
import type { ProjectPack } from '../core/packs/types.js'
import { PALETTE_PRESETS } from '../core/packs/presets.js'
import {
  clearDraft,
  clearQueue,
  deleteQueueItem,
  listQueue,
  makeQueueId,
  saveQueueItem,
  type QueueItem,
  type QueueStatus,
} from './draft-store'
import './urban-storytelling.css'

const ARC_COLORS: Record<string, string> = {
  photo: '#4fb5ae', video: '#c46bff', audio: '#e1a33d', text: '#7c9dff',
  image: '#4fb5ae',
}

let zoneSyncStarted = false

interface PendingMedia {
  key: string
  dz: string
  file: File
  timeline: string
  caption: string
  status: QueueStatus
  progress: number
  received: number[]
  uploadId?: string
  kind?: UploadResult['kind']
  createdAt: string
}

function readUrlParams() {
  return typeof window === 'undefined' ? parseUrlParams('') : parseUrlParams(window.location.search)
}

function isOrdinaryQuery(query: Query): boolean {
  return query.kind === 'free'
    && !query.themeId && !query.eventId && !query.text && !query.from && !query.to
}

function defaultFabricConfig(reducedMotion: boolean): FabricConfig {
  return {
    enabled: false,
    opacity: 0.55,
    mode: 'filaments',
    palette: ['#0072B2', '#E69F00', '#009E73', '#000000'],
    curvature: 0.35,
    thickness: 1,
    halo: 0.4,
    nodeScale: 1,
    labelZoom: 16,
    fieldBandMeters: 450,
    relations: {
      proximity: true,
      place: true,
      cooccurrence: true,
      topic: true,
      semantic: true,
      author_community: true,
    },
    reducedMotion,
  }
}

function toQueueItem(item: PendingMedia): QueueItem {
  return {
    id: item.key,
    dz: item.dz,
    blob: item.file,
    type: item.file.type || guessMediaType(item.file.name),
    size: item.file.size,
    timeline: item.timeline,
    caption: item.caption,
    status: item.status,
    progress: item.progress,
    received: item.received,
    ...(item.uploadId ? { uploadId: item.uploadId } : {}),
    ...(item.kind ? { kind: item.kind } : {}),
    createdAt: item.createdAt,
  }
}

function relationLabel(t: Strings, type: RelationType): string {
  if (type === 'proximity') return t.relationProximity
  if (type === 'place') return t.relationPlace
  if (type === 'cooccurrence') return t.relationCooccurrence
  if (type === 'topic') return t.relationTopic
  if (type === 'semantic') return t.relationSemantic
  return t.relationAuthorCommunity
}

function paletteNameFor(colors: string[]): string | undefined {
  return PALETTE_PRESETS.find((preset) => preset.colors.join() === colors.join())?.name
}

function queueStatusLabel(t: Strings, status: QueueStatus): string {
  if (status === 'uploading') return t.queueStatusUploading
  if (status === 'done') return t.queueStatusDone
  if (status === 'error') return t.queueStatusError
  return t.queueStatusPending
}

const EMPTY_DRAFT: PilotZoneInput = {
  name: '', city: '', focusIt: '', focusEn: '', themeIt: '', themeEn: '',
  lat: '', lon: '', zoom: 14,
}

function browserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}


const MEDIA_SYMBOLS: Record<string, string> = {
  image: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.5v2.4M12 18.1v2.4M3.5 12h2.4M18.1 12h2.4M6 6l1.7 1.7M16.3 16.3L18 18M18 6l-1.7 1.7M7.7 16.3L6 18"/>',
  video: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10 9.2l5.2 2.8-5.2 2.8z"/>',
  audio: '<path d="M4 12h.01M7 9.2v5.6M10 6.4v11.2M13 8v8M16 10.2v3.6M19 12h.01"/>',
  text: '<path d="M6.5 4.5h11v15h-11z"/><path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"/>',
  mixed: '<rect x="4.5" y="7" width="12" height="12" rx="2"/><path d="M8 7V4.5h11.5V16"/>',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function storyIcon(story: PublishedStory, palette: StoryPalette | undefined, mapLang: MapLang, active = false): L.DivIcon {
  const image = story.media.find((media) => media.kind === 'image')
  const place = placeLabelForLang(story.area, mapLang)
  const label = escapeHtml(place || story.text.split('\n')[0]?.slice(0, 90) || 'story')
  if (image) {
    const accent = storyAccent(story, palette).accent
    const chromaticPalette = palette?.palette.filter((color) => isChromaticColor(color)) ?? []
    const ring = chromaticPalette.length > 0 ? conicRing(chromaticPalette) : accent
    const dominant = chromaticPalette.length > 0 ? palette!.dominant : accent
    return L.divIcon({
      className: `au-story-icon au-story-icon-photo${active ? ' is-selected' : ''}`,
      html: `<span class="au-story-icon-thumb" style="--ring:${ring};--dominant:${dominant}" title="${label}" aria-label="${label}"><img src="${mediaUrl(image.id)}" alt=""></span>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    })
  }
  const kinds = new Set(story.media.map((entry) => entry.kind))
  const kind = kinds.size > 1 ? 'mixed' : (story.media[0]?.kind ?? 'text')
  const color = ARC_COLORS[kind] ?? ARC_COLORS[story.media[0]?.kind ?? 'text'] ?? '#e66c52'
  const symbol = MEDIA_SYMBOLS[kind] ?? MEDIA_SYMBOLS.text
  return L.divIcon({
    className: `au-story-icon${active ? ' is-selected' : ''}`,
    html: `<span class="au-story-icon-badge" style="--pin:${color}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${symbol}</svg></span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })
}

function storyPoint(story: PublishedStory, fallback: [number, number]): [number, number] {
  if (!story.geo || !story.geo.index.startsWith('gr_')) return fallback
  const parts = story.geo.index.split('_')
  const lat = Number.parseFloat(parts[2] ?? '')
  const lon = Number.parseFloat(parts[3] ?? '')
  return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : fallback
}

export default function UrbanStorytelling() {
  useEffect(() => {
    document.documentElement.classList.add('urban-route')
    const viewport = document.querySelector('meta[name="viewport"]')
    const previous = viewport?.getAttribute('content') ?? null
    // Journalists on phones need pinch-zoom; the music forks keep their locked
    // viewport (the meta is restored when this route unmounts).
    viewport?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover')
    return () => {
      document.documentElement.classList.remove('urban-route')
      if (viewport && previous !== null) viewport.setAttribute('content', previous)
    }
  }, [])

  const storage = browserStorage()
  const mapDiv = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const pinRef = useRef<L.CircleMarker | null>(null)
  const storyLayer = useRef<L.LayerGroup | null>(null)
  const locationMarkerRef = useRef<L.CircleMarker | null>(null)
  const accuracyCircleRef = useRef<L.Circle | null>(null)
  const watchRef = useRef<number | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)

  const [ui, setUi] = useState<UiLang>(() => loadUiLang(storage))
  const [pilotZones, setPilotZones] = useState<DramaturgicalZone[]>(() => loadPilotZones(storage))
  const zones = useMemo(() => mergeZones(pilotZones), [pilotZones])
  const [zoneId, setZoneId] = useState(() => {
    const urlDz = readUrlParams().dz
    if (urlDz && zones.some((candidate) => candidate.id === urlDz)) return urlDz
    return loadActiveZoneId(storage, zones) ?? zones[0]!.id
  })
  const zone = zoneById(zones, zoneId)
  const zoneIdRef = useRef(zoneId)
  zoneIdRef.current = zoneId

  const [pilotMode, setPilotMode] = useState(() => loadPilotMode(storage))
  const [editorOpen, setEditorOpen] = useState(false)
  const [draft, setDraft] = useState<PilotZoneInput>(EMPTY_DRAFT)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [zoneSaving, setZoneSaving] = useState(false)
  const [zoneTokens, setZoneTokens] = useState<ZoneTokens>(() => loadZoneTokens(storage))
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null)
  const [regeocodingId, setRegeocodingId] = useState<string | null>(null)
  const [zoneNotice, setZoneNotice] = useState<string | null>(null)
  const [cities, setCities] = useState<City[]>([])
  const [cityEditorOpen, setCityEditorOpen] = useState(false)
  const [cityDraft, setCityDraft] = useState('')
  const [citySaving, setCitySaving] = useState(false)
  const [cityError, setCityError] = useState<string | null>(null)
  const [cityNotice, setCityNotice] = useState<string | null>(null)
  const cityOptions = useMemo(() => {
    const names = new Set<string>()
    for (const candidate of zones) if (candidate.city.trim()) names.add(candidate.city.trim())
    for (const city of cities) if (city.name.trim()) names.add(city.name.trim())
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [cities, zones])

  const [point, setPoint] = useState<[number, number] | null>(null)
  const [currentLocation, setCurrentLocation] = useState<[number, number] | null>(null)
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [follow, setFollow] = useState(false)
  const [text, setText] = useState('')
  const [lang, setLang] = useState<string>(ui)
  const [area, setArea] = useState('')
  const [storyThemes, setStoryThemes] = useState<string[]>([])
  const [themeInput, setThemeInput] = useState('')
  const [areaError, setAreaError] = useState<string | null>(null)
  const [mapLang, setMapLang] = useState<MapLang>(() => {
    if (typeof window === 'undefined') return 'both'
    try {
      const stored = window.localStorage.getItem('assist-urban.map-lang.v1')
      return stored === 'en' || stored === 'ar' || stored === 'both' ? stored : 'both'
    } catch { return 'both' }
  })
  const [curatorToken, setCuratorToken] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    try { return window.localStorage.getItem('assist-urban.curator-token.v1') ?? '' } catch { return '' }
  })
  const [curatorInput, setCuratorInput] = useState('')
  const [curatorVerified, setCuratorVerified] = useState(false)
  const [curatorChecking, setCuratorChecking] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try { return Boolean(window.localStorage.getItem('assist-urban.curator-token.v1')) } catch { return false }
  })
  const [curatorError, setCuratorError] = useState<string | null>(null)
  const [curatorOpen, setCuratorOpen] = useState(false)
  const curatorInputRef = useRef<HTMLInputElement | null>(null)
  const pendingPilotRef = useRef(false)
  const isCurator = curatorVerified && curatorToken.trim().length > 0
  const isCuratorRef = useRef(false)
  useEffect(() => { isCuratorRef.current = isCurator }, [isCurator])
  const [drawMode, setDrawMode] = useState<'off' | 'rect' | 'poly'>('off')
  const [drawVertices, setDrawVertices] = useState<LatLng[]>([])
  const [drawHover, setDrawHover] = useState<LatLng | null>(null)
  const [drawRectStart, setDrawRectStart] = useState<LatLng | null>(null)
  const [drawError, setDrawError] = useState<string | null>(null)
  const [zoneGeometry, setZoneGeometry] = useState<ZonePolygonGeometry | null>(null)
  const [zoneThemes, setZoneThemes] = useState<string[]>([])
  const [zoneThemeInput, setZoneThemeInput] = useState('')
  const [zoneColor, setZoneColor] = useState('#1d6f6a')
  const drawLayerRef = useRef<L.LayerGroup | null>(null)
  const activeGeometryLayerRef = useRef<L.LayerGroup | null>(null)
  const drawModeRef = useRef<'off' | 'rect' | 'poly'>('off')
  useEffect(() => { drawModeRef.current = drawMode }, [drawMode])
  const skipDraftRestoreRef = useRef(false)
  const [geoMode, setGeoMode] = useState<'grid' | 'none'>('grid')
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([])
  const [comparative, setComparative] = useState(false)
  const [uploadPct, setUploadPct] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stories, setStories] = useState<PublishedStory[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState<boolean>(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'archive'
  ))
  const [storyPalettes, setStoryPalettes] = useState<Record<string, StoryPalette>>({})
  const paletteRequestedRef = useRef<Set<string>>(new Set())
  const [myStories, setMyStories] = useState<MyStories>(() => loadMyStories(storage))
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [query, setQuery] = useState<Query>(() => readUrlParams().query)
  const [year, setYear] = useState<number>(() => readUrlParams().year ?? new Date().getFullYear())
  const [pmMode, setPmMode] = useState<boolean>(() => readUrlParams().pm)
  const [packId, setPackId] = useState<string | undefined>(() => readUrlParams().pack)
  const [packOverride, setPackOverride] = useState<ProjectPack | null>(null)
  const [packLibrary, setPackLibrary] = useState<ProjectPack[]>([])
  const [bundle, setBundle] = useState<StateBundle | null>(null)
  const [stateLoading, setStateLoading] = useState(false)
  const [stateError, setStateError] = useState<string | null>(null)
  const [cachedAt, setCachedAt] = useState<string | null>(null)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [fabricConfig, setFabricConfig] = useState<FabricConfig>(() => defaultFabricConfig(false))
  const [fabricPick, setFabricPick] = useState<FabricPick | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportContext, setReportContext] = useState<TelemetryData>({})
  const [draftNotice, setDraftNotice] = useState<string | null>(null)
  const [storyVersion, setStoryVersion] = useState(0)
  const overlayRef = useRef<FabricOverlay | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const placeLabelLayerRef = useRef<L.LayerGroup | null>(null)
  const appliedPackRef = useRef('')
  const appliedDefaultRef = useRef<Set<string>>(new Set())
  const draftZoneRef = useRef<string | null>(null)
  const initialFabricRef = useRef(readUrlParams().fabric)
  const t = STR[ui]

  useEffect(() => {
    const stored = curatorToken.trim()
    if (!stored) { setCuratorChecking(false); setCuratorVerified(false); return }
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/curator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: stored }),
        })
        if (cancelled) return
        if (res.ok) {
          setCuratorVerified(true)
          setCuratorError(null)
        } else {
          setCuratorVerified(false)
          setCuratorToken('')
          try { window.localStorage.removeItem('assist-urban.curator-token.v1') } catch { /* ignore */ }
        }
      } catch {
        if (!cancelled) setCuratorVerified(false)
      } finally {
        if (!cancelled) setCuratorChecking(false)
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (curatorChecking) return
    if (!isCurator && pilotMode) {
      setPilotMode(false)
      savePilotMode(false, storage)
      setEditorOpen(false)
      setCityEditorOpen(false)
      setDrawMode('off')
      setDrawVertices([])
      setDrawHover(null)
      setDrawRectStart(null)
      setDrawError(null)
    }
  }, [curatorChecking, isCurator, pilotMode, storage])

  const promptCurator = useCallback((pendingPilot: boolean) => {
    pendingPilotRef.current = pendingPilot
    setCuratorOpen(true)
    setCuratorError(t.curatorNeededPilot)
    window.setTimeout(() => {
      document.querySelector('[data-testid="curator-box"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      curatorInputRef.current?.focus()
    }, 80)
  }, [t.curatorNeededPilot])

  const enableCurator = useCallback(async () => {
    const value = curatorInput.trim()
    if (!value) return
    setCuratorError(null)
    try {
      const res = await fetch('/api/curator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: value }),
      })
      if (!res.ok) {
        setCuratorError(res.status === 403 ? t.curatorWrong : t.curatorNeededPilot)
        return
      }
      setCuratorToken(value)
      setCuratorVerified(true)
      try { window.localStorage.setItem('assist-urban.curator-token.v1', value) } catch { /* ignore */ }
      setCuratorInput('')
      if (pendingPilotRef.current) {
        pendingPilotRef.current = false
        setPilotMode(true)
        savePilotMode(true, storage)
      }
    } catch {
      setCuratorError(t.curatorWrong)
    }
  }, [curatorInput, storage, t.curatorNeededPilot, t.curatorWrong])

  const disableCurator = useCallback(() => {
    setCuratorToken('')
    setCuratorVerified(false)
    setCuratorError(null)
    setCuratorOpen(false)
    pendingPilotRef.current = false
    try { window.localStorage.removeItem('assist-urban.curator-token.v1') } catch { /* ignore */ }
    setPilotMode(false)
    savePilotMode(false, storage)
    setEditorOpen(false)
    setCityEditorOpen(false)
    setDrawMode('off')
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
  }, [storage])

  const focusZone = useCallback((next: DramaturgicalZone) => {
    setZoneId(next.id)
    saveActiveZoneId(next.id, storage)
    setPoint(null)
    setSelected(null)
    setDetailOpen(false)
    const map = mapRef.current
    if (map) {
      map.invalidateSize()
      const ring = next.geometry ? geometryToLatLngs(next.geometry) : []
      if (ring.length >= 3) map.fitBounds(L.latLngBounds(ring), { padding: [24, 24] })
      else map.setView(next.center, next.zoom)
      window.requestAnimationFrame(() => map.invalidateSize())
    }
  }, [storage])

  const switchUi = useCallback((next: UiLang) => {
    setUi(next)
    storeUiLang(next, storage)
  }, [storage])

  const togglePilot = useCallback(() => {
    if (!isCurator) {
      promptCurator(true)
      return
    }
    setPilotMode((on) => {
      const next = !on
      savePilotMode(next, storage)
      if (!next) { setEditorOpen(false); setZoneError(null) }
      return next
    })
  }, [isCurator, promptCurator, storage])

  const switchZone = useCallback((id: string) => {
    const next = zones.find((candidate) => candidate.id === id)
    if (!next || next.status === 'coming') return
    focusZone(next)
    setQuery({ kind: 'free' })
    setYear(new Date().getFullYear())
    setPackOverride(null)
    setPackId(undefined)
    setFabricPick(null)
  }, [focusZone, zones])

  const locationErrorMessage = useCallback((error: GeolocationPositionError) => {
    if (error.code === error.PERMISSION_DENIED) return t.locationDenied
    if (error.code === error.POSITION_UNAVAILABLE) return t.locationUnavailable
    return t.locationTimeout
  }, [t])

  const applyPosition = useCallback((position: GeolocationPosition) => {
    const next: [number, number] = [position.coords.latitude, position.coords.longitude]
    setCurrentLocation(next)
    setLocationAccuracy(Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null)
    setPoint(next)
    setGeoMode('grid')
    setLocationError(null)
    const map = mapRef.current
    if (map) map.setView(next, Math.max(map.getZoom(), 15))
  }, [])

  const locateMe = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationError(t.locationUnavailable)
      return
    }
    setLocating(true)
    setLocationError(null)
    navigator.geolocation.getCurrentPosition(
      (position) => { applyPosition(position); setLocating(false) },
      (error) => { setLocationError(locationErrorMessage(error)); setLocating(false) },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 3_000 },
    )
  }, [applyPosition, locationErrorMessage, t])

  const toggleFollow = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationError(t.locationUnavailable)
      return
    }
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
      setFollow(false)
      return
    }
    setLocationError(null)
    setFollow(true)
    watchRef.current = navigator.geolocation.watchPosition(
      (position) => applyPosition(position),
      (error) => {
        setLocationError(locationErrorMessage(error))
        if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
        watchRef.current = null
        setFollow(false)
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 2_000 },
    )
  }, [applyPosition, locationErrorMessage, t])

  useEffect(() => () => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
  }, [])

  useEffect(() => {
    if (!zones.some((candidate) => candidate.id === zoneId)) setZoneId(zones[0]!.id)
  }, [zones, zoneId])

  // Shared DZ store: fetch the pilot zones every collaborator created, and
  // migrate the zones that this browser still has only in localStorage (from
  // before the shared store existed) so the team finally sees them.
  useEffect(() => {
    if (zoneSyncStarted) return
    zoneSyncStarted = true
    void (async () => {
      try {
        const res = await fetch('/api/zones')
        if (!res.ok) return
        const body = await res.json() as { zones?: DramaturgicalZone[] }
        const remote = Array.isArray(body.zones) ? body.zones : []
        const remoteIds = new Set(remote.map((candidate) => candidate.id))
        const local = loadPilotZones(storage).filter((candidate) => !remoteIds.has(candidate.id))
        const migrated: DramaturgicalZone[] = []
        const failed: DramaturgicalZone[] = []
        const tokenMap = loadZoneTokens(storage)
        let activeMigrated: DramaturgicalZone | null = null

        for (const legacy of local) {
          try {
            const input = {
              name: legacy.name,
              city: legacy.city,
              focusIt: legacy.focus.it,
              focusEn: legacy.focus.en,
              themeIt: legacy.themeHint.it,
              themeEn: legacy.themeHint.en,
              lat: legacy.center[0],
              lon: legacy.center[1],
              zoom: legacy.zoom,
            }
            const post = await fetch('/api/zones', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ zone: input }),
            })
            const data = await post.json().catch(() => ({})) as { zone?: DramaturgicalZone; editToken?: string }
            if (!post.ok || !data.zone) { failed.push(legacy); continue }
            migrated.push(data.zone)
            if (data.editToken) {
              tokenMap[data.zone.id] = data.editToken
              saveZoneTokens(tokenMap, storage)
            }
            if (zoneIdRef.current === legacy.id) activeMigrated = data.zone
          } catch {
            failed.push(legacy)
          }
        }

        savePilotZones(failed, storage)
        const combined = [...remote, ...migrated, ...failed]
        setPilotZones(combined)
        setZoneTokens(loadZoneTokens(storage))

        const merged = mergeZones(combined)
        const activeZones = merged.filter((candidate) => candidate.status === 'active' && (candidate.id === FORK_ZONE_ID || candidate.origin === 'pilot'))
        const urlDz = readUrlParams().dz
        const urlTarget = urlDz ? activeZones.find((candidate) => candidate.id === urlDz) : undefined
        const savedId = loadActiveZoneId(storage, merged)
        const migratedZone = activeMigrated && activeMigrated.status === 'active' ? activeMigrated : undefined
        const target = urlTarget
          ?? migratedZone
          ?? (savedId ? activeZones.find((candidate) => candidate.id === savedId) : undefined)
          ?? activeZones.find((candidate) => candidate.id === zoneIdRef.current)
          ?? activeZones[0]
        if (target) focusZone(target)
      } catch {
        // Offline: keep the legacy local zones and retry after a reload.
      }
    })()
  }, [focusZone, storage])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/cities')
        if (!res.ok) return
        const body = await res.json() as { cities?: City[] }
        if (!cancelled) setCities(Array.isArray(body.cities) ? body.cities : [])
      } catch {
        // Offline: the city list also derives from the zones.
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Keep the shared zones fresh while a collaborator has the page open: new
  // pilot DZs appear without a reload, and deleted ones disappear.
  useEffect(() => {
    const refresh = async () => {
      try {
        const [zonesRes, citiesRes] = await Promise.all([fetch('/api/zones'), fetch('/api/cities')])
        if (zonesRes.ok) {
          const body = await zonesRes.json() as { zones?: DramaturgicalZone[] }
          const remote = Array.isArray(body.zones) ? body.zones : []
          setPilotZones((prev) => {
            const remoteIds = new Set(remote.map((candidate) => candidate.id))
            const tokens = loadZoneTokens(storage)
            const localOnly = prev.filter((candidate) => !remoteIds.has(candidate.id) && !tokens[candidate.id])
            return [...remote, ...localOnly]
          })
        }
        if (citiesRes.ok) {
          const body = await citiesRes.json() as { cities?: City[] }
          if (Array.isArray(body.cities)) setCities(body.cities)
        }
      } catch {
        // Offline: leave the current zones.
      }
    }
    const timer = window.setInterval(() => { void refresh() }, 30_000)
    return () => window.clearInterval(timer)
  }, [storage])

  useEffect(() => {
    if (!mapDiv.current || mapRef.current) return
    const map = L.map(mapDiv.current, {
      center: zone.center, zoom: zone.zoom, doubleClickZoom: false,
      zoomSnap: 0.5, zoomDelta: 0.5, wheelPxPerZoomLevel: 90,
      minZoom: Math.max(9, zone.zoom - 2), maxZoom: Math.min(17, zone.zoom + 4),
    })
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map)
    if (!map.getPane('auNeural')) {
      const pane = map.createPane('auNeural')
      pane.style.zIndex = '605'
      pane.style.pointerEvents = 'none'
    }
    if (!map.getPane('auPlaceLabels')) {
      const pane = map.createPane('auPlaceLabels')
      pane.style.zIndex = '610'
      pane.style.pointerEvents = 'none'
    }
    if (!map.getPane('auDrawPane')) {
      const pane = map.createPane('auDrawPane')
      pane.style.zIndex = '650'
      pane.style.pointerEvents = 'none'
    }
    storyLayer.current = L.layerGroup().addTo(map)
    map.on('dblclick', (e: L.LeafletMouseEvent) => {
      if (drawModeRef.current !== 'off') return
      if (!isCuratorRef.current) return
      const clickPoint = map.latLngToContainerPoint(e.latlng)
      setPoint((previous) => {
        if (previous) {
          const previousPoint = map.latLngToContainerPoint(previous)
          if (Math.hypot(previousPoint.x - clickPoint.x, previousPoint.y - clickPoint.y) <= 30) return null
        }
        return [e.latlng.lat, e.latlng.lng]
      })
    })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null
    observer?.observe(mapDiv.current)
    window.requestAnimationFrame(() => map.invalidateSize())
    mapRef.current = map
    return () => { observer?.disconnect(); map.remove(); mapRef.current = null; storyLayer.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.invalidateSize()
    map.setMinZoom(Math.max(9, zone.zoom - 2))
    map.setMaxZoom(Math.min(17, zone.zoom + 4))
    const ring = zone.geometry ? geometryToLatLngs(zone.geometry) : []
    if (ring.length >= 3) map.fitBounds(L.latLngBounds(ring), { padding: [24, 24] })
    else map.setView(zone.center, zone.zoom)
  }, [zone.id, zone.center[0], zone.center[1], zone.zoom, zone.geometry])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    tileLayerRef.current?.remove()
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      detectRetina: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    layer.bringToBack()
    tileLayerRef.current = layer
  }, [zone.id, zone.city])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layer = L.layerGroup().addTo(map)
    placeLabelLayerRef.current = layer
    const render = () => {
      layer.clearLayers()
      if (!isBilingualZone(zone)) return
      const activeStory = detailOpen ? stories.find((story) => story.id === selected && story.dz === zone.id) : null
      const activeNames = new Set(activeStory && zone.id === 'damasco' ? damascusTopoiForStory(activeStory).map((node) => node.name) : [])
      const zoom = map.getZoom()
      const size = map.getSize()
      const center = map.getSize().divideBy(2)
      const candidates = placesForZone(zone)
        .filter((place) => zoom >= (place.rank === 1 ? 11 : 13))
        .map((place) => ({
          ...place,
          point: map.latLngToContainerPoint([place.lat, place.lng]),
        }))
        .filter((place) => place.point.x > -60 && place.point.y > -40 && place.point.x < size.x + 60 && place.point.y < size.y + 40)
        .sort((a, b) => Number(activeNames.has(b.en)) - Number(activeNames.has(a.en)) || (a.kind === 'street' ? 0.5 : a.rank) - (b.kind === 'street' ? 0.5 : b.rank) || a.point.distanceTo(center) - b.point.distanceTo(center))
      const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
      for (const place of candidates) {
        const shownEn = mapLang === 'en' || mapLang === 'both' ? place.en : ''
        const shownAr = mapLang === 'ar' || mapLang === 'both' ? place.ar : ''
        const width = Math.max(shownEn.length * 6.4, shownAr.length * 6.4) + 14
        const height = mapLang === 'both' ? 34 : 20
        const x1 = place.point.x - width / 2
        const x2 = place.point.x + width / 2
        const y1 = place.point.y - height
        const y2 = place.point.y
        const isActive = activeNames.has(place.en)
        if (!isActive && placed.some((rect) => x1 < rect.x2 && x2 > rect.x1 && y1 < rect.y2 && y2 > rect.y1)) continue
        placed.push({ x1, y1, x2, y2 })
        const activeClass = isActive ? ' is-active' : activeNames.size > 0 ? ' is-network-dim' : ''
        const html = `<div class="au-place-label-inner${place.kind === 'street' ? ' is-street' : ''}${activeClass}">${shownEn ? `<span class="en">${escapeHtml(shownEn)}</span>` : ''}${shownAr ? `<span class="ar" lang="ar" dir="rtl">${escapeHtml(shownAr)}</span>` : ''}<span class="au-place-dot"></span></div>`
        L.marker([place.lat, place.lng], {
          icon: L.divIcon({ className: 'au-place-label', html, iconSize: [0, 0], iconAnchor: [0, 0] }),
          interactive: false,
          keyboard: false,
          pane: 'auPlaceLabels',
        }).addTo(layer)
      }
    }
    render()
    map.on('zoomend', render)
    map.on('moveend', render)
    return () => {
      map.off('zoomend', render)
      map.off('moveend', render)
      layer.remove()
      if (placeLabelLayerRef.current === layer) placeLabelLayerRef.current = null
    }
  }, [zone.id, zone.city, mapLang, detailOpen, selected, stories])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    pinRef.current?.remove()
    pinRef.current = null
    if (!point) return
    const marker = L.circleMarker(point, {
      radius: 10, color: '#ffffff', weight: 2, fillColor: '#1d6f6a', fillOpacity: 0.9,
      interactive: false,
    }).addTo(map)
    pinRef.current = marker
  }, [point, t])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    locationMarkerRef.current?.remove()
    accuracyCircleRef.current?.remove()
    if (!currentLocation) return
    const color = '#2b7fff'
    if (locationAccuracy && locationAccuracy > 0) {
      accuracyCircleRef.current = L.circle(currentLocation, {
        radius: locationAccuracy, color, weight: 1, fillColor: color, fillOpacity: 0.08,
      }).addTo(map)
    }
    locationMarkerRef.current = L.circleMarker(currentLocation, {
      radius: 7, color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 1,
    }).addTo(map).bindTooltip('GPS')
    return () => {
      locationMarkerRef.current?.remove()
      accuracyCircleRef.current?.remove()
    }
  }, [currentLocation, locationAccuracy])

  const zoneStories = useMemo(
    () => stories.filter((story) => story.dz === zone.id),
    [stories, zone.id],
  )

  const storyFabricColors = useMemo(() => {
    const colors: Record<string, string[]> = {}
    for (const story of zoneStories) {
      const image = story.media.find((media) => media.kind === 'image')
      const imagePalette = image ? storyPalettes[image.id]?.palette : undefined
      colors[story.id] = storyFabricPalette(imagePalette, story.media.map((media) => media.kind))
    }
    return colors
  }, [storyPalettes, zoneStories])

  useEffect(() => {
    if (typeof window === 'undefined') return
    let cancelled = false
    const pending: string[] = []
    for (const story of zoneStories) {
      for (const media of story.media) {
        if (media.kind !== 'image') continue
        if (paletteRequestedRef.current.has(media.id)) continue
        paletteRequestedRef.current.add(media.id)
        pending.push(media.id)
      }
    }
    if (pending.length === 0) return
    void (async () => {
      for (const id of pending) {
        const palette = await loadImagePalette(mediaUrl(id))
        if (cancelled) {
          paletteRequestedRef.current.delete(id)
          continue
        }
        if (palette) {
          setStoryPalettes((prev) => (prev[id] ? prev : { ...prev, [id]: palette }))
        }
      }
    })()
    return () => { cancelled = true }
  }, [zoneStories])

  // Load the persisted wall of the active DZ. On a static-only deploy (or
  // offline) the fetch fails quietly and the in-session wall still works.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(`/api/story?dz=${encodeURIComponent(zone.id)}`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const body = await res.json() as { stories?: unknown }
        const remoteStories = Array.isArray(body.stories) ? body.stories.filter(isPublishedStory) : []
        const remote = remoteStories.length === 0 && zone.id === NAPOLI_SEED_DZ ? NAPOLI_SEED_STORIES : remoteStories
        if (cancelled) return
        cacheStories(zone.id, remote, storage)
        setStories((prev) => {
          const remoteIds = new Set(remote.map((story) => story.id))
          const localZone = prev.filter((story) => story.dz === zone.id && !remoteIds.has(story.id))
          const others = prev.filter((story) => story.dz !== zone.id)
          return [...remote, ...localZone, ...others].slice(0, 144)
        })
      } catch {
        // Offline / remote archive unavailable: restore the last loaded wall
        // of this DZ, or use the curated zone seed as a read-only demo.
        const cached = loadCachedStories(zone.id, storage)
        if (cancelled) return
        const fallback = cached?.stories.length
          ? cached.stories
          : zone.id === NAPOLI_SEED_DZ ? NAPOLI_SEED_STORIES : []
        if (fallback.length === 0) return
        setStories((prev) => {
          if (prev.some((story) => story.dz === zone.id)) return prev
          return [...fallback, ...prev.filter((story) => story.dz !== zone.id)].slice(0, 144)
        })
      }
    })()
    return () => { cancelled = true }
  }, [zone.id, storage])

  useEffect(() => {
    const layer = storyLayer.current
    const map = mapRef.current
    if (!layer || !map) return
    const renderMarkers = () => {
      layer.clearLayers()
      if (zoneStories.length === 0) return
      const raw = zoneStories.map((story) => {
        const latlng = storyPoint(story, zone.center)
        const projected = map.latLngToContainerPoint(latlng)
        return { id: story.id, x: projected.x, y: projected.y, latlng }
      })
      const spread = spreadMarkerPoints(raw.map((item) => ({ id: item.id, x: item.x, y: item.y })), 42)
      for (let index = 0; index < zoneStories.length; index += 1) {
        const story = zoneStories[index]!
        const item = raw[index]!
        const pos = spread[index]!
        const latlng = (Math.abs(pos.x - item.x) < 0.5 && Math.abs(pos.y - item.y) < 0.5)
          ? item.latlng
          : map.containerPointToLatLng([pos.x, pos.y])
        const image = story.media.find((entry) => entry.kind === 'image')
        const palette = image ? storyPalettes[image.id] : undefined
        L.marker(latlng, { icon: storyIcon(story, palette, mapLang, story.id === selected) })
          .addTo(layer)
          .on('click', () => {
            setSelected(story.id)
            setDetailOpen(true)
          })
      }
    }
    renderMarkers()
    map.on('zoomend', renderMarkers)
    map.on('resize', renderMarkers)
    return () => {
      map.off('zoomend', renderMarkers)
      map.off('resize', renderMarkers)
    }
  }, [zoneStories, zone.center, storyPalettes, mapLang, selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layer = storyLayer.current
    if (drawMode !== 'off') {
      layer?.remove()
      map.getContainer().classList.add('au-drawing')
    } else {
      layer?.addTo(map)
      map.getContainer().classList.remove('au-drawing')
    }
  }, [drawMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map || drawMode === 'off') return
    const handleClick = (event: L.LeafletMouseEvent) => {
      const raw: LatLng = [event.latlng.lat, event.latlng.lng]
      if (drawMode === 'rect') {
        if (!drawRectStart) {
          const start = snapPoint(raw)
          setDrawRectStart(start)
          setDrawVertices([start])
          setDrawHover(start)
          setDrawError(null)
        } else {
          const corners = rectangleRing(drawRectStart, raw)
          if (corners.length !== 4) { setDrawError(t.zoneDrawRectHint); return }
          const ring = closeOrthogonalRing(corners)
          if (!ring || validateZoneRing(ring)) { setDrawError(t.zoneDrawInvalid); return }
          setZoneGeometry(latLngsToGeometry(ring))
          setDrawMode('off')
          setDrawVertices([])
          setDrawHover(null)
          setDrawRectStart(null)
          setDrawError(null)
        }
        return
      }
      setDrawError(null)
      if (drawVertices.length === 0) {
        const start = snapPoint(raw)
        setDrawVertices([start])
        setDrawHover(start)
        return
      }
      const previous = drawVertices[drawVertices.length - 1]!
      const candidate = orthogonalPoint(previous, raw)
      if (Math.abs(candidate[0] - previous[0]) < 1e-9 && Math.abs(candidate[1] - previous[1]) < 1e-9) return
      setDrawVertices([...drawVertices, candidate])
      setDrawHover(candidate)
    }
    const handleMove = (event: L.LeafletMouseEvent) => {
      const raw: LatLng = [event.latlng.lat, event.latlng.lng]
      if (drawMode === 'rect') { setDrawHover(snapPoint(raw)); return }
      if (drawVertices.length === 0) { setDrawHover(snapPoint(raw)); return }
      setDrawHover(orthogonalPoint(drawVertices[drawVertices.length - 1]!, raw))
    }
    map.on('click', handleClick)
    map.on('mousemove', handleMove)
    return () => {
      map.off('click', handleClick)
      map.off('mousemove', handleMove)
    }
  }, [drawMode, drawRectStart, drawVertices, t.zoneDrawInvalid, t.zoneDrawRectHint])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    drawLayerRef.current?.remove()
    const layer = L.layerGroup().addTo(map)
    drawLayerRef.current = layer
    const drawStyle = { smoothFactor: 0, color: zoneColor, weight: 3, fillColor: zoneColor, fillOpacity: 0.12, interactive: false, pane: 'auDrawPane' as const }
    const drawVertex = (vertex: LatLng, first = false) => {
      L.circleMarker(vertex, {
        radius: first ? 7 : 6,
        color: '#ffffff',
        weight: 2,
        fillColor: first ? '#d9a441' : zoneColor,
        fillOpacity: 1,
        interactive: false,
        pane: 'auDrawPane',
      }).addTo(layer)
    }
    if (drawMode === 'off') {
      if (zoneGeometry) {
        const ring = geometryToLatLngs(zoneGeometry)
        if (ring.length >= 3) L.polygon(ring, { ...drawStyle, weight: 2, fillOpacity: 0.08, dashArray: '5 4' }).addTo(layer)
      }
      return () => { layer.remove() }
    }
    if (drawMode === 'rect' && drawRectStart && drawHover) {
      const ring = rectangleRing(drawRectStart, drawHover)
      if (ring.length === 4) {
        L.polygon(ring, { ...drawStyle, dashArray: '6 4' }).addTo(layer)
        ring.forEach((vertex) => drawVertex(vertex))
      }
    }
    if (drawMode === 'poly' && drawVertices.length > 0) {
      const line = [...drawVertices, ...(drawHover ? [drawHover] : [])]
      if (line.length >= 2) L.polyline(line, { ...drawStyle, dashArray: '6 4' }).addTo(layer)
      if (line.length >= 3) L.polygon(line, { ...drawStyle, fillOpacity: 0.08, dashArray: '6 4' }).addTo(layer)
      drawVertices.forEach((vertex, index) => drawVertex(vertex, index === 0))
      if (drawHover && (drawVertices.length === 0 || Math.abs(drawHover[0] - drawVertices[drawVertices.length - 1]![0]) > 1e-9 || Math.abs(drawHover[1] - drawVertices[drawVertices.length - 1]![1]) > 1e-9)) {
        L.circleMarker(drawHover, { radius: 4, color: '#1d6f6a', weight: 1, fillColor: '#ffffff', fillOpacity: 0.9, interactive: false, pane: 'auDrawPane' }).addTo(layer)
      }
    } else if (drawMode === 'poly' && drawHover) {
      L.circleMarker(drawHover, { radius: 4, color: '#1d6f6a', weight: 1, fillColor: '#ffffff', fillOpacity: 0.9, interactive: false, pane: 'auDrawPane' }).addTo(layer)
    }
    return () => { layer.remove() }
  }, [drawMode, drawVertices, drawHover, drawRectStart, zoneGeometry, zoneColor])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    activeGeometryLayerRef.current?.remove()
    const layer = L.layerGroup().addTo(map)
    activeGeometryLayerRef.current = layer
    if (zone.geometry) {
      const ring = geometryToLatLngs(zone.geometry)
      const stroke = zone.color ?? '#1d6f6a'
      if (ring.length >= 3) {
        L.polygon(ring, { smoothFactor: 0, color: stroke, weight: 3, fillColor: stroke, fillOpacity: 0.12, interactive: false }).addTo(layer)
      }
    }
    return () => {
      layer.remove()
      if (activeGeometryLayerRef.current === layer) activeGeometryLayerRef.current = null
    }
  }, [zone.id, zone.geometry, zone.color])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  useEffect(() => installTelemetry(), [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => setFabricConfig((prev) => ({ ...prev, reducedMotion: media.matches }))
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const overlay = new FabricOverlay(map, (pick) => {
      setFabricPick(pick)
      if (pick.storyId) setSelected(pick.storyId)
      logTechnical('fabric.pick', { kind: pick.kind, dz: zoneIdRef.current })
    })
    overlayRef.current = overlay
    return () => {
      overlay.destroy()
      overlayRef.current = null
    }
  }, [])

  useEffect(() => {
    overlayRef.current?.setConfig(fabricConfig)
  }, [fabricConfig])

  useEffect(() => {
    overlayRef.current?.setState(bundle?.state ?? null)
  }, [bundle])

  useEffect(() => {
    overlayRef.current?.setStoryColors(storyFabricColors)
  }, [storyFabricColors])

  useEffect(() => {
    overlayRef.current?.setMapLanguage(mapLang)
  }, [mapLang])

  const queryKey = JSON.stringify(query)
  const packOverrideKey = packOverride ? JSON.stringify(packOverride) : ''

  useEffect(() => {
    setBundle(null)
    setFabricPick(null)
    setCachedAt(null)
  }, [zone.id])

  useEffect(() => {
    let cancelled = false
    setStateLoading(true)
    setStateError(null)
    const timer = window.setTimeout(() => {
      void (async () => {
        const started = Date.now()
        try {
          const next = await fetchState({
            dz: zone.id,
            query,
            lang: ui,
            ...(packId ? { packId } : {}),
            ...(packOverride ? { packOverride } : {}),
            year,
          })
          if (cancelled) return
          setBundle(next)
          setCachedAt(null)
          cacheState(next, zone.id, storage)
          logTechnical('state.fetch', { status: 200, durationMs: Date.now() - started, dz: zone.id, queryKind: query.kind })
        } catch (error) {
          if (cancelled) return
          const cached = loadCachedState(zone.id, storage)
          if (cached) {
            setBundle(cached.bundle)
            setCachedAt(cached.at)
          } else {
            setBundle(null)
          }
          setStateError(error instanceof Error ? error.message : 'state unavailable')
          logTechnical('state.fetch.error', {
            status: 0,
            durationMs: Date.now() - started,
            dz: zone.id,
            error: error instanceof Error ? error.name : 'Error',
          })
        } finally {
          if (!cancelled) setStateLoading(false)
        }
      })()
    }, packOverride ? 350 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [zone.id, queryKey, ui, packId, packOverrideKey, year, storage, storyVersion])

  useEffect(() => {
    if (!bundle) return
    const signature = `${bundle.pack.id}:${JSON.stringify(bundle.pack.fabric)}`
    if (appliedPackRef.current === signature) return
    const firstApplication = appliedPackRef.current === ''
    appliedPackRef.current = signature
    const urlFabric = initialFabricRef.current
    const urlPalette = firstApplication && urlFabric.palette
      ? PALETTE_PRESETS.find((preset) => preset.name === urlFabric.palette)
      : undefined
    setFabricConfig((prev) => ({
      ...prev,
      mode: (firstApplication ? urlFabric.mode : undefined) ?? bundle.pack.fabric.defaultMode,
      opacity: (firstApplication ? urlFabric.opacity : undefined) ?? bundle.pack.defaults.opacity ?? bundle.pack.fabric.defaultOpacity,
      palette: urlPalette ? [...urlPalette.colors] : [...bundle.pack.fabric.palette.colors],
      curvature: (firstApplication ? urlFabric.curvature : undefined) ?? bundle.pack.fabric.curvature,
      thickness: (firstApplication ? urlFabric.thickness : undefined) ?? bundle.pack.fabric.thickness,
      halo: (firstApplication ? urlFabric.halo : undefined) ?? bundle.pack.fabric.halo,
      nodeScale: bundle.pack.fabric.nodeScale,
      labelZoom: bundle.pack.fabric.labelZoom,
      fieldBandMeters: bundle.pack.fabric.fieldBandMeters,
      enabled: prev.enabled || (firstApplication && urlFabric.on === true),
    }))
  }, [bundle])

  useEffect(() => {
    if (!bundle) return
    if (appliedDefaultRef.current.has(bundle.pack.id)) return
    appliedDefaultRef.current.add(bundle.pack.id)
    if (bundle.pack.defaults.query && isOrdinaryQuery(query)) setQuery(bundle.pack.defaults.query)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle])

  useEffect(() => {
    if (!pmMode) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/packs')
        if (!res.ok) return
        const body = await res.json() as { packs?: ProjectPack[] }
        if (!cancelled && Array.isArray(body.packs)) setPackLibrary(body.packs)
      } catch {
        // Offline: the current pack still works.
      }
    })()
    return () => { cancelled = true }
  }, [pmMode])

  useEffect(() => {
    draftZoneRef.current = zone.id
    skipDraftRestoreRef.current = false
    clearDraft(storage, zone.id)
    setText('')
    setLang(ui)
    setArea('')
    setStoryThemes([])
    setThemeInput('')
    setAreaError(null)
    setDraftNotice(null)
  }, [zone.id, storage])

  useEffect(() => {
    let cancelled = false
    void listQueue(zone.id).then((items) => {
      if (cancelled) return
      setPendingMedia(items.map((item) => ({
        key: item.id,
        dz: item.dz,
        file: new File([item.blob], 'media', { type: item.type }),
        timeline: item.timeline,
        caption: item.caption,
        status: item.status === 'uploading' ? 'pending' : item.status,
        progress: item.progress,
        received: item.received,
        ...(item.uploadId ? { uploadId: item.uploadId } : {}),
        ...(item.kind ? { kind: item.kind } : {}),
        createdAt: item.createdAt,
      })))
    })
    return () => { cancelled = true }
  }, [zone.id])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const search = serializeUrlParams({
      dz: zone.id,
      ...(packId ? { pack: packId } : {}),
      pm: pmMode,
      query,
      fabric: {
        on: fabricConfig.enabled,
        mode: fabricConfig.mode,
        opacity: fabricConfig.opacity,
        ...(paletteNameFor(fabricConfig.palette) ? { palette: paletteNameFor(fabricConfig.palette) } : {}),
        curvature: fabricConfig.curvature,
        thickness: fabricConfig.thickness,
        halo: fabricConfig.halo,
      },
      year,
    })
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    if (archiveOpen) params.set('view', 'archive')
    const queryString = params.toString()
    const next = `${window.location.pathname}${queryString ? `?${queryString}` : ''}`
    if (`${window.location.pathname}${window.location.search}` !== next) window.history.replaceState(null, '', next)
  }, [zone.id, packId, pmMode, query, fabricConfig, year, archiveOpen])

  useEffect(() => {
    const onPop = () => {
      const params = readUrlParams()
      if (params.dz && zones.some((candidate) => candidate.id === params.dz)) setZoneId(params.dz)
      setQuery(params.query)
      setYear(params.year ?? new Date().getFullYear())
      setPmMode(params.pm)
      setPackId(params.pack)
      setArchiveOpen(new URLSearchParams(window.location.search).get('view') === 'archive')
      setPackOverride(null)
      setFabricConfig((prev) => {
        const preset = params.fabric.palette
          ? PALETTE_PRESETS.find((candidate) => candidate.name === params.fabric.palette)
          : undefined
        return {
          ...prev,
          ...(params.fabric.on !== undefined ? { enabled: params.fabric.on } : {}),
          ...(params.fabric.mode ? { mode: params.fabric.mode } : {}),
          ...(params.fabric.opacity !== undefined ? { opacity: params.fabric.opacity } : {}),
          ...(preset ? { palette: [...preset.colors] } : {}),
          ...(params.fabric.curvature !== undefined ? { curvature: params.fabric.curvature } : {}),
          ...(params.fabric.thickness !== undefined ? { thickness: params.fabric.thickness } : {}),
          ...(params.fabric.halo !== undefined ? { halo: params.fabric.halo } : {}),
        }
      })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [zones])

  const createZone = useCallback(async () => {
    const query = draft.city.trim() || draft.name.trim()
    if (!query) { setZoneError(t.zoneErrorName); return }
    const editingToken = editingZoneId ? loadZoneTokens(storage)[editingZoneId] ?? '' : ''
    setZoneSaving(true)
    setZoneError(null)
    try {
      let geo: { lat: number; lon: number } | null = null
      let zoom = 14
      if (zoneGeometry) {
        if (zoneThemes.length === 0) { setZoneError(t.zoneThemesError); return }
        const ring = geometryToLatLngs(zoneGeometry)
        const frame = bboxCenterZoom(ring)
        geo = { lat: frame.center[0], lon: frame.center[1] }
        zoom = frame.zoom
      } else {
        try { geo = await geocodePlaceInCity(draft.name, draft.city) } catch { geo = null }
        if (!geo) { setZoneError(t.zoneGeoError); return }
      }

      const input: PilotZoneInput = {
        ...draft,
        lat: geo.lat,
        lon: geo.lon,
        zoom,
        ...(zoneGeometry ? { geometry: zoneGeometry } : {}),
        ...(zoneThemes.length > 0 ? { themes: zoneThemes } : {}),
        color: zoneColor,
      }
      const invalid = validateZoneInput(input)
      if (invalid) {
        setZoneError(invalid === 'name' || invalid === 'city' ? t.zoneErrorName
          : invalid === 'focus' ? t.zoneErrorFocus
          : invalid === 'geometry' ? t.zoneDrawInvalid
          : t.zoneGeoError)
        return
      }

      const res = await fetch('/api/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zone: input, ...(editingZoneId ? { id: editingZoneId, ...(editingToken ? { token: editingToken } : {}) } : {}) }),
      })
      const body = await res.json().catch(() => ({})) as { zone?: DramaturgicalZone; editToken?: string; error?: string }
      if (!res.ok || !body.zone) throw new Error(body.error ?? `HTTP ${res.status}`)
      const zone = body.zone
      const token = typeof body.editToken === 'string' ? body.editToken : ''
      setPilotZones((prev) => editingZoneId
        ? prev.map((candidate) => candidate.id === zone.id ? zone : candidate)
        : [...prev.filter((candidate) => candidate.id !== zone.id), zone])
      if (token) {
        const next = { ...loadZoneTokens(storage), [zone.id]: token }
        saveZoneTokens(next, storage)
        setZoneTokens(next)
      }
      setDraft(EMPTY_DRAFT)
      setZoneGeometry(null)
      setZoneThemes([])
      setZoneThemeInput('')
      setZoneColor('#1d6f6a')
      setDrawMode('off')
      setDrawVertices([])
      setDrawHover(null)
      setDrawRectStart(null)
      setDrawError(null)
      setZoneError(null)
      setZoneNotice(null)
      setEditorOpen(false)
      setEditingZoneId(null)
      focusZone(zone)
    } catch {
      setZoneError(t.zoneSaveFailed)
    } finally {
      setZoneSaving(false)
    }
  }, [draft, editingZoneId, focusZone, storage, t, zoneColor, zoneGeometry, zoneThemes])

  const startEditZone = useCallback((target: DramaturgicalZone) => {
    setDraft({
      name: target.name,
      city: target.city,
      focusIt: target.focus.it,
      focusEn: target.focus.en,
      themeIt: target.themeHint.it,
      themeEn: target.themeHint.en,
      lat: target.center[0],
      lon: target.center[1],
      zoom: target.zoom,
    })
    setEditingZoneId(target.id)
    setZoneGeometry(target.geometry ?? null)
    setZoneThemes(target.semanticThemes ?? [])
    setZoneColor(target.color ?? '#1d6f6a')
    setDraft((prev) => ({ ...prev, closed: target.closed === true }))
    setDrawMode('off')
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
    setZoneError(null)
    setEditorOpen(true)
  }, [])

  const createCity = useCallback(async () => {
    const name = cityDraft.trim()
    if (name.length < 2) { setCityError(t.cityErrorName); return }
    const existing = cityOptions.find((candidate) => candidate.toLowerCase() === name.toLowerCase())
    setCityError(null)
    setCityNotice(null)
    if (existing) {
      setDraft((prev) => ({ ...prev, city: existing }))
      setCityNotice(t.cityAlready.replace('{name}', existing))
      setCityEditorOpen(false)
      setEditorOpen(true)
      return
    }
    setCitySaving(true)
    try {
      let geo: { lat: number; lon: number; label: string } | null = null
      try { geo = await geocodePlace(name) } catch { geo = null }
      if (!geo) { setCityError(t.zoneGeoError); return }
      const res = await fetch('/api/cities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: { name, lat: geo.lat, lon: geo.lon, zoom: 12 } }),
      })
      const body = await res.json().catch(() => ({})) as { city?: City; error?: string }
      if (!res.ok || !body.city) throw new Error(body.error ?? `HTTP ${res.status}`)
      const city = body.city
      setCities((prev) => [...prev.filter((candidate) => candidate.name.toLowerCase() !== city.name.toLowerCase()), city])
      setDraft((prev) => ({ ...prev, city: city.name }))
      setCityNotice(t.cityReady.replace('{name}', city.name))
      setCityEditorOpen(false)
      setEditorOpen(true)
    } catch {
      setCityError(t.zoneSaveFailed)
    } finally {
      setCitySaving(false)
    }
  }, [cityDraft, cityOptions, t])

  const regeolocateZone = useCallback(async (target: DramaturgicalZone) => {
    const query = target.city.trim() || target.name.trim()
    if (!query) { setZoneError(t.zoneGeoError); return }
    setRegeocodingId(target.id)
    setZoneError(null)
    setZoneNotice(null)
    try {
      let geo: { lat: number; lon: number; label: string } | null = null
      try { geo = await geocodePlaceInCity(draft.name, draft.city) } catch { geo = null }
      if (!geo) { setZoneError(t.zoneGeoError); return }
      const token = loadZoneTokens(storage)[target.id] ?? ''
      const input: PilotZoneInput = {
        name: target.name, city: target.city,
        focusIt: target.focus.it, focusEn: target.focus.en,
        themeIt: target.themeHint.it, themeEn: target.themeHint.en,
        lat: geo.lat, lon: geo.lon, zoom: target.zoom,
      }
      const res = await fetch('/api/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zone: input, id: target.id, ...(token ? { token } : {}) }),
      })
      const body = await res.json().catch(() => ({})) as { zone?: DramaturgicalZone; error?: string }
      if (!res.ok || !body.zone) throw new Error(body.error ?? `HTTP ${res.status}`)
      const updated = body.zone
      setPilotZones((prev) => prev.map((candidate) => candidate.id === updated.id ? updated : candidate))
      if (editingZoneId === updated.id) {
        setDraft({ ...input, lat: updated.center[0], lon: updated.center[1], zoom: updated.zoom })
      }
      if (zoneId === updated.id) {
        setPoint(null)
        mapRef.current?.setView(updated.center, updated.zoom)
      }
      setZoneNotice(t.zoneRegeolocated.replace('{place}', geo.label || query))
    } catch {
      setZoneError(t.zoneRegeolocateFailed)
    } finally {
      setRegeocodingId(null)
    }
  }, [editingZoneId, storage, t, zoneId])

  const deleteZone = useCallback(async (id: string) => {
    if (!pilotZones.some((candidate) => candidate.id === id)) return
    if (!window.confirm(t.zoneDeleteConfirm)) return
    const token = loadZoneTokens(storage)[id] ?? ''
    try {
      const res = await fetch('/api/zones', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...(token ? { token } : {}) }),
      })
      const body = await res.json().catch(() => ({})) as { error?: string }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    } catch {
      setZoneError(t.zoneDeleteFailed)
      return
    }
    const updated = pilotZones.filter((candidate) => candidate.id !== id)
    setPilotZones(updated)
    savePilotZones(loadPilotZones(storage).filter((candidate) => candidate.id !== id), storage)
    const tokens = loadZoneTokens(storage)
    delete tokens[id]
    saveZoneTokens(tokens, storage)
    setZoneTokens(tokens)
    if (editingZoneId === id) {
      setEditingZoneId(null)
      setDraft(EMPTY_DRAFT)
      setEditorOpen(false)
    }
    if (zoneId === id) {
      const fallback = mergeZones(updated).find((candidate) => candidate.status === 'active') ?? mergeZones(updated)[0]!
      setText('')
      setArea('')
      setStoryThemes([])
      focusZone(fallback)
    }
  }, [editingZoneId, focusZone, pilotZones, storage, t, zoneId])

  const pickFiles = useCallback((list: FileList | null) => {
    const files = list ? Array.from(list) : []
    const invalid = validateBudget(files)
    setError(invalid === 'budget' ? t.budgetErr : invalid === 'type' ? t.typeErr : null)
    if (invalid) return
    const createdAt = new Date().toISOString()
    const items: PendingMedia[] = files.map((file) => ({
      key: makeQueueId(),
      dz: zone.id,
      file,
      timeline: '',
      caption: '',
      status: 'pending',
      progress: 0,
      received: [],
      createdAt,
    }))
    setPendingMedia((prev) => [...prev, ...items])
    for (const item of items) void saveQueueItem(toQueueItem(item))
    logTechnical('media.queued', { count: items.length, dz: zone.id })
  }, [t, zone.id])

  const updatePending = useCallback((key: string, patch: Partial<PendingMedia>) => {
    setPendingMedia((prev) => {
      const next = prev.map((item) => item.key === key ? { ...item, ...patch } : item)
      const changed = next.find((item) => item.key === key)
      if (changed) void saveQueueItem(toQueueItem(changed))
      return next
    })
  }, [])

  const removePending = useCallback((key: string) => {
    setPendingMedia((prev) => prev.filter((item) => item.key !== key))
    void deleteQueueItem(key)
  }, [])

  const uploadPending = useCallback(async (): Promise<UploadResult[]> => {
    const items = pendingMedia
    const results: UploadResult[] = []
    for (const [index, item] of items.entries()) {
      if (item.status === 'done' && item.uploadId && item.kind) {
        results.push({ id: item.uploadId, kind: item.kind, size: item.file.size })
        continue
      }
      updatePending(item.key, { status: 'uploading' })
      try {
        const result = await uploadFile(item.file, (pct) => {
          updatePending(item.key, { progress: pct })
          setUploadPct(Math.round(((index + pct / 100) / Math.max(1, items.length)) * 100))
        }, {
          ...(item.uploadId ? { id: item.uploadId } : {}),
          onChunk: (session) => updatePending(item.key, {
            uploadId: session.id,
            received: session.received,
            progress: Math.round((session.received.length / Math.max(1, session.chunks)) * 100),
          }),
        })
        updatePending(item.key, { status: 'done', progress: 100, uploadId: result.id, kind: result.kind })
        results.push(result)
      } catch (error) {
        updatePending(item.key, { status: 'error' })
        throw error
      }
    }
    return results
  }, [pendingMedia, updatePending])

  const resumeUploads = useCallback(async () => {
    if (pendingMedia.length === 0) return
    setBusy(true)
    setError(null)
    setUploadPct(0)
    try {
      await uploadPending()
      logTechnical('media.resume', { count: pendingMedia.length, dz: zone.id })
    } catch (error) {
      setError(error instanceof Error ? error.message : t.typeErr)
    } finally {
      setUploadPct(null)
      setBusy(false)
    }
  }, [pendingMedia.length, uploadPending, t.typeErr, zone.id])

  const authorRef = useMemo(() => {
    if (!storage) return ''
    try {
      const key = 'assist-urban.author-ref.v1'
      let value = storage.getItem(key)
      if (!value) {
        value = `au_${crypto.randomUUID()}`
        storage.setItem(key, value)
      }
      return value
    } catch {
      return ''
    }
  }, [storage])

  const publish = useCallback(async () => {
    if (text.trim().length === 0) { setError(t.errorEmpty); return }
    if (comparative) {
      const timelines = new Set(pendingMedia.map((item) => item.timeline.trim().toLowerCase()).filter(Boolean))
      if (pendingMedia.length < 2 || timelines.size < 2) { setError(t.comparativeError); return }
    }
    setBusy(true)
    setError(null)
    let media: PublishedStory['media'] | undefined
    try {
      if (pendingMedia.length > 0) {
        setUploadPct(0)
        const uploaded = await uploadPending()
        media = uploaded.map((result, index) => {
          const item = pendingMedia[index]
          return {
            ...result,
            ...(item?.timeline.trim() ? { timeline: item.timeline.trim() } : {}),
            ...(item?.caption.trim() ? { caption: item.caption.trim() } : {}),
          }
        })
        setUploadPct(null)
      }
      const res = await fetch('/api/story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note: {
            ...(authorRef ? { note_id: authorRef } : {}),
            text, ts: new Date().toISOString(), lang, dz: zone.id,
            ...(area.trim() ? { area: area.trim() } : {}),
            ...(storyThemes.length > 0 ? { themes: storyThemes } : {}),
            lat: geoMode === 'grid' && point ? point[0] : null,
            lon: geoMode === 'grid' && point ? point[1] : null,
            comparative,
            media,
          },
          consent: { geo_mode: geoMode, allow_dispatch: true },
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      const story = body.story as PublishedStory
      const editToken = typeof body.editToken === 'string' ? body.editToken : ''
      if (editToken) {
        setMyStories((prev) => {
          const next = { ...prev, [story.id]: editToken }
          saveMyStories(next, storage)
          return next
        })
      }
      setStories((prev) => [story, ...prev].slice(0, 48))
      cacheStories(zone.id, [story, ...zoneStories].slice(0, 48), storage)
      setSelected(story.id)
      setPendingMedia([])
      setText('')
      setArea('')
      setStoryThemes([])
      setThemeInput('')
      setPoint(null)
      setAreaError(null)
      setDraftNotice(null)
      await clearQueue(zone.id)
      clearDraft(storage, zone.id)
      setStoryVersion((value) => value + 1)
      logTechnical('story.publish', { status: 200, dz: zone.id, count: media?.length ?? 0, kind: 'story' })
    } catch (e) {
      setError(e instanceof Error ? e.message : t.typeErr)
      logTechnical('story.publish.error', { status: 0, dz: zone.id, error: e instanceof Error ? e.name : 'Error' })
    } finally {
      setUploadPct(null)
      setBusy(false)
    }
  }, [text, area, storyThemes, authorRef, pendingMedia, comparative, lang, geoMode, point, zone.id, t, uploadPending, storage])

  const deleteStory = useCallback(async (story: PublishedStory) => {
    const token = myStories[story.id]
    const curator = isCurator ? curatorToken.trim() : ''
    if (!token && !curator) return
    if (!window.confirm(t.deleteConfirm)) return
    setDeletingId(story.id)
    setError(null)
    try {
      const res = await fetch('/api/story', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: story.id, dz: story.dz ?? zone.id, token: token ?? '', ...(curator ? { curatorToken: curator } : {}) }),
      })
      const body = await res.json().catch(() => ({} as { error?: string }))
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setStories((prev) => prev.filter((candidate) => candidate.id !== story.id))
      cacheStories(zone.id, zoneStories.filter((candidate) => candidate.id !== story.id), storage)
      setMyStories((prev) => {
        const next = { ...prev }
        delete next[story.id]
        saveMyStories(next, storage)
        return next
      })
      if (selected === story.id) { setSelected(null); setDetailOpen(false) }
      setStoryVersion((value) => value + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : t.deleteFailed)
    } finally {
      setDeletingId(null)
    }
  }, [curatorToken, isCurator, myStories, selected, storage, t, zone.id])

  const handleImportedPublished = useCallback((story: PublishedStory, editToken: string) => {
    if (editToken) {
      setMyStories((prev) => {
        const next = { ...prev, [story.id]: editToken }
        saveMyStories(next, storage)
        return next
      })
    }
    setStories((prev) => [story, ...prev.filter((candidate) => candidate.id !== story.id)].slice(0, 144))
    const cached = loadCachedStories(zone.id, storage)
    const merged = [story, ...(cached?.stories ?? [])].filter((entry, index, list) => list.findIndex((other) => other.id === entry.id) === index)
    cacheStories(zone.id, merged.slice(0, 48), storage)
    setSelected(story.id)
    setStoryVersion((value) => value + 1)
    logTechnical('docx.story.publish', { status: 200, dz: zone.id, count: story.media.length })
  }, [storage, zone.id])

  const openStoryDetail = useCallback((storyId: string) => {
    setSelected(storyId)
    setDetailOpen(true)
    if (archiveOpen) setArchiveOpen(false)
  }, [archiveOpen])

  const resetMapView = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    map.setView(zone.center, zone.zoom, { animate: true, duration: 0.35 })
  }, [zone.center, zone.zoom])

  const closeStoryDetail = useCallback(() => {
    setDetailOpen(false)
    setSelected(null)
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        document.querySelector('.au-map-stage')?.scrollIntoView({ behavior: 'auto', block: 'start' })
      })
    }
  }, [])

  const openArchive = useCallback(() => {
    setDetailOpen(false)
    setArchiveOpen(true)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }, [])

  const closeArchive = useCallback(() => setArchiveOpen(false), [])

  const themeSuggestions = useMemo<SuggestedTheme[]>(() => {
    const semantic = zone.semanticThemes ?? []
    if (semantic.length > 0) {
      return semantic.map((value) => findSuggestedTheme(value) ?? { id: value, it: value, en: value })
    }
    return suggestedThemesForZone(zone.id)
  }, [zone.id, zone.semanticThemes])

  const toggleStoryTheme = useCallback((value: string) => {
    setStoryThemes((prev) => prev.includes(value)
      ? prev.filter((theme) => theme !== value)
      : prev.length >= MAX_STORY_THEMES ? prev : [...prev, value])
  }, [])

  const addStoryTheme = useCallback(() => {
    const normalized = normalizeStoryTheme(themeInput, themeSuggestions)
    if (!normalized) { setThemeInput(''); return }
    setStoryThemes((prev) => prev.includes(normalized) || prev.length >= MAX_STORY_THEMES ? prev : [...prev, normalized])
    setThemeInput('')
  }, [themeInput, themeSuggestions])

  const areaOptions = useMemo(() => {
    const values = new Set<string>()
    for (const story of zoneStories) {
      const value = story.area?.trim()
      if (value) values.add(value)
    }
    return [...values].sort((a, b) => a.localeCompare(b))
  }, [zoneStories])

  const switchZoneForStory = useCallback((id: string) => {
    if (id === zone.id) return
    if (text.trim() || area.trim()) skipDraftRestoreRef.current = true
    switchZone(id)
  }, [area, switchZone, text, zone.id])

  const detectZoneArea = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setAreaError(t.locationUnavailable)
      return
    }
    setLocating(true)
    setLocationError(null)
    setAreaError(null)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: [number, number] = [position.coords.latitude, position.coords.longitude]
        applyPosition(position)
        const nearest = nearestActiveZone(next, zones)
        const nearby = nearest && nearest.distanceKm <= 80 ? nearest : null
        if (nearby) {
          if (nearby.zone.id !== zone.id) {
            skipDraftRestoreRef.current = true
            switchZone(nearby.zone.id)
            const map = mapRef.current
            if (map) {
              map.invalidateSize()
              map.setView(next, Math.max(map.getZoom(), 15))
            }
          }
        }
        void (async () => {
          let label = ''
          try {
            const reverse = await reverseGeocode(next[0], next[1])
            label = reverse?.area ?? ''
          } catch {
            label = ''
          }
          if (!label && nearby) label = nearby.zone.city || nearby.zone.label
          if (label) setArea(label.slice(0, 80))
          if (!nearby) setAreaError(t.areaNoZone)
          setLocating(false)
        })()
      },
      (error) => {
        const message = locationErrorMessage(error)
        setLocationError(message)
        setAreaError(message)
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 3_000 },
    )
  }, [applyPosition, area, locationErrorMessage, switchZone, t, text, zone.id, zones])

  const openNewZone = useCallback(() => {
    if (!isCurator) { promptCurator(false); return }
    if (!pilotMode) togglePilot()
    setCityEditorOpen(false)
    setEditingZoneId(null)
    setZoneError(null)
    setZoneGeometry(null)
    setZoneThemes([])
    setZoneThemeInput('')
    setZoneColor('#1d6f6a')
    setDrawMode('off')
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
    setDraft((prev) => ({ ...prev, city: prev.city || zone.city }))
    setEditorOpen(true)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [isCurator, pilotMode, promptCurator, togglePilot, zone.city])

  const startDrawing = useCallback((mode: 'poly' | 'rect') => {
    setDrawMode(mode)
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
    window.setTimeout(() => {
      document.getElementById('au-map')?.scrollIntoView({ behavior: 'auto', block: 'center' })
    }, 80)
  }, [])

  const cancelDrawing = useCallback(() => {
    setDrawMode('off')
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
    window.setTimeout(() => {
      document.querySelector('.au-zone-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }, [])

  const undoDrawPoint = useCallback(() => {
    setDrawError(null)
    if (drawMode === 'rect') {
      setDrawRectStart(null)
      setDrawVertices([])
      setDrawHover(null)
      return
    }
    setDrawVertices((prev) => prev.slice(0, -1))
  }, [drawMode])

  const finishDrawing = useCallback(() => {
    let ring: LatLng[] | null = null
    if (drawMode === 'rect') {
      if (drawRectStart && drawHover) {
        const corners = rectangleRing(drawRectStart, drawHover)
        ring = corners.length === 4 ? closeOrthogonalRing(corners) : null
      }
    } else if (drawMode === 'poly') {
      ring = closeOrthogonalRing(drawVertices)
    }
    if (!ring || validateZoneRing(ring)) {
      setDrawError(t.zoneDrawInvalid)
      return
    }
    setZoneGeometry(latLngsToGeometry(ring))
    setDrawMode('off')
    setDrawVertices([])
    setDrawHover(null)
    setDrawRectStart(null)
    setDrawError(null)
    window.setTimeout(() => {
      document.querySelector('.au-zone-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }, [drawHover, drawMode, drawRectStart, drawVertices, t.zoneDrawInvalid])

  const toggleZoneTheme = useCallback((value: string) => {
    setZoneThemes((prev) => prev.includes(value) ? prev.filter((theme) => theme !== value) : prev.length >= 8 ? prev : [...prev, value])
  }, [])

  const addZoneTheme = useCallback(() => {
    const normalized = normalizeStoryTheme(zoneThemeInput, themeSuggestions)
    if (!normalized) { setZoneThemeInput(''); return }
    setZoneThemes((prev) => prev.includes(normalized) || prev.length >= 8 ? prev : [...prev, normalized])
    setZoneThemeInput('')
  }, [themeSuggestions, zoneThemeInput])

  useEffect(() => {
    if (drawMode === 'off') return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        cancelDrawing()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        finishDrawing()
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        undoDrawPoint()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cancelDrawing, drawMode, finishDrawing, undoDrawPoint])

  useEffect(() => {
    if ((!editorOpen || !pilotMode) && drawMode !== 'off') {
      setDrawMode('off')
      setDrawVertices([])
      setDrawHover(null)
      setDrawRectStart(null)
      setDrawError(null)
    }
  }, [drawMode, editorOpen, pilotMode])

  const zonesByCity = useMemo(() => {
    const groups = new Map<string, DramaturgicalZone[]>()
    for (const candidate of pilotZones) {
      const key = candidate.city.trim() || candidate.name.trim()
      const list = groups.get(key) ?? []
      list.push(candidate)
      groups.set(key, list)
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [pilotZones])

  const selectedStory = zoneStories.find((story) => story.id === selected) ?? null
  const selectedImage = selectedStory?.media.find((media) => media.kind === 'image')
  const selectedPalette = selectedImage ? storyPalettes[selectedImage.id] ?? null : null

  useEffect(() => {
    const map = mapRef.current
    if (!map || !detailOpen || !selectedStory) return
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize()
      const anchor = storyPoint(selectedStory, zone.center)
      const point = map.latLngToContainerPoint(anchor)
      const size = map.getSize()
      const margin = 48
      const visible = point.x >= margin && point.x <= size.x - margin && point.y >= margin && point.y <= size.y - margin
      if (!visible) map.panTo(anchor, { animate: true, duration: 0.35 })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [detailOpen, selectedStory?.id, zone.center])

  useEffect(() => {
    if (!detailOpen || !selectedStory) return
    const frame = window.requestAnimationFrame(() => {
      const stage = document.querySelector('.au-map-stage')
      stage?.scrollIntoView({ behavior: 'auto', block: 'start' })
      window.requestAnimationFrame(() => mapRef.current?.invalidateSize())
    })
    return () => window.cancelAnimationFrame(frame)
  }, [detailOpen, selectedStory?.id])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !detailOpen || !selectedStory || zone.id !== 'damasco') return
    const nodes = damascusTopoiForStory(selectedStory)
    if (nodes.length === 0) return
    const anchor = storyPoint(selectedStory, zone.center)
    const color = storyAccent(selectedStory, selectedPalette).accent
    const layer = L.layerGroup().addTo(map)
    const distanceKm = (a: [number, number], b: [number, number]) => {
      const toRad = (value: number) => (value * Math.PI) / 180
      const dLat = toRad(b[0] - a[0])
      const dLng = toRad(b[1] - a[1])
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
      return 2 * 6371 * Math.asin(Math.sqrt(h))
    }
    const links: Array<{ a: [number, number]; b: [number, number]; mesh: boolean }> = []
    for (const node of nodes) {
      if (distanceKm(anchor, [node.lat, node.lng]) > 0.06) links.push({ a: anchor, b: [node.lat, node.lng], mesh: false })
    }
    const edges = new Set<string>()
    nodes.forEach((node, index) => {
      let best: { other: typeof node; km: number } | null = null
      nodes.forEach((other, otherIndex) => {
        if (otherIndex === index) return
        const km = distanceKm([node.lat, node.lng], [other.lat, other.lng])
        if (km > 0.06 && km <= 4.2 && (!best || km < best.km)) best = { other, km }
      })
      if (!best) return
      const pair = best as { other: typeof node; km: number }
      const key = [node.name, pair.other.name].sort().join('|')
      if (edges.has(key)) return
      edges.add(key)
      links.push({ a: [node.lat, node.lng], b: [pair.other.lat, pair.other.lng], mesh: true })
    })
    for (const link of links) {
      L.polyline([link.a, link.b], {
        className: `au-neural-link${link.mesh ? ' is-mesh' : ''}`,
        pane: 'auNeural',
        color,
        weight: link.mesh ? 1.3 : 2.3,
        opacity: link.mesh ? 0.55 : 0.92,
        interactive: false,
      }).addTo(layer)
    }
    L.circleMarker(anchor, {
      radius: 9, className: 'au-neural-hub', pane: 'auNeural', color: '#fbfaf6', weight: 2,
      fillColor: color, fillOpacity: 0.95, interactive: false,
    }).addTo(layer)
    for (const node of nodes) {
      L.circleMarker([node.lat, node.lng], {
        radius: node.context ? 4.5 : 6,
        className: `au-neural-node${node.context ? ' is-context' : ''}`,
        pane: 'auNeural',
        color: '#fbfaf6', weight: 1.5,
        fillColor: color, fillOpacity: node.context ? 0.62 : 0.95,
        interactive: false,
      }).addTo(layer)
    }
    return () => { layer.remove() }
  }, [detailOpen, selectedStory, selectedPalette, zone.id, zone.center])
  const draftError = zoneError
  const shareSearch = serializeUrlParams({
    dz: zone.id,
    ...(packId ? { pack: packId } : {}),
    pm: pmMode,
    query,
    fabric: {
      on: fabricConfig.enabled,
      mode: fabricConfig.mode,
      opacity: fabricConfig.opacity,
      ...(paletteNameFor(fabricConfig.palette) ? { palette: paletteNameFor(fabricConfig.palette) } : {}),
      curvature: fabricConfig.curvature,
      thickness: fabricConfig.thickness,
      halo: fabricConfig.halo,
    },
    year,
  })
  const shareUrl = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}${shareSearch}`
  const openReport = () => {
    setReportContext(technicalContext({
      dz: zone.id,
      ...(packId ? { pack: packId } : {}),
      ...(bundle ? { matched: bundle.state.coverage.matched, total: bundle.state.coverage.total } : {}),
    }))
    setReportOpen(true)
  }

  return (
    <main className="au">
      <header className="au-head">
        <div className="au-brandrow">
          <span className="au-brand">{t.brand}</span>
          <span className="au-brand-name">{t.brandName}</span>
          <a className="au-suite-link" href="#au-whitepaper">{t.whitepaperNav}</a>
          <a className="au-suite-link" href="https://musi-co.com" target="_blank" rel="noreferrer">MUSI—CO ↗</a>
          <span className="au-langswitch" role="group" aria-label={t.langLabel}>
            {(['it', 'en'] as UiLang[]).map((l) => (
              <button key={l} className={ui === l ? 'on' : ''} onClick={() => switchUi(l)}>{l.toUpperCase()}</button>
            ))}
          </span>
        </div>
        <h1>{t.title}</h1>
        <p className="au-lede">{t.subtitle}</p>
      </header>


      {!online && <OfflineBanner t={t} cachedAt={cachedAt} />}

      <section className="au-map-controls" aria-label={t.zoneLabel}>
        <div className="au-modes">
          <span className="au-media-label">{t.zoneLabel}</span>
          {zones.filter((candidate) => candidate.status === 'active' && (candidate.id === FORK_ZONE_ID || candidate.origin === 'pilot')).map((candidate) => {
            const origin = candidate.origin === 'pilot' ? t.pilotZone : t.curatedZone
            return (
              <button key={candidate.id}
                data-testid="dz-chip"
                data-zone-id={candidate.id}
                data-zone-origin={candidate.origin}
                className={`au-chip${zoneId === candidate.id ? ' on' : ''}${candidate.origin === 'pilot' ? ' pilot' : ''}`}
                onClick={() => switchZone(candidate.id)}
                title={`${origin} · ${candidate.focus[ui]}`}>
                {candidate.color && <i className="au-zone-dot" style={{ background: candidate.color }} />}
                {candidate.label}
              </button>
            )
          })}
          <button
            className={`au-chip au-chip-pilot${pilotMode ? ' on' : ''}`}
            data-testid="pilot-toggle"
            aria-pressed={pilotMode}
            onClick={togglePilot}>
            {t.pilotMode}{pilotMode ? ` · ${t.pilotOn}` : ''}
          </button>
          {pilotMode && (
            <button
              className="au-chip au-chip-add"
              data-testid="new-city"
              onClick={() => {
                setCityEditorOpen((open) => !open)
                setCityError(null)
                setCityNotice(null)
              }}
            >
              {t.newCity}
            </button>
          )}
          {pilotMode && (
            <button
              className="au-chip au-chip-add"
              data-testid="new-dz"
              onClick={() => {
                setCityEditorOpen(false)
                if (editingZoneId) {
                  setEditingZoneId(null)
                  setDraft(EMPTY_DRAFT)
                  setZoneError(null)
                  setEditorOpen(true)
                } else {
                  setEditorOpen((open) => {
                    const next = !open
                    // NEW DZ always refers to the last selected city.
                    if (next) setDraft((prev) => ({ ...prev, city: zone.city }))
                    return next
                  })
                }
              }}
            >
              {t.newZone}
            </button>
          )}
        </div>
        <p className="au-hint au-map-focus">{zone.focus[ui]}</p>
        <div className="au-curator-box">
          {zone.curator && <span className="au-project-note" data-testid="project-curator">{zone.curator[ui]}</span>}
          <details
            className="au-curator"
            data-testid="curator-box"
            open={curatorOpen}
            onToggle={(event) => setCuratorOpen(event.currentTarget.open)}
          >
            <summary>{isCurator ? t.curatorActive : t.curatorMode}</summary>
            <div className="au-curator-controls">
              <input
                ref={curatorInputRef}
                type="password"
                value={curatorInput}
                autoComplete="off"
                placeholder={t.curatorKey}
                data-testid="curator-key"
                onChange={(event) => { setCuratorInput(event.target.value); setCuratorError(null) }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  void enableCurator()
                }}
              />
              <button
                type="button"
                className="au-chip"
                data-testid="curator-enable"
                onClick={() => void enableCurator()}
              >
                {t.curatorSave}
              </button>
              {isCurator && (
                <button
                  type="button"
                  className="au-chip"
                  data-testid="curator-disable"
                  onClick={disableCurator}
                >
                  {t.curatorClear}
                </button>
              )}
            </div>
            {curatorError && <p className="au-error" data-testid="curator-error">{curatorError}</p>}
            <p className="au-hint">{t.curatorHint}</p>
          </details>
        </div>
        {!isCurator && zone.closed && (
          <p className="au-hint au-closed-note" data-testid="map-curator-only">{t.mapCuratorOnlyPoint}</p>
        )}
        {pilotMode && <p className="au-hint au-pilot-hint">{t.pilotHint}</p>}
      </section>

      {pilotMode && !cityEditorOpen && pilotZones.length > 0 && (
        <section className="au-zone-manage" data-testid="dz-manage">
          <div className="au-zone-manage-head">
            <span className="au-media-label">{t.manageZones}</span>
            <small>{t.manageZonesHint}</small>
          </div>
          {zonesByCity.map(([cityName, cityZones]) => (
            <div key={cityName} className="au-zone-city">
              <div className="au-zone-city-name">{cityName}</div>
              {cityZones.map((candidate) => (
                <div key={candidate.id} className="au-zone-manage-row">
                  <button type="button" className="au-zone-manage-name" onClick={() => switchZone(candidate.id)}>
                    {candidate.label}{candidate.city ? ` · ${candidate.city}` : ''}
                  </button>
                  <div className="au-zone-actions">
                    {zoneTokens[candidate.id] && <em className="au-zone-own">{t.myZone}</em>}
                    <button type="button" className="au-chip" disabled={regeocodingId === candidate.id} onClick={() => void regeolocateZone(candidate)}>
                      {regeocodingId === candidate.id ? t.zoneGeoLoading : t.regeolocate}
                    </button>
                    <button type="button" className="au-chip" onClick={() => startEditZone(candidate)}>{t.editZone}</button>
                    <button type="button" className="au-chip au-delete-zone" onClick={() => void deleteZone(candidate.id)}>{t.deleteZone}</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          {zoneNotice && <p className="au-hint au-zone-notice">{zoneNotice}</p>}
          {zoneError && !editorOpen && <p className="au-error">{zoneError}</p>}
        </section>
      )}

      {pilotMode && cityEditorOpen && (
        <section className="au-card au-city-editor" data-testid="city-editor">
          <h2>{t.newCityTitle}</h2>
          <p className="au-hint">{t.newCityHint}</p>
          <div className="au-zone-form">
            <label>{t.cityName}
              <input value={cityDraft} onChange={(event) => setCityDraft(event.target.value)} />
            </label>
          </div>
          <div className="au-row au-tight">
            <button className="au-submit" disabled={citySaving} onClick={() => void createCity()}>
              {citySaving ? t.zoneGeoLoading : t.createCity}
            </button>
            <button className="au-chip" onClick={() => { setCityEditorOpen(false); setCityError(null) }}>{t.cancel}</button>
          </div>
          {cityError && <p className="au-error">{cityError}</p>}
          {cityNotice && <p className="au-hint au-zone-notice">{cityNotice}</p>}
          {cityOptions.length > 0 && (
            <div className="au-city-options">
              <span className="au-media-label">{t.cities}</span>
              {cityOptions.map((name) => (
                <button
                  key={name}
                  className={`au-chip${draft.city === name ? ' on' : ''}`}
                  onClick={() => {
                    setDraft((prev) => ({ ...prev, city: name }))
                    setCityEditorOpen(false)
                    setEditorOpen(true)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {pilotMode && editorOpen && (
        <section className="au-card au-zone-editor" data-testid="dz-editor">
          <h2>{editingZoneId ? t.editZoneTitle : t.newZoneTitle}</h2>
          <p className="au-hint">{t.newZoneHint}</p>
          <div className="au-zone-form">
            <label>{t.zoneName}
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label>{t.zoneCity}
              <input list="au-city-options" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} />
              <datalist id="au-city-options">
                {cityOptions.map((name) => <option key={name} value={name} />)}
              </datalist>
              <small className="au-hint">{t.cityHint}</small>
            </label>
            <label>{t.focusIt}
              <input value={draft.focusIt} onChange={(e) => setDraft({ ...draft, focusIt: e.target.value })} />
            </label>
            <label>{t.focusEn}
              <input value={draft.focusEn} onChange={(e) => setDraft({ ...draft, focusEn: e.target.value })} />
            </label>
            <label>{t.themeIt}
              <input value={draft.themeIt} onChange={(e) => setDraft({ ...draft, themeIt: e.target.value })} />
            </label>
            <label>{t.themeEn}
              <input value={draft.themeEn} onChange={(e) => setDraft({ ...draft, themeEn: e.target.value })} />
            </label>
            <label className="au-zone-closed">
              <span>{t.zoneClosedLabel}</span>
              <input
                type="checkbox"
                checked={draft.closed === true}
                data-testid="zone-closed"
                onChange={(e) => setDraft({ ...draft, closed: e.target.checked })}
              />
            </label>
          </div>
          <div className="au-zone-geometry" data-testid="zone-geometry">
            <span className="au-media-label">{t.zoneGeometryLabel}</span>
            {zoneGeometry ? (
              <p className="au-hint" data-testid="zone-geometry-status">
                {t.zoneGeometryStatus(geometryToLatLngs(zoneGeometry).length, polygonAreaKm2(geometryToLatLngs(zoneGeometry)))}
              </p>
            ) : (
              <p className="au-hint">{t.zoneNoGeometry}</p>
            )}
            <p className="au-hint">{t.zoneGeometryHint}</p>
            <div className="au-row au-tight au-zone-color-row">
              <button type="button" className="au-chip" data-testid="zone-draw-poly" onClick={() => startDrawing('poly')}>{t.zoneDrawPolygon}</button>
              <button type="button" className="au-chip" data-testid="zone-draw-rect" onClick={() => startDrawing('rect')}>{t.zoneDrawRect}</button>
              {zoneGeometry && (
                <button type="button" className="au-chip" data-testid="zone-draw-clear" onClick={() => setZoneGeometry(null)}>{t.zoneDrawClear}</button>
              )}
              <label className="au-zone-color">
                <span className="au-media-label">{t.zoneColorLabel}</span>
                <input type="color" value={zoneColor} data-testid="zone-color" onChange={(event) => setZoneColor(event.target.value)} />
              </label>
            </div>
            <div className="au-zone-themes" data-testid="zone-themes">
              <span className="au-media-label">{t.zoneThemesLabel}</span>
              <div className="au-theme-chips">
                {themeSuggestions.map((theme) => {
                  const on = zoneThemes.includes(theme.id)
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      className={`au-cat-chip${on ? ' on' : ''}`}
                      aria-pressed={on}
                      data-testid={`zone-theme-${theme.id}`}
                      onClick={() => toggleZoneTheme(theme.id)}
                    >
                      {themeLabel(theme.id, ui, themeSuggestions)}
                    </button>
                  )
                })}
                {zoneThemes.filter((value) => !themeSuggestions.some((theme) => theme.id === value)).map((value) => (
                  <button key={value} type="button" className="au-cat-chip on" title={t.deleteStory} onClick={() => toggleZoneTheme(value)}>
                    {themeLabel(value, ui, themeSuggestions)} ×
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={zoneThemeInput}
                maxLength={60}
                placeholder={t.themeAddPh}
                data-testid="zone-theme-input"
                onChange={(event) => setZoneThemeInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ',') return
                  event.preventDefault()
                  addZoneTheme()
                }}
                onBlur={() => { if (zoneThemeInput.trim()) addZoneTheme() }}
              />
            </div>
          </div>
          <div className="au-row au-tight">
            <button className="au-submit" disabled={zoneSaving} onClick={() => void createZone()}>
              {zoneSaving ? t.zoneGeoLoading : editingZoneId ? t.saveZone : t.createZone}
            </button>
            <button
              className="au-chip"
              onClick={() => {
                setEditorOpen(false)
                setZoneError(null)
                setEditingZoneId(null)
                setDraft(EMPTY_DRAFT)
                setZoneGeometry(null)
                setZoneThemes([])
                setZoneThemeInput('')
                setZoneColor('#1d6f6a')
                setDrawMode('off')
                setDrawVertices([])
                setDrawHover(null)
                setDrawRectStart(null)
                setDrawError(null)
              }}
            >
              {t.cancel}
            </button>
          </div>
          {draftError && <p className="au-error">{draftError}</p>}
          {zoneNotice && <p className="au-hint au-zone-notice">{zoneNotice}</p>}
        </section>
      )}

          <div className="au-card au-map-card" id="au-map">
            <div className="au-wall-head">
              <h2>{t.mapTitle}</h2>
              <div className="au-map-head-tools">
                <button type="button" className="au-chip" data-testid="map-reset" onClick={resetMapView}>{t.mapResetView}</button>
                <div className="au-map-lang" role="group" aria-label={t.mapLanguageLabel} data-testid="map-language">
                  <span className="au-media-label">{t.mapLanguageLabel}</span>
                  {(['en', 'ar', 'both'] as MapLang[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={`au-chip${mapLang === code ? ' on' : ''}`}
                      aria-pressed={mapLang === code}
                      data-testid={`map-lang-${code}`}
                      onClick={() => {
                        setMapLang(code)
                        try { window.localStorage.setItem('assist-urban.map-lang.v1', code) } catch { /* ignore */ }
                      }}
                    >
                      {code === 'en' ? t.mapLanguageEn : code === 'ar' ? t.mapLanguageAr : t.mapLanguageBoth}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {drawMode !== 'off' && (
              <div className="au-draw-toolbar" data-testid="zone-draw-toolbar">
                <div className="au-row au-tight">
                  <span className="au-media-label">{t.zoneDrawMode}</span>
                  <button type="button" className={`au-chip${drawMode === 'poly' ? ' on' : ''}`} data-testid="zone-draw-mode-poly" onClick={() => startDrawing('poly')}>{t.zoneDrawPolygon}</button>
                  <button type="button" className={`au-chip${drawMode === 'rect' ? ' on' : ''}`} data-testid="zone-draw-mode-rect" onClick={() => startDrawing('rect')}>{t.zoneDrawRect}</button>
                  <button type="button" className="au-chip" data-testid="zone-draw-undo" onClick={undoDrawPoint}>{t.zoneDrawUndo}</button>
                  <button type="button" className="au-submit" data-testid="zone-draw-close" onClick={finishDrawing}>{t.zoneDrawClose}</button>
                  <button type="button" className="au-chip" data-testid="zone-draw-cancel" onClick={cancelDrawing}>{t.cancel}</button>
                </div>
                <p className="au-hint">{drawMode === 'rect' ? t.zoneDrawRectHint : t.zoneDrawPolyHint} {t.zoneDrawStraightNote}</p>
                <p className="au-hint">{t.zoneDrawEditHint} {t.zoneDrawKeysHint}{' '}
                  <b data-testid="zone-draw-count">{t.zoneDrawPoints(drawVertices.length)}</b>
                </p>
                {drawError && <p className="au-error" data-testid="zone-draw-error">{drawError}</p>}
              </div>
            )}
            <div className={`au-map-stage${detailOpen && selectedStory ? ' has-reader' : ''}`}>
              <div className="au-map-column">
                <div className="au-map-wrap">
                  <div ref={mapDiv} className="au-map" />
                  {drawMode !== 'off' && (
                    <div className="au-draw-hud" data-testid="zone-draw-hud">
                      <span className="au-draw-hud-title">
                        {drawMode === 'rect' ? t.zoneDrawRectHint : t.zoneDrawPolyHint}
                      </span>
                      <span className="au-draw-hud-points">{t.zoneDrawPoints(drawVertices.length)}</span>
                      <div className="au-draw-hud-actions">
                        <button type="button" className="au-submit" data-testid="zone-draw-close-hud" onClick={finishDrawing}>{t.zoneDrawClose}</button>
                        <button type="button" className="au-chip" data-testid="zone-draw-exit-hud" onClick={cancelDrawing}>{t.zoneDrawExit}</button>
                      </div>
                      {drawError && <span className="au-error">{drawError}</span>}
                      <span className="au-draw-hud-keys">{t.zoneDrawKeysHint}</span>
                    </div>
                  )}
                </div>
              </div>
              {detailOpen && selectedStory && (
                <div className="au-reader-column" data-testid="reader-panel">
                  <StoryDetailDialog
                    key={selectedStory.id}
                    story={selectedStory}
                    t={t}
                    ui={ui}
                    palette={selectedPalette}
                    canDelete={Boolean(myStories[selectedStory.id]) || isCurator}
                    deleting={deletingId === selectedStory.id}
                    onDelete={() => void deleteStory(selectedStory)}
                    onClose={closeStoryDetail}
                  />
                </div>
              )}
            </div>
            <div className="au-fabric-controls">
              <button
                type="button"
                className={`au-chip${fabricConfig.enabled ? ' on' : ''}`}
                aria-pressed={fabricConfig.enabled}
                data-testid="fabric-toggle"
                onClick={() => setFabricConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
              >
                {t.fabricToggle}
              </button>
              {fabricConfig.enabled && (
                <>
                  <label>{t.fabricMode}
                    <select
                      value={fabricConfig.mode}
                      onChange={(event) => setFabricConfig((prev) => ({ ...prev, mode: event.target.value === 'field' ? 'field' : 'filaments' }))}
                    >
                      <option value="filaments">{t.fabricFilaments}</option>
                      <option value="field">{t.fabricField}</option>
                    </select>
                  </label>
                  <label>{t.fabricOpacity} · {Math.round(fabricConfig.opacity * 100)}%
                    <input
                      type="range" min={0} max={100} step={1}
                      value={Math.round(fabricConfig.opacity * 100)}
                      onChange={(event) => setFabricConfig((prev) => ({ ...prev, opacity: Number(event.target.value) / 100 }))}
                    />
                  </label>
                  {fabricConfig.reducedMotion && <span className="au-hint">{t.fabricReducedMotion}</span>}
                </>
              )}
            </div>

            {fabricConfig.enabled && (
              <div className="au-fabric-relations">
                <span className="au-media-label">{t.fabricRelations}</span>
                {RELATION_TYPES.map((type) => {
                  const relation = bundle?.state.fabric.relations.find((candidate) => candidate.type === type)
                  const unavailable = relation ? !relation.available : false
                  return (
                    <label key={type} className={unavailable ? 'off' : ''} title={unavailable ? `${t.relationUnavailable}: ${relation?.reason ?? 'no_embeddings'}` : ''}>
                      <input
                        type="checkbox"
                        checked={fabricConfig.relations[type]}
                        onChange={() => setFabricConfig((prev) => ({
                          ...prev,
                          relations: { ...prev.relations, [type]: !prev.relations[type] },
                        }))}
                      />
                      {relationLabel(t, type)}{unavailable ? ` · ${t.relationUnavailable}` : ''}
                    </label>
                  )
                })}
              </div>
            )}

            {bundle?.state.fabric.indicators.sparse && <p className="au-hint au-state-sparse">{t.fabricSparse}</p>}

            {fabricConfig.enabled && (
              <div className="au-fabric-inspect">
                <span className="au-media-label">{t.fabricInspect}</span>
                {fabricPick && (
                  <div className="au-fabric-pick">
                    <b>{fabricPick.kind} · {fabricPick.title}</b>
                    <p>{fabricPick.body}</p>
                    <button type="button" className="au-chip" onClick={() => setFabricPick(null)}>{t.projectClose}</button>
                  </div>
                )}
                <div className="au-fabric-elements">
                  {(bundle?.state.fabric.edges ?? []).slice(0, 5).map((edge) => (
                    <button
                      key={edge.id}
                      type="button"
                      className="au-chip"
                      onClick={() => setFabricPick({ kind: 'edge', id: edge.id, title: relationLabel(t, edge.type), body: edge.explanation })}
                    >
                      {relationLabel(t, edge.type)}
                    </button>
                  ))}
                  {(bundle?.state.fabric.zones ?? []).slice(0, 5).map((zone) => (
                    <button
                      key={zone.cell}
                      type="button"
                      className="au-chip"
                      onClick={() => setFabricPick({ kind: 'zone', id: zone.cell, title: zone.cell, body: zone.explanation })}
                    >
                      {zone.count} · {placeLabelForLang(zone.label, mapLang) || zone.cell.slice(-8)}
                    </button>
                  ))}
                  {(!bundle || (bundle.state.fabric.edges.length === 0 && bundle.state.fabric.zones.length === 0)) && (
                    <span className="au-hint">{t.fabricNoElements}</span>
                  )}
                </div>
              </div>
            )}

            <div className="au-geo-actions">
              <button
                type="button"
                className="au-chip"
                data-testid="center-zone"
                onClick={() => {
                  setPoint(zone.center)
                  const map = mapRef.current
                  if (map) { map.invalidateSize(); map.setView(zone.center, zone.zoom) }
                }}
              >
                {t.centerZone}
              </button>
              <button type="button" className="au-chip" data-testid="au-locate" disabled={locating} onClick={locateMe}>
                {locating ? t.locating : t.locateMe}
              </button>
              <button type="button" className={`au-chip${follow ? ' on' : ''}`} data-testid="au-follow" aria-pressed={follow} onClick={toggleFollow}>
                {follow ? t.following : t.followMe}
              </button>
            </div>
            {locationError && <p className="au-error" data-testid="au-location-error">{locationError}</p>}
            {currentLocation && <p className="au-hint" data-testid="au-location-status">{t.locationPrivacy}</p>}
            <p className="au-hint">{t.mapHint}</p>
          </div>

      <WhitepaperSection t={t} ui={ui} />

      {pmMode && bundle && (
        <ProjectPanel
          ui={ui}
          t={t}
          pack={packOverride ?? bundle.pack}
          library={packLibrary}
          shareUrl={shareUrl}
          onApply={(next) => {
            setPackOverride(next)
            setPackId(packLibrary.some((candidate) => candidate.id === next.id) ? next.id : undefined)
          }}
          onSaved={(saved) => {
            setPackOverride(null)
            setPackId(saved.id)
            setPackLibrary((prev) => [...prev.filter((candidate) => candidate.id !== saved.id), saved])
          }}
          onApplyDefaults={(next) => setQuery(next ?? { kind: 'free' })}
          onClose={() => setPmMode(false)}
        />
      )}

      <nav className="au-sectionnav" aria-label={t.sections}>
        <a href="#au-map">{t.mapTitle}</a>
        <a href="#au-agenda">{t.agendaTitle}</a>
        <a href="#au-state">{t.stateTitle}</a>
        <a href="#au-import">{t.importTitle}</a>
        <a href="#au-story">{t.storyTitle}</a>
        <a href="#au-wall">{t.wallTitle}</a>
        <a href="#au-whitepaper">{t.whitepaperNav}</a>
      </nav>

      <section className="au-grid">
        <div className="au-col">
          <div className="au-card" id="au-story">
            <h2>{t.storyTitle}</h2>
            {zone.closed && !isCurator ? (
              <p className="au-hint au-closed-notice" data-testid="closed-zone-notice">{t.closedZoneNotice}</p>
            ) : (
              <>
            <div className="au-story-loc">
              <label>{t.storyZoneLabel}
                <select data-testid="story-zone" value={zone.id} onChange={(event) => switchZoneForStory(event.target.value)}>
                  {zones.filter((candidate) => candidate.status === 'active' && (candidate.id === FORK_ZONE_ID || candidate.origin === 'pilot')).map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.label}{candidate.city && candidate.city !== candidate.label ? ` · ${candidate.city}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>{t.storyAreaLabel}
                <input
                  list="au-area-list"
                  data-testid="story-area"
                  value={area}
                  maxLength={80}
                  placeholder={t.storyAreaPh}
                  onChange={(event) => { setArea(event.target.value); setAreaError(null) }}
                />
                <datalist id="au-area-list">
                  {areaOptions.map((value) => <option key={value} value={value} />)}
                </datalist>
              </label>
              <div className="au-story-loc-actions">
                <button type="button" className="au-chip" data-testid="detect-area" disabled={locating} onClick={detectZoneArea}>
                  {locating ? t.locating : t.detectArea}
                </button>
                <button type="button" className="au-chip" data-testid="story-new-zone" onClick={openNewZone}>
                  {t.newZoneFromStory}
                </button>
              </div>
            </div>
            {areaError && <p className="au-error" data-testid="area-error">{areaError}</p>}
            <div className="au-story-themes" data-testid="story-themes" title={t.storyThemesHint}>
              <span className="au-media-label">{t.storyThemesLabel}</span>
              <select
                className="au-theme-suggest"
                data-testid="story-theme-suggest"
                value=""
                aria-label={t.storyThemesSuggested}
                onChange={(event) => {
                  const value = event.target.value
                  if (value) toggleStoryTheme(value)
                  event.target.value = ''
                }}
              >
                <option value="">{t.storyThemesSuggested}</option>
                {themeSuggestions.filter((theme) => !storyThemes.includes(theme.id)).map((theme) => (
                  <option key={theme.id} value={theme.id}>{themeLabel(theme.id, ui, themeSuggestions)}</option>
                ))}
              </select>
              <input
                type="text"
                value={themeInput}
                maxLength={60}
                placeholder={t.themeAddPh}
                data-testid="story-theme-input"
                onChange={(event) => setThemeInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ',') return
                  event.preventDefault()
                  addStoryTheme()
                }}
                onBlur={() => { if (themeInput.trim()) addStoryTheme() }}
              />
              {storyThemes.length > 0 && (
                <div className="au-theme-chips">
                  {storyThemes.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="au-cat-chip on"
                      title={t.deleteStory}
                      onClick={() => toggleStoryTheme(value)}
                    >
                      {themeLabel(value, ui, themeSuggestions)} ×
                    </button>
                  ))}
                </div>
              )}
            </div>
            <textarea className="au-text" value={text} rows={5} placeholder={t.storyPh}
              onChange={(e) => setText(e.target.value)} />
            {draftNotice && <p className="au-hint au-zone-notice">{draftNotice}</p>}
            <div className="au-row au-tight">
              <input ref={fileInput} type="file" multiple hidden
                accept="image/*,video/*,audio/*,.txt,.md,.csv"
                onChange={(e) => { pickFiles(e.target.files); e.target.value = '' }} />
              <button className="au-chip" onClick={() => fileInput.current?.click()}>{t.uploadBtn}</button>
              <button
                className={`au-chip${comparative ? ' on' : ''}`}
                aria-pressed={comparative}
                data-testid="au-comparative"
                onClick={() => setComparative((value) => !value)}
              >
                {t.comparative}
              </button>
              <label>{t.storyLang}
                <select value={lang} onChange={(e) => setLang(e.target.value)}>
                  <option value="it">it</option><option value="en">en</option><option value="fr">fr</option>
                </select>
              </label>
            </div>
            {comparative && <p className="au-hint au-comparative-hint">{t.comparativeHint}</p>}
            {pendingMedia.length > 0 && (
              <div className="au-files">
                <span className="au-media-label">{(totalSize(pendingMedia.map((item) => item.file)) / 1024 / 1024).toFixed(2)} / 50 MB</span>
                <ul>
                  {pendingMedia.map((item) => (
                    <li key={item.key} className="au-file-row">
                      <span className="au-wall-mood">
                        {item.file.type || 'file'} · {(item.file.size / 1024).toFixed(0)} kB · {queueStatusLabel(t, item.status)}
                        {(item.status === 'pending' || item.status === 'uploading') ? ` · ${item.progress}%` : ''}
                      </span>
                      {comparative && (
                        <input
                          className="au-media-input"
                          value={item.timeline}
                          maxLength={40}
                          placeholder={t.timelineLabel}
                          aria-label={t.timelineLabel}
                          onChange={(event) => updatePending(item.key, { timeline: event.target.value })}
                        />
                      )}
                      <input
                        className="au-media-input"
                        value={item.caption}
                        maxLength={80}
                        placeholder={t.captionLabel}
                        aria-label={t.captionLabel}
                        onChange={(event) => updatePending(item.key, { caption: event.target.value })}
                      />
                      <button className="au-chip" onClick={() => removePending(item.key)}>{t.remove}</button>
                    </li>
                  ))}
                </ul>
                <div className="au-row au-tight">
                  <span className="au-media-label">{t.queueTitle}</span>
                  <button
                    type="button"
                    className="au-chip"
                    disabled={busy || pendingMedia.every((item) => item.status === 'done')}
                    onClick={() => void resumeUploads()}
                  >
                    {t.queueResume}
                  </button>
                </div>
                <p className="au-hint">{t.queueResumedNote}</p>
              </div>
            )}
            <p className="au-hint">{t.uploadHint}</p>

            <h3>{t.consentTitle}</h3>
            <div className="au-consent">
              <label className={geoMode === 'grid' ? 'on' : ''}>
                <input type="radio" name="geo" checked={geoMode === 'grid'} onChange={() => setGeoMode('grid')} />
                <span><b>{t.consentGrid}</b> — {t.consentGridHint}</span>
              </label>
              <label className={geoMode === 'none' ? 'on' : ''}>
                <input type="radio" name="geo" checked={geoMode === 'none'} onChange={() => setGeoMode('none')} />
                <span><b>{t.consentNone}</b> — {t.consentNoneHint}</span>
              </label>
            </div>
            <p className="au-hint">{point ? t.localPoint(point) : t.noPoint}</p>

            <div className="au-row">
              <button className="au-submit" disabled={busy || totalSize(pendingMedia.map((item) => item.file)) > MEDIA_TOTAL_BUDGET} onClick={publish}>
                {busy ? (uploadPct !== null ? `${t.uploaded} ${uploadPct}%` : t.submitting) : t.submit}
              </button>
            </div>
            {error && <p className="au-error">{error}</p>}
              </>
            )}
          </div>

          <ReasoningPanel
            t={t}
            ui={ui}
            zone={zone}
            stories={zoneStories}
            bundle={bundle}
            suggestedThemes={themeSuggestions}
          />

          {!(zone.closed && !isCurator) && (
            <DocxImportPanel t={t} ui={ui} zone={zone} onPublished={handleImportedPublished} />
          )}
        </div>

        <div className="au-col">
          <div className="au-card" id="au-agenda">
            <AgendaPanel
              ui={ui}
              t={t}
              calendar={bundle?.calendar ?? null}
              year={year}
              selectedEventId={query.kind === 'event' ? query.eventId : query.kind === 'free' ? query.eventId : undefined}
              isCurator={isCurator}
              onYear={setYear}
              onSelectEvent={(eventId) => setQuery(eventId ? { kind: 'event', eventId, year } : { kind: 'free' })}
            />
          </div>

          <div className="au-card" id="au-state">
            <StatePanel
              ui={ui}
              t={t}
              pack={bundle?.pack ?? null}
              calendar={bundle?.calendar ?? null}
              state={bundle?.state ?? null}
              loading={stateLoading}
              error={stateError}
              query={query}
              year={year}
              onQuery={setQuery}
              onYear={setYear}
              onSelectStory={openStoryDetail}
            />
          </div>

          <div className="au-card" id="au-wall">
            <div className="au-wall-head">
              <h2>{t.wallTitle} ({zoneStories.length})</h2>
              <button type="button" className="au-chip" data-testid="open-archive" onClick={openArchive}>{t.wallOpenArchive}</button>
            </div>
            <p className="au-hint">{t.wallCompactHint}</p>
            {zoneStories.length > 0 && (
              <p className="au-hint">
                {t.wallSummary(
                  zoneStories.length,
                  zoneStories.filter((story) => !!story.geo).length,
                  zoneStories.filter((story) => story.media.length > 0).length,
                )}
              </p>
            )}
            {zoneStories.length === 0 && <p className="au-hint">{t.wallEmpty}</p>}
            {zoneStories.length > 0 && (
              <ul className="au-wall au-wall-compact">
                {zoneStories.slice(0, 4).map((story) => {
                  const image = story.media.find((media) => media.kind === 'image')
                  const firstLine = story.text.split('\n')[0]?.trim() ?? ''
                  const labels = (story.themes ?? []).map((value) => themeLabel(value, ui, themeSuggestions))
                  return (
                    <li
                      key={story.id}
                      data-testid="compact-story"
                      className={selected === story.id ? 'sel' : ''}
                      onClick={() => openStoryDetail(story.id)}
                    >
                      {image
                        ? <img className="au-compact-thumb" src={mediaUrl(image.id)} alt="" loading="lazy" />
                        : <span className="au-wall-dim" style={{ background: ARC_COLORS[story.media[0]?.kind ?? 'text'] }}>{story.media[0]?.kind ?? 'text'}</span>}
                      <div className="au-compact-main">
                        <span className="au-compact-title">{firstLine || story.text.slice(0, 80)}</span>
                        <span className="au-wall-id">
                          {story.geo ? story.geo.index : t.noGeo} · {story.ts.slice(0, 10)}
                          {labels.length > 0 ? ` · ${labels.join(' · ')}` : ''}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {zoneStories.length > 4 && (
              <div className="au-row au-tight">
                <button type="button" className="au-chip" data-testid="see-all" onClick={openArchive}>{t.wallSeeAll(zoneStories.length)}</button>
              </div>
            )}
          </div>

        </div>
      </section>

      {archiveOpen && (
        <div className="au-archive-page" data-testid="archive-page">
          <div className="au-archive-inner">
            <header className="au-archive-top">
              <div className="au-brandrow">
                <span className="au-brand">{t.brand}</span>
                <span className="au-brand-name">{t.brandName}</span>
                <span className="au-langswitch" role="group" aria-label={t.langLabel}>
                  {(['it', 'en'] as UiLang[]).map((code) => (
                    <button key={code} className={ui === code ? 'on' : ''} onClick={() => switchUi(code)}>{code.toUpperCase()}</button>
                  ))}
                </span>
              </div>
            </header>
            <ArchiveView
              ui={ui}
              t={t}
              zone={zone}
              stories={zoneStories}
              suggestedThemes={themeSuggestions}
              canCurate={isCurator}
              deletingId={deletingId}
              onDeleteStory={(story) => void deleteStory(story)}
              onBack={closeArchive}
              onSelectStory={openStoryDetail}
            />
          </div>
        </div>
      )}

      {reportOpen && <ReportPanel t={t} context={reportContext} onClose={() => setReportOpen(false)} />}

      <footer className="au-foot">
        <span>{t.privacy}</span>
        {zone.id === 'damasco' && (
          <a
            className="au-foot-publisher"
            data-testid="publisher-link"
            href="https://www.paesiedizioni.it"
            target="_blank"
            rel="noreferrer"
          >
            {t.damascoPublisherLink}
          </a>
        )}
        <span>{t.footRight}</span>
        <span className="au-foot-tools">
          <VersionBadge t={t} />
          <button type="button" className="au-chip" onClick={openReport}>{t.reportProblem}</button>
        </span>
      </footer>
    </main>
  )
}
