import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Empty } from '../ui'
import { Icon } from '../icons'
import { REGISTERS } from '../config'
import { fmtDate } from '../util'
import { sendToDrive, driveStatus, viewDoc } from '../drive'
import { openFile, fmtSize } from '../files'
import type { Row } from '../useRegister'
import { canJoin, joinToPdf } from '../combine'

const CATS = REGISTERS.documents.fields.find(f => f.key === 'category')!.options!
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx'
const MAX = 25 * 1024 * 1024
const today = () => new Date().toISOString().slice(0, 10)
const blank = (): Row => ({ category: 'Incoming letter', title: '', ref_no: '', doc_date: '', received_on: today(), issued_by: '', addressed_to: 'Registrar, KIET', status: 'Received', tags: '', notes: '', link_module: '', link_ref: '', physical_location: '' })
// Old papers from the archive: a "received" date is only kept when the scan shows a receiving stamp.
const isOld = (d?: string) => !!d && (Date.now() - Date.parse(d)) / 864e5 > 60
const guessTitle = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()

export default function Intake() {
  const [modules, setModules] = useState<[string, string][]>([])
  const [files, setFiles] = useState<File[]>([])
  const file = files[0] ?? null
  const [preFor, setPreFor] = useState<File | null>(null)
  const [addMode, setAddMode] = useState<'add' | 'replace'>('add')
  const [stage, setStage] = useState('')
  const [f, setF] = useState<Row>(blank())
  const [dup, setDup] = useState<Row | null>(null)
  const [others, setOthers] = useState<Row[]>([])   // same reference on another date, or same subject on the same date
  const [sepOk, setSepOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<Row | null>(null)
  const [recent, setRecent] = useState<Row[]>([])
  const [drag, setDrag] = useState(false)
  const [aiOn, setAiOn] = useState<boolean | null>(null)
  const [reading, setReading] = useState(false)
  const [ai, setAi] = useState<Row | null>(null)
  const [preUp, setPreUp] = useState<string | null>(null)
  const inp = useRef<HTMLInputElement>(null)
  const [sp] = useSearchParams(); const nav = useNavigate()
  const attachId = Number(sp.get('attach')) || null
  const box = Number(sp.get('box')) || null
  const [comp, setComp] = useState<{ from: string; to: string }>({ from: '', to: '' })
  useEffect(() => {
    if (!box) return
    supabase.from('compendium_items').select('page_to, page_from').eq('box', box).order('seq', { ascending: false }).limit(1).then(({ data }) => {
      const last = data?.[0]; const n = last ? (last.page_to ?? last.page_from ?? 0) + 1 : 1
      setComp({ from: String(n), to: '' })
    })
  }, [box])
  const [target, setTarget] = useState<Row | null>(null)
  useEffect(() => {
    setTarget(null); if (!attachId) return
    supabase.from('documents').select('id, ref_no, title, doc_date, issued_by, file_path, drive_file_id, content_text, ai_summary').eq('id', attachId).single().then(({ data }) => setTarget(data ?? null))
  }, [attachId])
  const norm = (x: any) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const set = (k: string, v: string) => setF(x => ({ ...x, [k]: v }))

  const loadRecent = () => supabase.from('documents').select('id, ref_no, title, category, doc_date, status, file_path, file_name, file_size, uploaded_by, uploaded_at, drive_file_id, drive_url').not('uploaded_at', 'is', null).order('uploaded_at', { ascending: false }).limit(12).then(({ data }) => setRecent(data ?? []))
  useEffect(() => { supabase.functions.invoke('intake-ai', { method: 'GET' }).then(({ data }) => setAiOn(!!(data as any)?.key_set)).catch(() => setAiOn(false)) }, [])
  useEffect(() => { loadRecent(); supabase.from('portal_modules').select('key, label').order('sort').then(({ data }) => setModules((data ?? []).map((m: any) => [m.key, m.label]))) }, [])
  useEffect(() => {
    const r = (f.ref_no ?? '').trim(), t0 = String(f.title ?? '').trim(); setDup(null); setOthers([]); setSepOk(false)
    if (r.length < 4 && !(f.doc_date && t0.length >= 10)) return
    const t = setTimeout(async () => {
      const cols = 'id, ref_no, title, doc_date, file_path, drive_file_id, status, content_text, ai_summary'
      const byRef = r.length >= 4 ? (await supabase.from('documents').select(cols).ilike('ref_no', r).limit(5)).data ?? [] : []
      const byTitle = f.doc_date && t0.length >= 10 ? (await supabase.from('documents').select(cols).eq('doc_date', f.doc_date).ilike('title', '%' + t0.slice(0, 40).replace(/[%_]/g, ' ') + '%').limit(3)).data ?? [] : []
      // The same document: same reference with the same (or an unknown) date. Same reference on another date is shown, not blocked.
      const same = byRef.find(d => !f.doc_date || !d.doc_date || d.doc_date === f.doc_date) ?? byTitle[0] ?? null
      setDup(same)
      setOthers([...byRef, ...byTitle].filter((d, i, a) => d.id !== same?.id && a.findIndex(x => x.id === d.id) === i))
    }, 500)
    return () => clearTimeout(t)
  }, [f.ref_no, f.doc_date, f.title])

  const newPath = (x: File) => { const d = new Date(), safe = x.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/intake-${Date.now()}-${safe}` }
  async function readWithAi(x: File) {
    setReading(true); setAi(null); setErr('')
    try {
      const path = newPath(x)
      const up = await supabase.storage.from('records').upload(path, x, { contentType: x.type || undefined, upsert: false })
      if (up.error) throw up.error
      if (preUp && preUp !== path) supabase.storage.from('records').remove([preUp])
      setPreUp(path); setPreFor(x)
      const { data, error } = await supabase.functions.invoke('intake-ai', { body: { path, mime: x.type } })
      if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { if (/non-2xx/.test(m)) m = 'the reading service took too long or was busy. Please try again in a minute' } throw new Error(m) }
      const r = (data as any).result ?? {}
      setAi({ ...r, model: (data as any).model })
      const cats = CATS as string[]
      setF(v => ({ ...v,
        category: cats.includes(r.category) ? r.category : v.category,
        title: r.title || v.title, ref_no: r.ref_no || '', doc_date: r.doc_date || '',
        received_on: r.received_on || (isOld(r.doc_date) ? '' : v.received_on), issued_by: r.issued_by || v.issued_by, addressed_to: r.addressed_to || v.addressed_to,
        status: ['Received', 'Draft', 'Issued', 'Superseded'].includes(r.status) ? r.status : v.status,
        tags: r.tags || v.tags,
        notes: [r.summary, r.action_required && 'Action: ' + r.action_required, r.deadline && 'Deadline: ' + r.deadline, r.handwritten_notes && 'Marking: ' + r.handwritten_notes].filter(Boolean).join('\n'),
        link_module: r.link_module || '', link_ref: r.link_ref || '' }))
    } catch (e: any) { setErr('Automatic reading did not work: ' + (e?.message ?? e) + '. You can still fill in the details by hand.') }
    finally { setReading(false) }
  }
  function pick(fl?: FileList | null) {
    setErr(''); setDone(null)
    const add = Array.from(fl ?? []); if (!add.length) return
    const big = add.find(x => x.size > MAX); if (big) { setErr(big.name + ' is larger than 25 MB. Please compress or split it.'); return }
    const next = [...files, ...add.filter(x => !files.some(y => y.name === x.name && y.size === x.size))]
    setFiles(next)
    if (!f.title && !attachId) set('title', guessTitle(next[0].name))
    if (inp.current) inp.current.value = ''
  }
  // Keep the automatic reading on the first PDF or scan in the chosen order (the covering letter).
  useEffect(() => {
    const first = files.find(canJoin)
    if (!aiOn || !first || reading || first === preFor || !/pdf|image\//.test(first.type)) return
    const t = setTimeout(() => readWithAi(first), 600)
    return () => clearTimeout(t)
  }, [files, aiOn])
  const move = (i: number, d: number) => setFiles(x => { const y = [...x]; const j = i + d; if (j < 0 || j >= y.length) return x; [y[i], y[j]] = [y[j], y[i]]; return y })
  const drop = (i: number) => setFiles(x => x.filter((_, k) => k !== i))
  function changeCat(c: string) {
    setF(x => ({ ...x, category: c, status: c === 'Incoming letter' ? 'Received' : x.status === 'Received' ? 'Issued' : x.status, addressed_to: c === 'Incoming letter' ? (x.addressed_to || 'Registrar, KIET') : x.addressed_to === 'Registrar, KIET' ? '' : x.addressed_to, issued_by: c !== 'Incoming letter' && !x.issued_by ? 'Registrar, KIET' : x.issued_by }))
  }

  async function save(attachTo?: Row) {
    setErr('')
    if (!file) { setErr('Choose a file to upload.'); return }
    if (!attachTo && !String(f.title).trim()) { setErr('Enter the subject of the document.'); return }
    if (!attachTo && dup && !sepOk) { setErr(dup.file_path ? `${dup.ref_no} is already on the register with a file. Change the reference number if this is a different document.` : `${dup.ref_no} is already on the register. Use "Attach this file to that entry instead" above, or change the reference number if this is a different document.`); return }
    setBusy(true)
    try {
      let id = attachTo?.id
      if (!id) {
        const row: Row = { category: f.category, title: String(f.title).trim(), ref_no: String(f.ref_no).trim() || null, doc_date: f.doc_date || null, received_on: f.category === 'Incoming letter' ? (f.received_on || null) : null, issued_by: f.issued_by || null, addressed_to: f.addressed_to || null, status: f.status, tags: f.tags || null, notes: f.notes || null, link_module: f.link_module || null, link_ref: f.link_ref || null, physical_location: f.physical_location || null, content_text: ai?.full_text || null, ai_summary: ai?.summary || null, ai_model: ai?.model || null }
        const { data, error } = await supabase.from('documents').insert(row).select('id').single()
        if (error) throw error
        id = data.id
      }
      const title = String(attachTo?.title ?? f.title ?? 'Document').trim()
      const joinable = files.filter(canJoin), others = files.filter(x => !canJoin(x))
      let main: File | null = null
      if (joinable.length === 1) main = joinable[0]
      else if (joinable.length > 1) { setStage('Joining ' + joinable.length + ' files into one PDF…'); main = await joinToPdf(joinable, title.slice(0, 80)) }
      else main = others.shift() ?? null
      if (!main) throw new Error('Choose a file to upload.')
      const upload = async (x: File) => { const pth = newPath(x); const up = await supabase.storage.from('records').upload(pth, x, { contentType: x.type || undefined, upsert: false }); if (up.error) throw up.error; return pth }
      const asSupporting = !!attachTo && !!(attachTo.file_path || attachTo.drive_file_id) && addMode === 'add'
      setStage('Uploading…')
      let path: string
      if (preUp && preFor === main) path = preUp
      else { path = await upload(main); if (preUp) supabase.storage.from('records').remove([preUp]) }
      const extra: File[] = asSupporting ? [main, ...others] : others
      if (!asSupporting) {
        const at = await supabase.rpc('attach_file', { p_id: id, p_path: path, p_name: main.name, p_size: main.size, p_type: main.type || null })
        if (at.error) throw at.error
      }
      const compLabel = box ? `BoG Policies Compendium – Box ${box}` + (comp.from ? `, p. ${comp.from}${comp.to && comp.to !== comp.from ? '–' + comp.to : ''}` : '') : null
      let compFileId: number | null = null
      for (let k = 0; k < extra.length; k++) {
        const x = extra[k]
        const pth = asSupporting && k === 0 ? path : await upload(x)
        const ins = await supabase.from('document_files').insert({ document_id: id, label: asSupporting && k === 0 && compLabel ? compLabel : joinable.length > 1 && x === main ? 'Joined annexures' : null, file_path: pth, file_name: x.name, file_size: x.size, file_type: x.type || null, sort: k }).select('id').single()
        if (ins.error) throw ins.error
        if (asSupporting && k === 0) compFileId = ins.data.id
      }
      if (box) {
        const last = await supabase.from('compendium_items').select('seq').eq('box', box).order('seq', { ascending: false }).limit(1)
        const ci = await supabase.from('compendium_items').insert({ box, seq: (last.data?.[0]?.seq ?? 0) + 1, page_from: Number(comp.from) || null, page_to: Number(comp.to || comp.from) || null, document_id: id, file_id: compFileId, title: attachTo?.title ?? f.title, item_date: (attachTo?.doc_date ?? f.doc_date) || null, item_ref: (attachTo?.ref_no ?? f.ref_no) || null })
        if (ci.error) throw ci.error
        const nx = (Number(comp.to || comp.from) || 0) + 1; setComp({ from: nx ? String(nx) : '', to: '' })
      }
      setStage('')
      if (attachTo && ai) {
        const fill: Row = {}
        if (!attachTo.content_text && ai.full_text) fill.content_text = ai.full_text
        if (!attachTo.ai_summary && ai.summary) { fill.ai_summary = ai.summary; fill.ai_model = ai.model ?? null }
        if (Object.keys(fill).length) await supabase.from('documents').update(fill).eq('id', id)
      }
      setDone({ id, title: attachTo?.title ?? f.title, ref_no: attachTo?.ref_no ?? f.ref_no, path, drive: 'pending', joined: joinable.length > 1 ? joinable.length : 0, extra: extra.length, supporting: asSupporting, box })
      driveStatus().then(st => {
        if (!st.connected) { setDone(d => d && d.id === id ? { ...d, drive: 'off' } : d); return }
        sendToDrive(id).then(r => setDone(d => d && d.id === id ? { ...d, drive: 'ok', drive_url: r.drive_url, drive_path: r.path } : d))
          .catch(e => setDone(d => d && d.id === id ? { ...d, drive: 'err', drive_err: e.message } : d))
      })
      setFiles([]); setPreFor(null); setF(blank()); setDup(null); setOthers([]); setSepOk(false); setAi(null); setPreUp(null); if (inp.current) inp.current.value = ''
      if (attachTo && attachId) { setTarget(null); nav('/intake', { replace: true }) }
      loadRecent()
    } catch (e: any) {
      const m = e?.message ?? String(e)
      setErr(/documents_ref_date_key|documents_ref_no_key|duplicate key/.test(m) ? 'A document with this reference number and date is already on the register. Attach the file to that entry, or correct the reference or date.' : m)
    } finally { setBusy(false); setStage('') }
  }

  const incoming = f.category === 'Incoming letter'
  return <>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title={attachId ? 'Attach a file to an entry' : box ? `BoG Policies Compendium · Box ${box}` : 'Upload a document'} />
          {box && !attachId && <div className="msg" style={{ marginTop: 0, marginBottom: 12, background: '#F3F0FF' }}>
            Adding pages of <b>Box {box}</b> of the BoG Approved Policies Compendium. Each scan goes on the register as its own document and is listed in the Compendium in page order.
            If the same document is already on the register, add the scan to that entry instead: it is kept there as the compendium copy and no second entry is made.
            <div className="form" style={{ marginTop: 8 }}>
              <div><label htmlFor="c-f">Page from</label><input id="c-f" inputMode="numeric" value={comp.from} onChange={e => setComp({ ...comp, from: e.target.value.replace(/\D/g, '') })} /></div>
              <div><label htmlFor="c-t">Page to</label><input id="c-t" inputMode="numeric" value={comp.to} onChange={e => setComp({ ...comp, to: e.target.value.replace(/\D/g, '') })} placeholder={comp.from || ''} /></div>
            </div>
            <div style={{ marginTop: 6 }}><Link to="/compendium">Back to the Compendium</Link></div>
          </div>}
          {attachId && (target ? <div className="msg" style={{ marginTop: 0, marginBottom: 12, background: '#EEF6FF' }}>
            Attaching to: <b>{target.title}</b>{target.ref_no ? <> · <Mono>{target.ref_no}</Mono></> : null}{target.doc_date ? ' · ' + fmtDate(target.doc_date) : ''}
            {(target.file_path || target.drive_file_id) && <div style={{ marginTop: 8 }}>This entry already has a file.
              <label style={{ display: 'block', marginTop: 4, fontWeight: 400 }}><input type="radio" checked={addMode === 'add'} onChange={() => setAddMode('add')} /> Add these as supporting files (keep the main file)</label>
              <label style={{ display: 'block', fontWeight: 400 }}><input type="radio" checked={addMode === 'replace'} onChange={() => setAddMode('replace')} /> Replace the main file</label></div>}
            <div style={{ marginTop: 6 }}><Link to="/intake" replace>Cancel, upload a new document instead</Link></div>
          </div> : <div className="msg" style={{ marginTop: 0, marginBottom: 12 }}>Loading the entry…</div>)}
          <div role="button" tabIndex={0} aria-label="Choose a file to upload, or drop it here"
            onClick={() => inp.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.current?.click() } }}
            onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files) }}
            style={{ border: '2px dashed ' + (drag ? 'var(--brand, #1F3A8A)' : '#C9CEDB'), borderRadius: 12, padding: '22px 16px', textAlign: 'center', cursor: 'pointer', background: drag ? '#EEF1FA' : 'transparent', marginBottom: 14 }}>
            <Icon n="upload" s={26} />
            {files.length ? <div style={{ marginTop: 6 }}><b>Add more files</b><Sub>Drop them here or click to choose</Sub></div>
              : <div style={{ marginTop: 6 }}><b>Drop the scan or file here, or click to choose</b><Sub>You can choose several: the letter and its annexures. PDF, image, Word, Excel or PowerPoint, up to 25 MB each</Sub></div>}
            <input ref={inp} type="file" accept={ACCEPT} multiple hidden onChange={e => pick(e.target.files)} />
          </div>
          {files.length > 0 && (() => { const nj = files.filter(canJoin).length, no = files.length - nj
            return <div style={{ marginBottom: 14 }}>
              <ol style={{ margin: 0, paddingLeft: 22 }}>{files.map((x, i) => <li key={x.name + x.size} style={{ padding: '4px 0' }}>
                <b>{x.name}</b> <span className="muted">· {fmtSize(x.size)}{!canJoin(x) ? ' · kept as a separate file' : ''}</span>
                <span style={{ marginLeft: 10, whiteSpace: 'nowrap' }}>
                  <button type="button" className="linkbtn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={'Move ' + x.name + ' up'}>↑</button>{' '}
                  <button type="button" className="linkbtn" disabled={i === files.length - 1} onClick={() => move(i, 1)} aria-label={'Move ' + x.name + ' down'}>↓</button>{' '}
                  <button type="button" className="linkbtn" onClick={() => drop(i)} aria-label={'Remove ' + x.name}>Remove</button></span>
              </li>)}</ol>
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                {nj > 1 ? `The ${nj} PDFs and pictures will be joined into one PDF in this order (letter first, then annexures). ` : ''}
                {no > 0 ? `${no === 1 ? 'The Word/Excel/PowerPoint file' : 'The ' + no + ' Word/Excel/PowerPoint files'} cannot be joined into the PDF${nj ? ' and will be kept with the entry as supporting files' : ''}. To include ${no === 1 ? 'it' : 'them'} in the PDF, save as PDF from Word first (File → Save As → PDF).` : ''}
              </div></div> })()}
          {aiOn === false && <div className="msg" style={{ marginTop: 0, marginBottom: 12 }}>Automatic reading is off: the Gemini key is not set for the portal (Supabase, kiet-records-portal, Edge Functions, Secrets, GEMINI_API_KEY). Fill in the details by hand.</div>}
          {aiOn && !file && <div className="msg" style={{ marginTop: 0, marginBottom: 12 }}>PDFs and scans are read automatically: the details below fill themselves in for you to check.</div>}
          {reading && <div className="msg" style={{ marginTop: 0, marginBottom: 12 }}>Reading the document… this takes a few seconds.</div>}
          {ai && <div className="msg" style={{ marginTop: 0, marginBottom: 12, background: '#EEF6FF' }}>
            <b>Read automatically</b>{typeof ai.confidence === 'number' ? ` · confidence ${Math.round(ai.confidence * 100)}%` : ''}. Please check every field before saving.
            {ai.summary && <p style={{ margin: '6px 0 0' }}>{ai.summary}</p>}
            {Array.isArray(ai.suggestions) && ai.suggestions.length > 0 && <><b style={{ display: 'block', marginTop: 8 }}>Suggested follow-up</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{ai.suggestions.map((x: Row, i: number) => <li key={i}><b>{x.action}</b>{x.detail ? ': ' + x.detail : ''}{x.module ? <span className="muted"> ({x.module})</span> : null}</li>)}</ul></>}
          </div>}
          {attachId && target && ai?.ref_no && target.ref_no && norm(ai.ref_no) !== norm(target.ref_no) && <div className="msg err" style={{ marginTop: 0, marginBottom: 12 }}>Check the file: it reads as <b>{ai.ref_no}</b>, but this entry is <b>{target.ref_no}</b>.</div>}
          {!attachId && <div className="form">
            <div><label htmlFor="u-c">Type</label><select id="u-c" value={f.category} onChange={e => changeCat(e.target.value)}>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div><label htmlFor="u-r">Reference No.</label><input id="u-r" value={f.ref_no} onChange={e => set('ref_no', e.target.value)} placeholder="As written on the document" /></div>
            <div className="full"><label htmlFor="u-t">Subject *</label><input id="u-t" value={f.title} onChange={e => set('title', e.target.value)} /></div>
            <div><label htmlFor="u-d">Date on the document</label><input id="u-d" type="date" value={f.doc_date} onChange={e => set('doc_date', e.target.value)} /></div>
            {incoming && <div><label htmlFor="u-rc">Received on</label><input id="u-rc" type="date" value={f.received_on} onChange={e => set('received_on', e.target.value)} /></div>}
            <div><label htmlFor="u-b">{incoming ? 'From (sender)' : 'Issued by'}</label><input id="u-b" value={f.issued_by} onChange={e => set('issued_by', e.target.value)} placeholder={incoming ? 'e.g. Higher Education Commission' : ''} /></div>
            <div><label htmlFor="u-a">Addressed to</label><input id="u-a" value={f.addressed_to} onChange={e => set('addressed_to', e.target.value)} /></div>
            <div><label htmlFor="u-s">Status</label><select id="u-s" value={f.status} onChange={e => set('status', e.target.value)}>{['Received', 'Draft', 'Issued', 'Superseded'].map(s => <option key={s}>{s}</option>)}</select></div>
            <div><label htmlFor="u-m">Related to</label><select id="u-m" value={f.link_module} onChange={e => set('link_module', e.target.value)}><option value="">—</option>{modules.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {f.link_module && <div><label htmlFor="u-lr">Which one</label><input id="u-lr" value={f.link_ref} onChange={e => set('link_ref', e.target.value)} placeholder="e.g. committee code AC, CONVO-24, a meeting number" /></div>}
            <div className="full"><label htmlFor="u-pl">Paper original kept in</label><input id="u-pl" value={f.physical_location} onChange={e => set('physical_location', e.target.value)} placeholder={box ? `e.g. BoG Policies Compendium, Box ${box}` : 'e.g. File: BoG Meetings 2012–2015, Almirah 3, Registrar Office'} /></div>
            <div className="full"><label htmlFor="u-g">Tags</label><input id="u-g" value={f.tags} onChange={e => set('tags', e.target.value)} placeholder="Separate with ;" /></div>
            <div className="full"><label htmlFor="u-n">Notes</label><textarea id="u-n" rows={3} value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="Gist, action taken, who marked it" /></div>
          </div>}
          {!attachId && dup && <div className="msg" style={{ background: '#FFF6E0' }}>Already on the register: <Link to={'/doc/' + dup.id}>“{dup.title}”</Link>{dup.ref_no ? <> · <Mono>{dup.ref_no}</Mono></> : null}{dup.doc_date ? ' · ' + fmtDate(dup.doc_date) : ''}{(dup.file_path || dup.drive_file_id) ? ' (a file is already attached)' : ' (no file attached yet)'}.
            <div style={{ marginTop: 6, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <button type="button" className="linkbtn" disabled={busy || !file} onClick={() => { setAddMode('add'); save(dup) }}>{(dup.file_path || dup.drive_file_id) ? (box ? 'Keep this scan on that entry as its compendium copy' : 'Add this file to that entry as a supporting copy') : 'Attach this file to that entry'}</button>
              {!sepOk && <button type="button" className="linkbtn" onClick={() => setSepOk(true)}>It is a different document: save it as a separate entry</button>}
              {sepOk && <span className="muted">Will be saved as a separate entry.</span>}
            </div></div>}
          {!attachId && others.length > 0 && <div className="msg" style={{ background: '#F4F6FA' }}>Similar entries on the register (shown so the same paper is not entered twice):
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{others.map(o => <li key={o.id}><Link to={'/doc/' + o.id}>{o.title}</Link>{o.ref_no ? <> · <Mono>{o.ref_no}</Mono></> : null}{o.doc_date ? ' · ' + fmtDate(o.doc_date) : ''}</li>)}</ul></div>}
          {!attachId && f.doc_date && (f.doc_date < '1995-01-01' || f.doc_date > today()) && <div className="msg err">Check the date: {fmtDate(f.doc_date)} is {f.doc_date > today() ? 'in the future' : 'before KIET existed'}.</div>}
          {stage && <div className="msg">{stage}</div>}
          {err && <div className="msg err">{err}</div>}
          {done && <div className="msg ok">{done.supporting ? 'Supporting files added' : done.joined ? `Joined ${done.joined} files into one PDF and uploaded` : 'Uploaded'}{done.extra && !done.supporting ? ` (+${done.extra} supporting file${done.extra > 1 ? 's' : ''})` : ''}{done.ref_no ? <> · <Mono>{done.ref_no}</Mono></> : null} · “{done.title}” is on the File Register. <Link to={'/register?open=' + done.id}>Open the entry</Link>{done.box ? <> · <Link to={'/compendium?box=' + done.box}>See it in the Compendium</Link></> : null} · {done.drive === 'ok' ? <button type="button" className="linkbtn" onClick={() => viewDoc({ id: done.id, drive_file_id: 'filed', drive_url: done.drive_url })}>View file</button> : <button type="button" className="linkbtn" onClick={() => openFile(done.path)}>View file</button>}
            <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>{done.drive === 'pending' ? 'Filing on Google Drive…' : done.drive === 'ok' ? 'Filed on Google Drive' + (done.drive_path ? ': ' + done.drive_path : '') : done.drive === 'off' ? 'Google Drive is not connected yet, so the file is kept in the portal for now.' : done.drive === 'err' ? 'Could not file on Google Drive: ' + done.drive_err + '. It stays in the portal; use “Send to Drive” on the File Register.' : ''}</div>
            <div style={{ marginTop: 8 }}><Btn primary icon="search" to={'/doc/' + done.id + '?run=1'}>See what this document affects</Btn></div></div>}
          <div className="actions"><span style={{ flex: 1 }} />{attachId ? <Btn icon="upload" primary disabled={busy || reading || !file || !target} onClick={() => target && save(target)}>{busy ? 'Attaching…' : 'Attach to this entry'}</Btn> : <Btn icon="upload" primary disabled={busy || reading || !file} onClick={() => save()}>{busy ? 'Uploading…' : 'Upload and enter on the register'}</Btn>}</div>
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="How it works" />
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>The file is kept in the portal's private storage and the entry goes on the File Register at once, visible across the portal.</p>
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>To add the file of an entry that is already on the register (shown with “—”), use <b>Attach file</b> on that entry in the File Register. If you upload here instead and the reference number matches, you are offered to attach it to that entry.</p>
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>Many scans at once? Use <Link to="/batch">Batch upload</Link>: each file is read and entered by itself.</p>
          <p style={{ margin: 0, lineHeight: 1.6 }}>Only Administrators can delete an upload.</p>
        </Card>
      </aside>
    </div>
    <Card><CardHead title="Recent uploads" />
      {recent.length ? <Table head={['Reference', 'Subject', 'Date', 'File', 'Uploaded']} min={780}>
        {recent.map(r => <tr key={r.id}>
          <td>{r.ref_no ? <Mono>{r.ref_no}</Mono> : <span className="muted">—</span>}</td>
          <td><Link to={'/register?open=' + r.id}><b>{r.title}</b></Link><Sub><Pill>{r.category ?? '—'}</Pill> <Pill>{r.status ?? '—'}</Pill></Sub></td>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.doc_date)}</td>
          <td><button type="button" className="linkbtn" onClick={() => viewDoc(r)}>{r.file_name}</button><Sub>{fmtSize(r.file_size)}</Sub></td>
          <td style={{ whiteSpace: 'nowrap' }}>{r.uploaded_at ? fmtDate(r.uploaded_at.slice(0, 10)) : ''}<Sub>{r.uploaded_by}</Sub></td>
        </tr>)}
      </Table> : <Empty>Nothing uploaded yet.</Empty>}
    </Card>
  </>
}
