/** Synthetic binary fixtures for the post-production tests.
 *  No real citizen data: every byte is generated here. */

import type { QueueStorage } from '../../src/assist-urban/postproduction/queue'

export interface ExifFixtureOptions {
  lat: number
  lon: number
  gpsDate?: string
  gpsTime?: [number, number, number]
  dateTimeOriginal?: string
}

interface Rationals {
  values: [number, number][]
}

const IFD0_AT = 8
const EXIF_IFD_AT = 38
const GPS_IFD_AT = 56
const LAT_AT = 134
const LON_AT = 158
const GPS_DATE_AT = 182
const GPS_TIME_AT = 193
const EXIF_DATE_AT = 217
const TIFF_LENGTH = 237

export function buildExifTiff(options: ExifFixtureOptions): Uint8Array {
  const tiff = new Uint8Array(TIFF_LENGTH)
  const view = new DataView(tiff.buffer)
  view.setUint8(0, 0x49)
  view.setUint8(1, 0x49)
  view.setUint16(2, 42, true)
  view.setUint32(4, IFD0_AT, true)

  // IFD0: GPS pointer + Exif pointer.
  view.setUint16(IFD0_AT, 2, true)
  writeEntry(view, IFD0_AT + 2, 0x8825, 4, 1, GPS_IFD_AT)
  writeEntry(view, IFD0_AT + 14, 0x8769, 4, 1, EXIF_IFD_AT)
  view.setUint32(IFD0_AT + 26, 0, true)

  // Exif IFD: DateTimeOriginal.
  view.setUint16(EXIF_IFD_AT, 1, true)
  writeEntry(view, EXIF_IFD_AT + 2, 0x9003, 2, 20, EXIF_DATE_AT)
  view.setUint32(EXIF_IFD_AT + 14, 0, true)

  // GPS IFD: refs, coordinates, date and time.
  const gpsTime = options.gpsTime ?? [12, 34, 56]
  const latitude = dms(options.lat)
  const longitude = dms(options.lon)
  view.setUint16(GPS_IFD_AT, 6, true)
  writeInlineAscii(view, GPS_IFD_AT + 2, 0x0001, options.lat < 0 ? 'S\0' : 'N\0')
  writeEntry(view, GPS_IFD_AT + 14, 0x0002, 5, 3, LAT_AT)
  writeInlineAscii(view, GPS_IFD_AT + 26, 0x0003, options.lon < 0 ? 'W\0' : 'E\0')
  writeEntry(view, GPS_IFD_AT + 38, 0x0004, 5, 3, LON_AT)
  const gpsDate = options.gpsDate ?? '2026:11:16'
  writeEntry(view, GPS_IFD_AT + 50, 0x001d, 2, gpsDate.length + 1, GPS_DATE_AT)
  writeEntry(view, GPS_IFD_AT + 62, 0x0007, 5, 3, GPS_TIME_AT)
  view.setUint32(GPS_IFD_AT + 74, 0, true)

  writeRationals(view, LAT_AT, { values: latitude })
  writeRationals(view, LON_AT, { values: longitude })
  writeAscii(view, GPS_DATE_AT, gpsDate, gpsDate.length + 1)
  writeRationals(view, GPS_TIME_AT, {
    values: gpsTime.map((value) => [value, 1] as [number, number]),
  })
  const original = options.dateTimeOriginal ?? '2021:03:04 05:06:07'
  writeAscii(view, EXIF_DATE_AT, original, 20)
  return tiff
}

export function makeJpegWithExif(options: ExifFixtureOptions): Uint8Array {
  const tiff = buildExifTiff(options)
  const length = 2 + 6 + tiff.length
  const bytes = new Uint8Array(2 + 2 + length + 2)
  bytes.set([0xff, 0xd8, 0xff, 0xe1], 0)
  bytes[4] = (length >> 8) & 0xff
  bytes[5] = length & 0xff
  bytes.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6)
  bytes.set(tiff, 12)
  bytes.set([0xff, 0xd9], 12 + tiff.length)
  return bytes
}

export function makePngWithExif(options: ExifFixtureOptions): Uint8Array {
  return concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', pngHeader(1920, 1080)),
    pngChunk('eXIf', buildExifTiff(options)),
    pngChunk('IEND', new Uint8Array(0)),
  ])
}

export function makePng(width: number, height: number): Uint8Array {
  return concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', pngHeader(width, height)),
    pngChunk('IEND', new Uint8Array(0)),
  ])
}

export function makeJpegWithDimensions(width: number, height: number): Uint8Array {
  const frame = new Uint8Array(23)
  frame.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08], 0)
  frame[7] = (height >> 8) & 0xff
  frame[8] = height & 0xff
  frame[9] = (width >> 8) & 0xff
  frame[10] = width & 0xff
  frame[11] = 3
  frame[21] = 0xff
  frame[22] = 0xd9
  return frame
}

export function makeGif(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(13)
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0)
  bytes[6] = width & 0xff
  bytes[7] = (width >> 8) & 0xff
  bytes[8] = height & 0xff
  bytes[9] = (height >> 8) & 0xff
  bytes.set([0x3b], 12)
  return bytes
}

export function memoryStorage(): QueueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

function dms(value: number): [number, number][] {
  const abs = Math.abs(value)
  const degrees = Math.floor(abs)
  const minutesFloat = (abs - degrees) * 60
  const minutes = Math.floor(minutesFloat)
  const seconds = Math.round((minutesFloat - minutes) * 60 * 1000) / 1000
  return [[degrees, 1], [minutes, 1], [Math.round(seconds * 1000), 1000]]
}

function writeEntry(
  view: DataView,
  at: number,
  tag: number,
  type: number,
  count: number,
  value: number,
): void {
  view.setUint16(at, tag, true)
  view.setUint16(at + 2, type, true)
  view.setUint32(at + 4, count, true)
  view.setUint32(at + 8, value, true)
}

function writeInlineAscii(view: DataView, at: number, tag: number, value: string): void {
  view.setUint16(at, tag, true)
  view.setUint16(at + 2, 2, true)
  view.setUint32(at + 4, value.length, true)
  for (let i = 0; i < value.length && i < 4; i += 1) view.setUint8(at + 8 + i, value.charCodeAt(i))
}

function writeRationals(view: DataView, at: number, value: Rationals): void {
  value.values.forEach(([numerator, denominator], index) => {
    view.setUint32(at + index * 8, numerator, true)
    view.setUint32(at + index * 8 + 4, denominator, true)
  })
}

function writeAscii(view: DataView, at: number, value: string, length: number): void {
  for (let i = 0; i < length; i += 1) view.setUint8(at + i, i < value.length ? value.charCodeAt(i) : 0)
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function pngHeader(width: number, height: number): Uint8Array {
  const data = new Uint8Array(13)
  const view = new DataView(data.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  data.set([8, 2, 0, 0, 0], 8)
  return data
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i)
  chunk.set(data, 8)
  return chunk
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
