// Joins PDFs and images into one PDF, in the order given (letter first, then annexures).
import { PDFDocument } from 'pdf-lib'

export const canJoin = (f: File) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) || /^image\/(jpeg|png|webp|gif|bmp)$/i.test(f.type)

async function toPng(f: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read the picture ' + f.name)); i.src = url })
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d')!.drawImage(img, 0, 0)
    const blob = await new Promise<Blob>((ok) => c.toBlob(b => ok(b!), 'image/png'))
    return new Uint8Array(await blob.arrayBuffer())
  } finally { URL.revokeObjectURL(url) }
}

export async function joinToPdf(files: File[], name: string): Promise<File> {
  const out = await PDFDocument.create()
  const A4W = 595.28, A4H = 841.89
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
      let src: PDFDocument
      try { src = await PDFDocument.load(bytes, { ignoreEncryption: true }) } catch { throw new Error(`${f.name} could not be opened as a PDF (it may be damaged or password-protected).`) }
      const pages = await out.copyPages(src, src.getPageIndices())
      pages.forEach(p => out.addPage(p))
    } else {
      const img = /jpe?g$/i.test(f.type) ? await out.embedJpg(bytes) : await out.embedPng(/png$/i.test(f.type) ? bytes : await toPng(f))
      // Fit the picture on an A4 page (landscape if the picture is wider than tall), with a small margin.
      const land = img.width > img.height
      const W = land ? A4H : A4W, H = land ? A4W : A4H, m = 18
      const s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height)
      const w = img.width * s, h = img.height * s
      const page = out.addPage([W, H])
      page.drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h })
    }
  }
  const data = await out.save()
  const safe = name.replace(/[\\/:*?"<>|\r\n\t]+/g, '-').replace(/\s+/g, ' ').trim().replace(/[-\s.]+$/, '') || 'Document'
  return new File([data as unknown as BlobPart], safe + '.pdf', { type: 'application/pdf' })
}
