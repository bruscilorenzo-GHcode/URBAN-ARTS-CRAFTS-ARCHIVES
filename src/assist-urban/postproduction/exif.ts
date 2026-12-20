/** Minimal, deterministic EXIF reader — no dependencies.
 *
 *  Reads the GPS IFD (tags 0x0001–0x0004, 0x0007, 0x001D) and
 *  DateTimeOriginal (0x9003) from a JPEG APP1 "Exif" segment or a PNG `eXIf`
 *  chunk. Anything malformed returns `null`: an unreadable photo is treated
 *  as "no EXIF", never as a guessed location. */

export interface ExifPoint {
  lat: number
  lon: number
}

export interface ExifData {
  point: ExifPoint | null
  /** Local EXIF timestamp, normalised to `YYYY-MM-DDTHH:MM:SS` without a
   *  timezone: EXIF does not carry one, so none is invented. */
  capturedAt?: string
}

const EXIF_MAGIC = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]
const MAX_IFD_ENTRIES = 512

/** Offset of the TIFF block inside a JPEG or PNG container, or null. */
export function findTiffStart(bytes: Uint8Array): number | null {
  if (isJpeg(bytes)) return jpegTiffStart(bytes)
  if (isPng(bytes)) return pngTiffStart(bytes)
  return null
}

export function parseExif(input: Uint8Array | ArrayBuffer): ExifData | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const start = findTiffStart(bytes)
  if (start === null) return null
  return parseTiff(bytes.subarray(start))
}

/** Convenience: only the GPS point, if any. */
export function parseExifGps(input: Uint8Array | ArrayBuffer): ExifPoint | null {
  return parseExif(input)?.point ?? null
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
}

function jpegTiffStart(bytes: Uint8Array): number | null {
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null
    let marker = bytes[offset + 1]!
    while (marker === 0xff) {
      offset += 1
      marker = bytes[offset + 1]!
    }
    offset += 2
    if (marker === 0xd9 || marker === 0xda) return null
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    const length = (bytes[offset]! << 8) | bytes[offset + 1]!
    if (length < 2 || offset + length > bytes.length) return null
    if (marker === 0xe1 && length >= 8) {
      let magic = true
      for (let i = 0; i < EXIF_MAGIC.length; i += 1) {
        if (bytes[offset + 2 + i] !== EXIF_MAGIC[i]) { magic = false; break }
      }
      if (magic) return offset + 2 + EXIF_MAGIC.length
    }
    offset += length
  }
  return null
}

function pngTiffStart(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset)
    const type = String.fromCharCode(bytes[offset + 4]!, bytes[offset + 5]!, bytes[offset + 6]!, bytes[offset + 7]!)
    if (offset + 12 + length > bytes.length) return null
    if (type === 'eXIf') return offset + 8
    offset += 12 + length
  }
  return null
}

interface Entry {
  tag: number
  type: number
  count: number
  valueOffset: number
}

interface GpsRead {
  point: ExifPoint
  capturedAt?: string
}

function parseTiff(tiff: Uint8Array): ExifData | null {
  if (tiff.length < 8) return null
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
  const order = String.fromCharCode(tiff[0]!, tiff[1]!)
  if (order !== 'II' && order !== 'MM') return null
  const little = order === 'II'
  if (view.getUint16(2, little) !== 42) return null
  const ifd0 = readIfd(view, view.getUint32(4, little), little)
  if (!ifd0) return null

  const gpsOffset = numberValue(view, ifd0, 0x8825, little)
  const exifOffset = numberValue(view, ifd0, 0x8769, little)
  const exifIfd = exifOffset !== null ? readIfd(view, exifOffset, little) : null
  const gps = gpsOffset !== null ? readGps(view, gpsOffset, little) : null
  const exifDate = normalizeExifTimestamp(exifIfd ? asciiValue(view, entry(exifIfd, 0x9003), little) : null)
  const fileDate = normalizeExifTimestamp(asciiValue(view, entry(ifd0, 0x0132), little))
  const capturedAt = gps?.capturedAt ?? exifDate ?? fileDate
  if (!gps && !capturedAt) return null
  return { point: gps?.point ?? null, ...(capturedAt ? { capturedAt } : {}) }
}

