// Batch upload: many scans at once, one register entry per file.
// Each file is read in turn (Gemini via intake-ai), checked against the register for the same
// document, and either saved on its own (when the reading is clear) or left for a quick check.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PDFDocument } from 'pdf-lib'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Empty } from '../ui'
import { Icon } from '../icons'
import { REGISTERS } from '../config'
import { fmtDate } from '../util'
import { sendToDrive } from '../drive'
import { fmtSize } from '../files'
import type { Row } from '../useRegister'

const CATS = REGISTERS.documents.fields.find(f => f.key === 'category')!.options!
const STATUSES = ['Received', 'Issued', 'Draft', 'Superseded']
const MAX = 25 * 1024 * 1024
type St = 'waiting' | 'reading' | 'check' | 'dup' | 'saving' | 'saved' | 'copied' | 'skipped' | 'error'
type Item = { key: string; file: File; pages: number; st: St; path?: string; ai?: Row; f: Row; dup?: Row | null; id?: number; err?: string; why?: string }
const LABEL: Record<St, [string, string]> = {
  waiting: ['Waiting', 'grey'], reading: ['Reading…', 'blue'], check: ['Please check', 'amber'], dup: ['Already on the register?', 'amber'],
  saving: ['Saving…', 'blue'], saved: ['Saved', 'green'], copied: ['Kept as a copy', 'green'], skipped: ['Skipped', 'grey'], error: ['Problem', 'red'],
}
const isOld = (d?: string) => !!d && (Date.now() - Date.parse(d)) / 864e5 > 60
const newPath = (x: File) => { const d = new Date(), safe = x.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/batch-${Date.now()}-${safe}` }

export default function Batch() {
  const [items, setItems] = useState<Item[]>([])
  const [running, setRunning] = useState(false)
  const [auto, setAuto] = useState(true)
  const [place, setPlace] = useState('')
  const [box, setBox] = useState('')
  const [boxFrom, setBoxFrom] = useState('')
  const [drag, setDrag] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const inp = useRef<HTMLInputElement>(null)
  const stop = useRef(false)
  const batchId = useRef('B' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''))
  const drive = useRef(Promise.resolve())
  const upd = (key: string, p: Partial<Item>) => setItems(xs => xs.map(x => x.key === key ? { ...x, ...p } : x))
  const itemsRef = useRef<Item[]>([]); itemsRef.current = items

  useEffect(() => {
    if (!box) return
    supabase.from('compendium_items').select('page_to, page_from').eq('box', Number(box)).order('seq', { ascending: false }).limit(1)
      .then(({ data }) => setBoxFrom(String(((data?.[0]?.page_to ?? data?.[0]?.page_from) ?? 0) + 1)))
  }, [box])

  async function pick(fl?: FileList | null) {
    const add = Array.from(fl ?? []).filter(x => x.size <= MAX)
    // CamScanner names files by date and time, so name order is scan order.
    add.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    const rows: Item[] = []
    for (const x of add) {
      if (items.some(y => y.file.name === x.name && y.file.size === x.size)) continue
      let pages = 1
      if (/pdf/.test(x.type)) { try { pages = (await PDFDocument.load(await x.arrayBuffer(), { ignoreEncryption: true })).getPageCount() } catch { /* keep 1 */ } }
      rows.push({ key: x.name + x.size + Math.random(), file: x, pages, st: 'waiting', f: { title: x.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), category: 'Incoming letter', status: 'Received' } })
    }
    setItems(xs => [...xs, ...rows])
    if (inp.current) inp.current.value = ''
  }

  async function findDup(f: Row, self: string): Promise<Row | null> {
    const r = String(f.ref_no ?? '').trim(), t = String(f.title ?? '').trim()
    const cols = 'id, ref_no, title, doc_date, file_path, drive_file_id'
    if (r.length >= 4) {
      const { data } = await supabase.from('documents').select(cols).ilike('ref_no', r).limit(5)
      const same = (data ?? []).find(d => !f.doc_date || !d.doc_date || d.doc_date === f.doc_date)
      if (same) return same
    }
    if (f.doc_date && t.length >= 10) {
      const { data } = await supabase.from('documents').select(cols).eq('doc_date', f.doc_date).ilike('title', '%' + t.slice(0, 40).replace(/[%_]/g, ' ') + '%').limit(1)
      if (data?.[0]) return data[0]
    }
    // The same paper twice in this batch.
    const twin = itemsRef.current.find(x => x.key !== self && x.id && ((r && x.f.ref_no && x.f.ref_no.toLowerCase() === r.toLowerCase() && (x.f.doc_date ?? '') === (f.doc_date ?? '')) || (f.doc_date && x.f.doc_date === f.doc_date && x.f.title === t)))
    return twin ? { id: twin.id, title: twin.f.title, ref_no: twin.f.ref_no, doc_date: twin.f.doc_date, inBatch: true } : null
  }

  async function read(it: Item) {
    upd(it.key, { st: 'reading', err: undefined })
    try {
      const path = newPath(it.file)
      const up = await supabase.storage.from('records').upload(path, it.file, { contentType: it.file.type || undefined, upsert: false })
      if (up.error) throw up.error
      let f: Row = { ...it.f }, ai: Row | undefined, why = ''
      if (/pdf|image\//.test(it.file.type)) {
        const { data, error } = await supabase.functions.invoke('intake-ai', { body: { path, mime: it.file.type } })
        if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { /* keep */ } throw new Error(m) }
        const r = (data as any).result ?? {}; ai = { ...r, model: (data as any).model }
        f = {
          category: (CATS as string[]).includes(r.category) ? r.category : f.category, title: r.title || f.title, ref_no: r.ref_no || '', doc_date: r.doc_date || '',
          received_on: r.received_on || (isOld(r.doc_date) || r.category !== 'Incoming letter' ? '' : new Date().toISOString().slice(0, 10)),
          issued_by: r.issued_by || '', addressed_to: r.addressed_to || '', status: STATUSES.includes(r.status) ? r.status : f.status,
          tags: r.tags || '', link_module: r.link_module || '', link_ref: r.link_ref || '',
          notes: [r.summary, r.action_required && 'Action: ' + r.action_required, r.deadline && 'Deadline: ' + r.deadline, r.handwritten_notes && 'Marking: ' + r.handwritten_notes].filter(Boolean).join('\n'),
        }
        if (!f.doc_date) why = 'No date found on the document.'
        else if (f.doc_date < '1995-01-01' || f.doc_date > new Date().toISOString().slice(0, 10)) why = 'The date looks wrong.'
        else if (typeof r.confidence === 'number' && r.confidence < 0.8) why = `The reading is not certain (${Math.round(r.confidence * 100)}%).`
        if (Number(r.documents_in_file) > 1) why = `This file seems to hold ${r.documents_in_file} separate documents${r.documents_note ? ': ' + r.documents_note : ''}. Scan them as separate files, or save it as one entry.`
      } else why = 'Word, Excel and PowerPoint files are not read automatically: fill in the subject and date.'
      const dup = await findDup(f, it.key)
      const next: Partial<Item> = { path, ai, f, dup, why }
      if (dup) { upd(it.key, { ...next, st: 'dup' }); return }
      if (auto && !why && f.title) { upd(it.key, next); await save({ ...it, ...next } as Item); return }
      upd(it.key, { ...next, st: 'check' })
    } catch (e: any) { upd(it.key, { st: 'error', err: e?.message ?? String(e) }) }
  }

  async function run() {
    setRunning(true); stop.current = false
    for (;;) {
      if (stop.current) break
      const it = itemsRef.current.find(x => x.st === 'waiting'); if (!it) break
      await read(it)
    }
    setRunning(false)
  }

  async function compendium(id: number, fileId: number | null, it: Item) {
    if (!box) return
    const b = Number(box)
    const last = await supabase.from('compendium_items').select('seq, page_to').eq('box', b).order('seq', { ascending: false }).limit(1)
    const from = Number(boxFrom) || ((last.data?.[0]?.page_to ?? 0) + 1)
    const ci = await supabase.from('compendium_items').insert({ box: b, seq: (last.data?.[0]?.seq ?? 0) + 1, page_from: from, page_to: from + it.pages - 1, document_id: id, file_id: fileId, title: it.f.title, item_date: it.f.doc_date || null, item_ref: it.f.ref_no || null })
    if (ci.error) throw ci.error
    setBoxFrom(String(from + it.pages))
  }

  async function save(it: Item) {
    upd(it.key, { st: 'saving', err: undefined })
    try {
      const f = it.f
      if (!String(f.title ?? '').trim()) throw new Error('Enter the subject.')
      const row: Row = { category: f.category, title: String(f.title).trim(), ref_no: String(f.ref_no ?? '').trim() || null, doc_date: f.doc_date || null, received_on: f.category === 'Incoming letter' ? (f.received_on || null) : null,
        issued_by: f.issued_by || null, addressed_to: f.addressed_to || null, status: f.status, tags: f.tags || null, notes: f.notes || null, link_module: f.link_module || null, link_ref: f.link_ref || null,
        physical_location: place || (box ? `BoG Policies Compendium, Box ${box}` : null), content_text: it.ai?.full_text || null, ai_summary: it.ai?.summary || null, ai_model: it.ai?.model || null, batch_id: batchId.current }
      let path = it.path
      if (!path) { path = newPath(it.file); const up = await supabase.storage.from('records').upload(path, it.file, { contentType: it.file.type || undefined }); if (up.error) throw up.error }
      const { data, error } = await supabase.from('documents').insert(row).select('id').single()
      if (error) throw new Error(/duplicate key/.test(error.message) ? 'A document with this reference and date is already on the register.' : error.message)
      const at = await supabase.rpc('attach_file', { p_id: data.id, p_path: path, p_name: it.file.name, p_size: it.file.size, p_type: it.file.type || null })
      if (at.error) throw at.error
      await compendium(data.id, null, it)
      upd(it.key, { st: 'saved', id: data.id, path })
      drive.current = drive.current.then(() => sendToDrive(data.id).then(() => undefined, () => undefined))
    } catch (e: any) { upd(it.key, { st: 'error', err: e?.message ?? String(e) }) }
  }

  async function keepAsCopy(it: Item) {
    const d = it.dup; if (!d?.id) return
    upd(it.key, { st: 'saving' })
    try {
      const label = box ? `BoG Policies Compendium – Box ${box}` : 'Another copy (batch upload)'
      const { data: e } = await supabase.from('documents').select('file_path, drive_file_id').eq('id', d.id).single()
      let fileId: number | null = null
      if (!e?.file_path && !e?.drive_file_id) { const at = await supabase.rpc('attach_file', { p_id: d.id, p_path: it.path, p_name: it.file.name, p_size: it.file.size, p_type: it.file.type || null }); if (at.error) throw at.error }
      else { const ins = await supabase.from('document_files').insert({ document_id: d.id, label, file_path: it.path, file_name: it.file.name, file_size: it.file.size, file_type: it.file.type || null, sort: 90 }).select('id').single(); if (ins.error) throw ins.error; fileId = ins.data.id }
      await compendium(d.id, fileId, { ...it, f: { ...it.f, title: d.title, ref_no: d.ref_no, doc_date: d.doc_date } })
      upd(it.key, { st: 'copied', id: d.id })
      drive.current = drive.current.then(() => sendToDrive(d.id).then(() => undefined, () => undefined))
    } catch (e: any) { upd(it.key, { st: 'error', err: e?.message ?? String(e) }) }
  }
  function skip(it: Item) { if (it.path) supabase.storage.from('records').remove([it.path]); upd(it.key, { st: 'skipped' }) }
  const setF = (it: Item, k: string, v: string) => upd(it.key, { f: { ...it.f, [k]: v } })

  const n = (s: St[]) => items.filter(x => s.includes(x.st)).length
  const waiting = n(['waiting']), toCheck = n(['check', 'dup', 'error'])
  useEffect(() => {
    if (!running) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h)
  }, [running])

  return <>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title="Batch upload" />
          <div role="button" tabIndex={0} aria-label="Choose scans to upload, or drop them here" onClick={() => inp.current?.click()}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.current?.click() } }}
            onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files) }}
            style={{ border: '2px dashed ' + (drag ? 'var(--brand, #1F3A8A)' : '#C9CEDB'), borderRadius: 12, padding: '22px 16px', textAlign: 'center', cursor: 'pointer', background: drag ? '#EEF1FA' : 'transparent', marginBottom: 14 }}>
            <Icon n="upload" s={26} />
            <div style={{ marginTop: 6 }}><b>Drop all the scans here, or click to choose</b><Sub>One file is one document. File names do not matter: each file is read and entered by itself. PDF or picture, up to 25 MB each.</Sub></div>
            <input ref={inp} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx" multiple hidden onChange={e => pick(e.target.files)} />
          </div>
          <div className="form">
            <div className="full"><label htmlFor="b-pl">Paper originals of this batch are kept in (optional)</label><input id="b-pl" value={place} onChange={e => setPlace(e.target.value)} placeholder="e.g. File: BoG Meetings 2010–2014, Almirah 3, Registrar Office" /></div>
            <div><label htmlFor="b-bx">Also list in the BoG Policies Compendium</label><select id="b-bx" value={box} onChange={e => setBox(e.target.value)}><option value="">No</option>{[1, 2, 3, 4].map(b => <option key={b} value={b}>Box {b}</option>)}</select></div>
            {box && <div><label htmlFor="b-pf">Starting at page</label><input id="b-pf" inputMode="numeric" value={boxFrom} onChange={e => setBoxFrom(e.target.value.replace(/\D/g, ''))} /></div>}
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10, fontWeight: 400 }}><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} style={{ width: 'auto', marginTop: 3 }} />
            <span>Save on its own when the reading is clear: subject and date found, date makes sense, reading 80% sure or more, one document in the file, and nothing like it already on the register. Everything else waits for you below.</span></label>
          {box && <div className="msg">Pages are numbered from the page count of each PDF, in the order shown below (CamScanner names are in scan order).</div>}
          <div className="actions">
            <span className="muted" style={{ flex: 1 }}>{items.length ? `${items.length} files · ${n(['saved'])} saved · ${n(['copied'])} kept as copies · ${toCheck} to check · ${waiting} waiting` : 'No files chosen yet.'}</span>
            {running ? <Btn onClick={() => { stop.current = true }}>Stop after this file</Btn> : <Btn primary icon="upload" disabled={!waiting} onClick={run}>{items.some(x => x.st !== 'waiting') ? 'Continue' : 'Start'} ({waiting})</Btn>}
          </div>
          {running && <div className="msg">Reading one file at a time (about 10–30 seconds each). Keep this page open; you can check the finished ones meanwhile.</div>}
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="How it works" />
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>Each scan is read for its type, reference, subject, date, sender and full text, and goes on the File Register by itself. Google Drive files it by section and the year on the document, whether 2003 or 2027.</p>
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>If the same paper is already on the register (same reference and date, or same subject on the same date), it is not entered twice: you can keep the scan on that entry as another copy.</p>
          <p style={{ margin: 0, lineHeight: 1.6 }}>After a batch, open <Link to="/insights">Suggestions</Link>: the portal looks across the register for series, groups and missing links.</p>
        </Card>
      </aside>
    </div>

    <Card><CardHead title="Files in this batch" />
      {items.length === 0 && <Empty>Choose the scans above.</Empty>}
      {items.map((it, i) => { const [lab, tone] = LABEL[it.st]; const editable = it.st === 'check' || it.st === 'error' || (it.st === 'dup' && open === it.key)
        return <div key={it.key} style={{ borderTop: i ? '1px solid var(--line)' : undefined, padding: '10px 0' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="muted" style={{ minWidth: 26 }}>{i + 1}.</span>
            <Pill tone={tone as any}>{lab}</Pill>
            <b style={{ flex: 1, minWidth: 200 }}>{it.id && (it.st === 'saved' || it.st === 'copied') ? <Link to={'/doc/' + it.id}>{it.f.title}</Link> : it.f.title}</b>
            <span className="muted" style={{ fontSize: 13 }}>{it.f.ref_no ? <Mono>{it.f.ref_no}</Mono> : null} {it.f.doc_date ? fmtDate(it.f.doc_date) : ''} · {it.pages} p. · {fmtSize(it.file.size)}</span>
            <button type="button" className="linkbtn" onClick={() => window.open(URL.createObjectURL(it.file), '_blank')}>View</button>
          </div>
          {it.why && it.st !== 'saved' && it.st !== 'copied' && it.st !== 'skipped' && <Sub>{it.why}</Sub>}
          {it.err && <div className="msg err" style={{ margin: '6px 0 0' }}>{it.err}</div>}
          {it.st === 'dup' && it.dup && <div className="msg" style={{ background: '#FFF6E0', margin: '6px 0 0' }}>
            {it.dup.inBatch ? 'Same as a file saved earlier in this batch: ' : 'Already on the register: '}<Link to={'/doc/' + it.dup.id}>“{it.dup.title}”</Link>{it.dup.ref_no ? <> · <Mono>{it.dup.ref_no}</Mono></> : null}{it.dup.doc_date ? ' · ' + fmtDate(it.dup.doc_date) : ''}
            <div style={{ marginTop: 6, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <button type="button" className="linkbtn" onClick={() => keepAsCopy(it)}>{box ? 'Keep this scan on that entry as the compendium copy' : 'Keep this scan on that entry as another copy'}</button>
              <button type="button" className="linkbtn" onClick={() => setOpen(open === it.key ? null : it.key)}>It is a different document</button>
              <button type="button" className="linkbtn" onClick={() => skip(it)}>Skip this file</button>
            </div></div>}
          {editable && <div className="form" style={{ marginTop: 8 }}>
            <div><label htmlFor={'t' + it.key}>Type</label><select id={'t' + it.key} value={it.f.category} onChange={e => setF(it, 'category', e.target.value)}>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div><label htmlFor={'r' + it.key}>Reference No.</label><input id={'r' + it.key} value={it.f.ref_no ?? ''} onChange={e => setF(it, 'ref_no', e.target.value)} /></div>
            <div className="full"><label htmlFor={'s' + it.key}>Subject *</label><input id={'s' + it.key} value={it.f.title ?? ''} onChange={e => setF(it, 'title', e.target.value)} /></div>
            <div><label htmlFor={'d' + it.key}>Date on the document</label><input id={'d' + it.key} type="date" value={it.f.doc_date ?? ''} onChange={e => setF(it, 'doc_date', e.target.value)} /></div>
            <div><label htmlFor={'i' + it.key}>{it.f.category === 'Incoming letter' ? 'From' : 'Issued by'}</label><input id={'i' + it.key} value={it.f.issued_by ?? ''} onChange={e => setF(it, 'issued_by', e.target.value)} /></div>
            <div><label htmlFor={'st' + it.key}>Status</label><select id={'st' + it.key} value={it.f.status} onChange={e => setF(it, 'status', e.target.value)}>{STATUSES.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="full actions" style={{ marginTop: 0 }}><span style={{ flex: 1 }} /><Btn onClick={() => skip(it)}>Skip</Btn><Btn primary onClick={() => save(it)}>Save on the register</Btn></div>
          </div>}
        </div> })}
      {items.some(x => x.st === 'saved' || x.st === 'copied') && !running && <p className="foot">Saved entries are on the <Link to="/register">File Register</Link> and are being filed on Google Drive. Open an entry to check what it affects.</p>}
    </Card>
  </>
}
