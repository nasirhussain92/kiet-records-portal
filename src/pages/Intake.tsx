import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Empty } from '../ui'
import { Icon } from '../icons'
import { REGISTERS } from '../config'
import { fmtDate } from '../util'
import { openFile, fmtSize } from '../files'
import type { Row } from '../useRegister'

const CATS = REGISTERS.documents.fields.find(f => f.key === 'category')!.options!
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx'
const MAX = 25 * 1024 * 1024
const today = () => new Date().toISOString().slice(0, 10)
const blank = (): Row => ({ category: 'Incoming letter', title: '', ref_no: '', doc_date: '', received_on: today(), issued_by: '', addressed_to: 'Registrar, KIET', status: 'Received', tags: '', notes: '', link_module: '', link_ref: '' })
const guessTitle = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()

export default function Intake() {
  const [modules, setModules] = useState<[string, string][]>([])
  const [file, setFile] = useState<File | null>(null)
  const [f, setF] = useState<Row>(blank())
  const [dup, setDup] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<Row | null>(null)
  const [recent, setRecent] = useState<Row[]>([])
  const [drag, setDrag] = useState(false)
  const inp = useRef<HTMLInputElement>(null)
  const set = (k: string, v: string) => setF(x => ({ ...x, [k]: v }))

  const loadRecent = () => supabase.from('documents').select('id, ref_no, title, category, doc_date, status, file_path, file_name, file_size, uploaded_by, uploaded_at').not('file_path', 'is', null).order('uploaded_at', { ascending: false }).limit(12).then(({ data }) => setRecent(data ?? []))
  useEffect(() => { loadRecent(); supabase.from('portal_modules').select('key, label').order('sort').then(({ data }) => setModules((data ?? []).map((m: any) => [m.key, m.label]))) }, [])
  useEffect(() => {
    const r = (f.ref_no ?? '').trim(); setDup(null)
    if (r.length < 4) return
    const t = setTimeout(() => supabase.from('documents').select('id, ref_no, title, file_path, status').ilike('ref_no', r).limit(1).then(({ data }) => setDup(data?.[0] ?? null)), 400)
    return () => clearTimeout(t)
  }, [f.ref_no])

  function pick(fl?: FileList | null) {
    setErr(''); setDone(null)
    const x = fl?.[0]; if (!x) return
    if (x.size > MAX) { setErr('The file is larger than 25 MB. Please compress or split it.'); return }
    setFile(x); if (!f.title) set('title', guessTitle(x.name))
  }
  function changeCat(c: string) {
    setF(x => ({ ...x, category: c, status: c === 'Incoming letter' ? 'Received' : x.status === 'Received' ? 'Issued' : x.status, addressed_to: c === 'Incoming letter' ? (x.addressed_to || 'Registrar, KIET') : x.addressed_to === 'Registrar, KIET' ? '' : x.addressed_to, issued_by: c !== 'Incoming letter' && !x.issued_by ? 'Registrar, KIET' : x.issued_by }))
  }

  async function save(attachTo?: Row) {
    setErr('')
    if (!file) { setErr('Choose a file to upload.'); return }
    if (!attachTo && !String(f.title).trim()) { setErr('Enter the subject of the document.'); return }
    setBusy(true)
    try {
      let id = attachTo?.id
      if (!id) {
        const row: Row = { category: f.category, title: String(f.title).trim(), ref_no: String(f.ref_no).trim() || null, doc_date: f.doc_date || null, received_on: f.category === 'Incoming letter' ? (f.received_on || null) : null, issued_by: f.issued_by || null, addressed_to: f.addressed_to || null, status: f.status, tags: f.tags || null, notes: f.notes || null, link_module: f.link_module || null, link_ref: f.link_ref || null }
        const { data, error } = await supabase.from('documents').insert(row).select('id').single()
        if (error) throw error
        id = data.id
      }
      const d = new Date(), safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
      const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${id}-${Date.now()}-${safe}`
      const up = await supabase.storage.from('records').upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (up.error) throw up.error
      const at = await supabase.rpc('attach_file', { p_id: id, p_path: path, p_name: file.name, p_size: file.size, p_type: file.type || null })
      if (at.error) throw at.error
      setDone({ id, title: attachTo?.title ?? f.title, ref_no: attachTo?.ref_no ?? f.ref_no, path })
      setFile(null); setF(blank()); setDup(null); if (inp.current) inp.current.value = ''
      loadRecent()
    } catch (e: any) { setErr(e?.message ?? String(e)) } finally { setBusy(false) }
  }

  const incoming = f.category === 'Incoming letter'
  return <>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title="Upload a document" />
          <div role="button" tabIndex={0} aria-label="Choose a file to upload, or drop it here"
            onClick={() => inp.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.current?.click() } }}
            onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files) }}
            style={{ border: '2px dashed ' + (drag ? 'var(--brand, #1F3A8A)' : '#C9CEDB'), borderRadius: 12, padding: '22px 16px', textAlign: 'center', cursor: 'pointer', background: drag ? '#EEF1FA' : 'transparent', marginBottom: 14 }}>
            <Icon n="upload" s={26} />
            {file ? <div style={{ marginTop: 6 }}><b>{file.name}</b><Sub>{fmtSize(file.size)} · click to choose another file</Sub></div>
              : <div style={{ marginTop: 6 }}><b>Drop a scan or file here, or click to choose</b><Sub>PDF, image, Word, Excel or PowerPoint, up to 25 MB</Sub></div>}
            <input ref={inp} type="file" accept={ACCEPT} hidden onChange={e => pick(e.target.files)} />
          </div>
          <div className="form">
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
            <div className="full"><label htmlFor="u-g">Tags</label><input id="u-g" value={f.tags} onChange={e => set('tags', e.target.value)} placeholder="Separate with ;" /></div>
            <div className="full"><label htmlFor="u-n">Notes</label><textarea id="u-n" rows={3} value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="Gist, action taken, who marked it" /></div>
          </div>
          {dup && <div className="msg" style={{ background: '#FFF6E0' }}><b>{dup.ref_no}</b> is already on the register: “{dup.title}”{dup.file_path ? ' (a file is already attached)' : ' (no file attached yet)'}.
            {!dup.file_path && <> <button type="button" className="linkbtn" disabled={busy || !file} onClick={() => save(dup)}>Attach this file to that entry instead</button></>}</div>}
          {err && <div className="msg err">{err}</div>}
          {done && <div className="msg ok">Uploaded{done.ref_no ? <> · <Mono>{done.ref_no}</Mono></> : null} · “{done.title}” is on the File Register. <Link to={'/register?open=' + done.id}>Open the entry</Link> · <button type="button" className="linkbtn" onClick={() => openFile(done.path)}>View file</button></div>}
          <div className="actions"><span style={{ flex: 1 }} /><Btn icon="upload" primary disabled={busy || !file} onClick={() => save()}>{busy ? 'Uploading…' : 'Upload and enter on the register'}</Btn></div>
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="How it works" />
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>The file is kept in the portal's private storage and the entry goes on the File Register at once, visible across the portal.</p>
          <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>If the reference number is already on the register, you can attach the file to that entry instead of making a second one.</p>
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
          <td><button type="button" className="linkbtn" onClick={() => openFile(r.file_path)}>{r.file_name}</button><Sub>{fmtSize(r.file_size)}</Sub></td>
          <td style={{ whiteSpace: 'nowrap' }}>{r.uploaded_at ? fmtDate(r.uploaded_at.slice(0, 10)) : ''}<Sub>{r.uploaded_by}</Sub></td>
        </tr>)}
      </Table> : <Empty>Nothing uploaded yet.</Empty>}
    </Card>
  </>
}
