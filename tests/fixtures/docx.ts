/** Synthetic .docx fixtures for the document-import tests. No real data. */

export interface ZipFixtureEntry {
  name: string
  bytes: Uint8Array
  compress?: boolean
}

export function encodeUtf8(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

export async function buildZip(entries: ZipFixtureEntry[]): Promise<Uint8Array> {
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const name = encodeUtf8(entry.name)
    const method = entry.compress ? 8 : 0
    const data = entry.compress ? await deflateRaw(entry.bytes) : entry.bytes
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(8, method, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, entry.bytes.length, true)
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    localParts.push(local, data)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, entry.bytes.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    centralParts.push(central)
    offset += local.length + data.length
  }
  const centralBytes = concat(centralParts)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralBytes.length, true)
  ev.setUint32(16, offset, true)
  return concat([...localParts, centralBytes, end])
}

export const SAMPLE_DOCX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<w:body>
<w:p><w:r><w:t>Varchi. Prova sintetica</w:t></w:r></w:p>
<w:p><w:r><w:t>1. La piazza</w:t></w:r></w:p>
<w:p><w:r><w:t>Beirut, accanto a piazza dei Martiri, centro. Venerdì 6 novembre, ore 10.31.</w:t></w:r></w:p>
<w:p><w:r><w:drawing><a:blip r:embed="rId9"/></w:drawing></w:r></w:p>
<w:p><w:r><w:t>Testo della prima storia con &amp; simboli.</w:t></w:r></w:p>
<w:p><w:r><w:t>Perché questo punto: un passaggio che esiste solo per chi lo conosce.</w:t></w:r></w:p>
<w:p><w:r><w:t>Legami: 2, 3</w:t></w:r></w:p>
<w:p><w:r><w:t>Sulla mappa: punto (33.8932, 35.5058). Originale: IMG_segreta.jpg</w:t></w:r></w:p>
<w:p><w:r><w:t>2. Il vicolo</w:t></w:r></w:p>
<w:p><w:r><w:t>Beirut, Gemmayzeh, zarub al-haramiyya. Sabato 7 novembre, ore 11.16.</w:t></w:r></w:p>
<w:p><w:r><w:drawing><a:blip r:embed="rId10"/></w:drawing></w:r></w:p>
<w:p><w:r><w:t>Riscendendo ho ritrovato il passaggio.</w:t></w:r></w:p>
<w:p><w:r><w:t>Perché questo punto: un passaggio privato che è una strada.</w:t></w:r></w:p>
<w:p><w:r><w:t>Sulla mappa: quartiere. Originale: IMG_vicolo.jpg</w:t></w:r></w:p>
</w:body>
</w:document>`

export const SAMPLE_RELS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.jpg"/>
<Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"/>
</Relationships>`

export async function makeSampleDocx(options: { compress?: boolean } = {}): Promise<Uint8Array> {
  const compress = options.compress === true
  return buildZip([
    { name: 'word/document.xml', bytes: encodeUtf8(SAMPLE_DOCX_XML), compress },
    { name: 'word/_rels/document.xml.rels', bytes: encodeUtf8(SAMPLE_RELS_XML), compress },
    { name: 'word/media/image1.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), compress },
    { name: 'word/media/image2.png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), compress },
  ])
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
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
