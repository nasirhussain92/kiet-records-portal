// Word draft of a notice / circular / letter proposed by a document's impact review.
// Layout follows the Registrar Secretariat's letter style: A4, 1.5" top margin for the logo,
// Ref and Date right-aligned, underlined subject, paragraphs numbered "1)." with a tab.
import { AlignmentType, Document, Packer, Paragraph, TabStopType, TextRun } from 'docx'
import { supabase } from './supabase'
import { sendToDrive } from './drive'

const FONT = 'Times New Roman'
const run = (text: string, o: { bold?: boolean; underline?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: 24, bold: o.bold, underline: o.underline ? {} : undefined })
const para = (children: TextRun[], o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number } = {}) =>
  new Paragraph({ children, alignment: o.align, spacing: { after: o.after ?? 0 } })

export const sourceLine = (doc: { ref_no?: string | null; doc_date?: string | null }) =>
  doc.ref_no ? doc.ref_no + (doc.doc_date ? ' dated ' + longDate(new Date(doc.doc_date + 'T00:00:00')) : '') : null

function longDate(d = new Date()) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) }

// Splits the drafted body into paragraphs and renumbers them "1).", "2)." ...
function bodyParas(body: string): Paragraph[] {
  const blocks = body.replace(/\r/g, '').split(/\n\s*\n|\n(?=\s*\d+\s*[).]\.?\s)/).map(s => s.trim()).filter(Boolean)
  return blocks.map((b, i) => new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 160 },
    tabStops: [{ type: TabStopType.LEFT, position: 720 }],
    children: [run(`${i + 1}).\t` + b.replace(/^\d+\s*[).]\.?\s*/, '').replace(/\s*\n\s*/g, ' '))],
  }))
}

export async function buildDraft(p: { title?: string; addressed_to?: string; body?: string }, sourceRef?: string | null): Promise<Blob> {
  const to = (p.addressed_to || '').split(/\n|;\s*/).map(s => s.trim()).filter(Boolean)
  const doc = new Document({
    creator: 'KIET Records Portal',
    title: p.title || 'Draft',
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 2160, bottom: 1296, left: 1440, right: 1440 } } },
      children: [
        para([run('No. KIET/REG/______/' + new Date().getFullYear())], { align: AlignmentType.RIGHT }),
        para([run(longDate())], { align: AlignmentType.RIGHT, after: 240 }),
        ...(to.length ? to.map((t, i) => para([run(t)], { after: i === to.length - 1 ? 240 : 0 })) : []),
        new Paragraph({ spacing: { after: 240 }, tabStops: [{ type: TabStopType.LEFT, position: 1080 }], children: [run('Subject:\t', { bold: true }), run(p.title || '', { bold: true, underline: true })] }),
        ...(sourceRef ? [para([run('Reference: ' + sourceRef + '.')], { after: 200 })] : []),
        ...bodyParas(p.body || ''),
        para([run('')], { after: 720 }),
        para([run('(Syed Nasir Ali Mirza)', { bold: true })]),
        para([run('Registrar, KIET')], { after: 240 }),
        para([run('DRAFT prepared on the KIET Records Portal; reference number, addressees and wording to be checked before signature.')]),
      ],
    }],
  })
  return Packer.toBlob(doc)
}

const fileName = (title?: string) => 'Draft – ' + (title || 'Notice').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 90) + '.docx'

// Makes the Word draft, keeps it on the new register entry (filed to the office Drive) and downloads it.
export async function attachDraft(entryId: number, p: { title?: string; addressed_to?: string; body?: string }, sourceRef?: string | null, download = true) {
  const blob = await buildDraft(p, sourceRef)
  const name = fileName(p.title)
  const d = new Date()
  const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/draft-${Date.now()}-${name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)}`
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const up = await supabase.storage.from('records').upload(path, blob, { contentType: type, upsert: false })
  if (up.error) throw up.error
  const u = await supabase.from('documents').update({ file_path: path, file_name: name, file_size: blob.size, file_type: type }).eq('id', entryId)
  if (u.error) throw u.error
  sendToDrive(entryId).catch(() => { /* the pending sync picks it up later */ })
  if (download) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
}