function readIfd(view: DataView, offset: number, little: boolean): Entry[] | null {
  if (!Number.isInteger(offset) || offset < 0 || offset + 2 > view.byteLength) return null
  const count = view.getUint16(offset, little)
  if (count > MAX_IFD_ENTRIES) return null
  const end = offset + 2 + count * 12
  if (end > view.byteLength) return null
  const entries: Entry[] = []
  for (let i = 0; i < count; i += 1) {
    const at = offset + 2 + i * 12
    entries.push({
      tag: view.getUint16(at, little),
      type: view.getUint16(at + 2, little),
      count: view.getUint32(at + 4, little),
      valueOffset: at + 8,
    })
  }
  return entries
}

function entry(entries: Entry[], tag: number): Entry | undefined {
  return entries.find((candidate) => candidate.tag === tag)
}

function numberValue(view: DataView, entries: Entry[], tag: number, little: boolean): number | null {
  const found = entry(entries, tag)
  if (!found) return null
  if (found.type === 3) return view.getUint16(found.valueOffset, little)
  if (found.type === 4) return view.getUint32(found.valueOffset, little)
  return null
}

function asciiValue(view: DataView, found: Entry | undefined, little: boolean): string | null {
  if (!found || found.type !== 2 || found.count < 1 || found.count > 128) return null
  const offset = found.count <= 4 ? found.valueOffset : view.getUint32(found.valueOffset, little)
  if (offset < 0 || offset + found.count > view.byteLength) return null
  let out = ''
  for (let i = 0; i < found.count; i += 1) {
    const code = view.getUint8(offset + i)
    if (code === 0) break
    out += String.fromCharCode(code)
  }
  return out
}

function rationals(view: DataView, found: Entry | undefined, little: boolean): number[] | null {
  if (!found || found.type !== 5 || found.count < 1 || found.count > 8) return null
  const offset = view.getUint32(found.valueOffset, little)
  if (offset < 0 || offset + found.count * 8 > view.byteLength) return null
  const values: number[] = []
  for (let i = 0; i < found.count; i += 1) {
    const numerator = view.getUint32(offset + i * 8, little)
    const denominator = view.getUint32(offset + i * 8 + 4, little)
    if (denominator === 0) return null
    values.push(numerator / denominator)
  }
  return values
}

function degrees(values: number[] | null, ref: string | null, limit: number, negative: string): number | null {
  if (!values || values.length < 3 || !ref) return null
  const magnitude = values[0]! + values[1]! / 60 + values[2]! / 3600
  if (!Number.isFinite(magnitude) || magnitude > limit) return null
  return ref.toUpperCase().startsWith(negative) ? -magnitude : magnitude
}

function readGps(view: DataView, offset: number, little: boolean): GpsRead | null {
  const entries = readIfd(view, offset, little)
  if (!entries) return null
  const latRef = asciiValue(view, entry(entries, 0x0001), little)
  const lonRef = asciiValue(view, entry(entries, 0x0003), little)
  const lat = degrees(rationals(view, entry(entries, 0x0002), little), latRef, 90, 'S')
  const lon = degrees(rationals(view, entry(entries, 0x0004), little), lonRef, 180, 'W')
  if (lat === null || lon === null) return null
  const capturedAt = gpsTimestamp(view, entries, little)
  return { point: { lat, lon }, ...(capturedAt ? { capturedAt } : {}) }
}

function gpsTimestamp(view: DataView, entries: Entry[], little: boolean): string | undefined {
  const date = asciiValue(view, entry(entries, 0x001d), little)
  const time = rationals(view, entry(entries, 0x0007), little)
  if (!date || !time || time.length < 3) return undefined
  const day = date.trim().match(/^(\d{4}):(\d{2}):(\d{2})$/)
  if (!day) return undefined
  const parts = [0, 1, 2].map((index) => Math.floor(time[index]!))
  if (parts.some((value) => !Number.isFinite(value))) return undefined
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${day[1]}-${day[2]}-${day[3]}T${pad(parts[0]!)}:${pad(parts[1]!)}:${pad(parts[2]!)}`
}

function normalizeExifTimestamp(raw: string | null): string | undefined {
  if (!raw) return undefined
  const match = raw.trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
  if (!match) return undefined
  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`
}
