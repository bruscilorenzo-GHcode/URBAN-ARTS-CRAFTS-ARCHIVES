/** PDF story-card parser: PDF.js text extraction + shared story-card builder.
 *  The document stays on the device. Text is laid out into paragraphs; the
 *  first significant embedded image on a card's page becomes its photo when
 *  the browser canvas is available. Scanned/image-only PDFs need OCR. */

import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { buildStoriesFromParagraphs, type DocumentPhoto, type ParsedDocument, type StoryParagraph } from './parse'
import { pdfParagraphsFromPages, type PdfPageLike } from './pdf-layout'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

interface PdfOperatorListLike {
  fnArray: number[]
  argsArray: unknown[]
}

interface PdfPageRuntime {
  getOperatorList(): Promise<PdfOperatorListLike>
  objs: { get(name: string, callback?: (data: unknown) => void): unknown }
  getViewport(params: { scale: number }): { width: number; height: number }
  render(params: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void>; cancel?: () => void }
}

interface PdfImageLike {
  width?: unknown
  height?: unknown
  kind?: unknown
  data?: ArrayLike<number>
  bitmap?: CanvasImageSource
}

const HEADING_RE = /^\s*\d{1,2}[.)]\s+\S/
const MAX_PHOTO_EDGE = 1600

export async function parsePdfStories(bytes: Uint8Array): Promise<ParsedDocument> {
  const loadingTask = pdfjs.getDocument({
    data: bytes,
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  })
  const document = await loadingTask.promise
  try {
    const paragraphs: StoryParagraph[] = []
    const photoByEmbed = new Map<string, DocumentPhoto>()
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const items = (content.items as Array<Record<string, unknown>>).map((item) => ({
        str: typeof item.str === 'string' ? item.str : '',
        transform: Array.isArray(item.transform) ? item.transform as number[] : undefined,
        width: typeof item.width === 'number' ? item.width : undefined,
        height: typeof item.height === 'number' ? item.height : undefined,
        hasEOL: item.hasEOL === true,
      }))
      const pageLike: PdfPageLike = { width: viewport.width, height: viewport.height, items }
      const pageParagraphs = pdfParagraphsFromPages([pageLike])
      const hasHeading = pageParagraphs.some((text) => HEADING_RE.test(text))
      let embed: string | undefined
      if (hasHeading && typeof document !== 'undefined') {
        const photo = await extractPagePhoto(page as unknown as PdfPageRuntime)
        if (photo) {
          embed = `pdf:${number}`
          photoByEmbed.set(embed, photo)
        }
      }
      let pendingEmbed = embed
      for (const text of pageParagraphs) {
        let embeds: string[] = []
        if (pendingEmbed) {
          if (HEADING_RE.test(text)) {
            // The heading is the story start; attach the page photo to the next paragraph in its block.
          } else {
            embeds = [pendingEmbed]
            pendingEmbed = undefined
          }
        }
        paragraphs.push({ text, embeds })
      }
      page.cleanup()
    }
    return buildStoriesFromParagraphs(paragraphs, (embed) => photoByEmbed.get(embed))
  } finally {
    await document.destroy()
  }
}

async function extractPagePhoto(page: PdfPageRuntime): Promise<DocumentPhoto | undefined> {
  if (typeof document === 'undefined') return undefined
  let renderTask: { promise: Promise<void>; cancel?: () => void } | undefined
  try {
    const viewport = page.getViewport({ scale: 0.2 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    const context = canvas.getContext('2d')
    if (context) {
      renderTask = page.render({ canvasContext: context, viewport })
      renderTask.promise.catch(() => undefined)
    }
    const ops = await page.getOperatorList()
    const paintOps = new Set<number>([
      pdfjs.OPS.paintImageXObject,
      pdfjs.OPS.paintInlineImageXObject,
      ...(typeof pdfjs.OPS.paintImageXObjectRepeat === 'number' ? [pdfjs.OPS.paintImageXObjectRepeat] : []),
    ])
    for (let index = 0; index < ops.fnArray.length; index += 1) {
      const fn = ops.fnArray[index]
      const args = ops.argsArray[index]
      if (fn === undefined || !paintOps.has(fn)) continue
      let candidate: unknown
      if (fn === pdfjs.OPS.paintInlineImageXObject) {
        candidate = Array.isArray(args) ? args[0] : undefined
      } else {
        const name = Array.isArray(args) && typeof args[0] === 'string' ? args[0] : null
        if (!name) continue
        candidate = await getPageObject(page, name)
      }
      if (!candidate || typeof candidate !== 'object') continue
      const photo = await pdfImageToPhoto(candidate as PdfImageLike)
      if (photo) return photo
    }
    return undefined
  } catch {
    return undefined
  } finally {
    try { renderTask?.cancel?.() } catch { /* render already finished */ }
  }
}

function getPageObject(page: PdfPageRuntime, name: string): Promise<unknown> {
  return new Promise((resolve) => {
    let settled = false
    const timer = window.setTimeout(() => done(undefined), 1500)
    function done(value: unknown) {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    try {
      const immediate = page.objs.get(name, done)
      if (immediate !== null && immediate !== undefined) done(immediate)
    } catch {
      done(undefined)
    }
  })
}

async function pdfImageToPhoto(image: PdfImageLike): Promise<DocumentPhoto | undefined> {
  const width = Math.round(Number(image.width))
  const height = Math.round(Number(image.height))
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 64 || height < 64) return undefined
  const source = document.createElement('canvas')
  source.width = width
  source.height = height
  const sourceContext = source.getContext('2d')
  if (!sourceContext) return undefined
  if (image.bitmap) {
    sourceContext.drawImage(image.bitmap, 0, 0, width, height)
  } else {
    const data = image.data
    if (!data) return undefined
    const pixels = new Uint8ClampedArray(width * height * 4)
    const kind = Number(image.kind)
    if (kind === 3 && data.length >= width * height * 4) {
      for (let i = 0; i < width * height * 4; i += 1) pixels[i] = data[i] ?? 0
    } else if (kind === 2 && data.length >= width * height * 3) {
      for (let i = 0, j = 0; i < width * height; i += 1, j += 3) {
        pixels[i * 4] = data[j] ?? 0
        pixels[i * 4 + 1] = data[j + 1] ?? 0
        pixels[i * 4 + 2] = data[j + 2] ?? 0
        pixels[i * 4 + 3] = 255
      }
    } else {
      return undefined
    }
    sourceContext.putImageData(new ImageData(pixels, width, height), 0, 0)
  }
  const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(width, height))
  const target = document.createElement('canvas')
  target.width = Math.max(1, Math.round(width * scale))
  target.height = Math.max(1, Math.round(height * scale))
  const targetContext = target.getContext('2d')
  if (!targetContext) return undefined
  targetContext.drawImage(source, 0, 0, target.width, target.height)
  const blob = await new Promise<Blob | null>((resolve) => target.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) return undefined
  return { contentType: 'image/jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) }
}
