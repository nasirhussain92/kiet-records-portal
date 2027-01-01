// BoG Approved Policies Compendium: the box files compiled on the Board's direction (2015 onwards),
// shown page by page as a box file. Each item points at the register entry of the actual document,
// so a document is never entered twice: the compendium scan is that entry's main file, or a
// supporting copy on it when the document was already on the register. Impact checks, links and
// search work on the register entry as for any other document.
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Chip, Stat, Empty } from '../ui'
import { fmtDate } from '../util'
import { viewDoc, viewSupporting } from '../drive'
import { catTone } from './Dashboard'
import type { Perms, Row } from '../useRegister'

const pages = (a?: number | null, b?: number | null) => !a ? '—' : !b || b === a ? 'p. ' + a : `pp. ${a}–${b}`

export default function Compendium({ perms, canUpload }: { perms: Perms; canUpload: boolean }) {
  const [sp, setSp] = useSearchParams()
  const [items, setItems] = useState<Row[]>([])
  const [files, setFiles] = useState<Record<number, Row>>({})
  const [loaded, setLoaded] = useState(false)
  const [err, setErr] = useState('')
  const [box, setBox] = useState(Number(sp.get('box')) || 1)
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Row | null>(null)
  const [linking, setLinking] = useState(false)
  const [lq, setLq] = useState('')
  const [found, setFound] = useState<Row[]>([])
  const [pick, setPick] = useState<Row | null>(null)
  const [lp, setLp] = useState({ from: '', to: '' })
  const [extraBoxes, setExtraBoxes] = useState(0)

  async function load() {
    const { data, error } = await supabase.from('compendium_items')
      .select('*, documents(id, title, ref_no, doc_date, category, status, issued_by, file_path, drive_file_id, drive_url, impact_at)')
      .order('box').order('seq')
    if (error) { setErr(error.message); setLoaded(true); return }
    setItems(data ?? [])
    const ids = (data ?? []).map((x: Row) => x.file_id).filter(Boolean)
    if (ids.length) {
      const f = await supabase.from('document_files').select('id, document_id, label, file_path, drive_file_id, drive_url, file_name').in('id', ids)
      setFiles(Object.fromEntries((f.data ?? []).map((x: Row) => [x.id, x])))
    }
    setLoaded(true)
  }
  useEffect(() => { load() }, [])
  useEffect(() => { setSp(box > 1 ? { box: String(box) } : {}, { replace: true }) }, [box])

  const boxes = useMemo(() => {
    const b = [...new Set([1, 2, ...items.map(x => x.box)])].sort((a, c) => a - c)
    for (let i = 0; i < extraBoxes; i++) b.push(Math.max(...b) + 1)
    return b
  }, [items, extraBoxes])
  const inBox = items.filter(x => x.box === box)
  const list = inBox.filter(x => !q || [x.title, x.item_ref, x.notes, x.documents?.title, x.documents?.ref_no].join(' ').toLowerCase().includes(q.toLowerCase()))
  const lastPage = (b: number) => Math.max(0, ...items.filter(x => x.box === b).map(x => x.page_to ?? x.page_from ?? 0))
  const copies = items.filter(x => x.file_id).length
  const noEntry = items.filter(x => !x.document_id).length

  const view = (x: Row) => x.file_id && files[x.file_id] ? viewSupporting(files[x.file_id]) : x.documents ? viewDoc(x.documents) : undefined
  async function move(x: Row, d: number) {
    const i = inBox.findIndex(y => y.id === x.id), o = inBox[i + d]; if (!o) return
    // Swap through a free number: (box, seq) is unique.
    const tmp = -Date.now() % 1000000
    for (const [id, seq] of [[x.id, tmp], [o.id, x.seq], [x.id, o.seq]] as [number, number][]) {
      const u = await supabase.from('compendium_items').update({ seq }).eq('id', id); if (u.error) { setErr(u.error.message); return }
    }
    load()
  }
  async function saveEdit() {
    if (!edit) return
    const u = await supabase.from('compendium_items').update({ page_from: Number(edit.page_from) || null, page_to: Number(edit.page_to) || null, notes: edit.notes || null, title: edit.title || null }).eq('id', edit.id)
    if (u.error) { setErr(u.error.message); return }
    setEdit(null); load()
  }
  async function removeItem(x: Row) {
    if (!confirm('Take this item out of the Compendium list? The document stays on the File Register with its file.')) return
    const u = await supabase.from('compendium_items').delete().eq('id', x.id)
    if (u.error) { setErr(u.error.message); return }
    setEdit(null); load()
  }
  useEffect(() => {
    if (!linking || lq.trim().length < 3) { setFound([]); return }
    const t = setTimeout(() => supabase.rpc('search_documents', { q: lq.trim(), lim: 12, off: 0 }).then(({ data }) => setFound((data as Row[]) ?? [])), 350)
    return () => clearTimeout(t)
  }, [lq, linking])
  async function addLink() {
    if (!pick) return
    const seq = Math.max(0, ...inBox.map(x => x.seq)) + 1
    const i = await supabase.from('compendium_items').insert({ box, seq, page_from: Number(lp.from) || null, page_to: Number(lp.to || lp.from) || null, document_id: pick.id, title: pick.title, item_date: pick.doc_date, item_ref: pick.ref_no })
    if (i.error) { setErr(i.error.message); return }
    setLinking(false); setPick(null); setLq(''); setLp({ from: '', to: '' }); load()
  }

  return <>
    <div className="toolbar">
      {boxes.map(b => <Chip key={b} on={box === b} onClick={() => setBox(b)}>Box {b} · {items.filter(x => x.box === b).length}</Chip>)}
      {perms.isAdmin && <button type="button" className="linkbtn" onClick={() => { setExtraBoxes(n => n + 1); setBox(Math.max(...boxes) + 1) }}>+ another box</button>}
      <div className="grow">{canUpload && <><Btn icon="upload" primary to={'/intake?box=' + box}>Add scanned pages to Box {box}</Btn><Btn icon="link" onClick={() => { setLinking(!linking); setLp({ from: String(lastPage(box) + 1), to: '' }) }}>List a document already on the register</Btn></>}</div>
    </div>
    <div className="stats">
      {boxes.slice(0, 2).map(b => <Stat key={b} label={`Box ${b}`} value={items.filter(x => x.box === b).length} note={lastPage(b) ? `Up to page ${lastPage(b)}` : 'No pages yet'} icon="folder" />)}
      <Stat label="Documents listed" value={items.length} note={`${new Set(items.map(x => x.document_id).filter(Boolean)).size} register entries`} icon="book" />
      <Stat label="Copies of existing entries" value={copies} note="Scan kept on the entry already on the register" icon="link" />
    </div>

    {linking && <Card><CardHead title={`List a document in Box ${box}`} />
      <p className="muted" style={{ marginTop: 0 }}>For a document already on the register whose copy is in the box. Nothing is uploaded: the Compendium shows the entry's own file.</p>
      <div className="form">
        <div className="full"><label htmlFor="cl-q">Find the document</label><input id="cl-q" value={lq} onChange={e => { setLq(e.target.value); setPick(null) }} placeholder="Subject, reference number or words from the text" /></div>
        <div><label htmlFor="cl-f">Page from</label><input id="cl-f" inputMode="numeric" value={lp.from} onChange={e => setLp({ ...lp, from: e.target.value.replace(/\D/g, '') })} /></div>
        <div><label htmlFor="cl-t">Page to</label><input id="cl-t" inputMode="numeric" value={lp.to} onChange={e => setLp({ ...lp, to: e.target.value.replace(/\D/g, '') })} placeholder={lp.from} /></div>
      </div>
      {found.length > 0 && !pick && <ul style={{ margin: '10px 0 0', paddingLeft: 18 }}>{found.map(d => <li key={d.id} style={{ padding: '3px 0' }}><button type="button" className="linkbtn" onClick={() => setPick(d)}>{d.title}</button>{d.ref_no ? <> · <Mono>{d.ref_no}</Mono></> : null}{d.doc_date ? ' · ' + fmtDate(d.doc_date) : ''}</li>)}</ul>}
      {pick && <div className="msg" style={{ background: '#EEF6FF' }}>Selected: <b>{pick.title}</b>{pick.ref_no ? <> · <Mono>{pick.ref_no}</Mono></> : null}{pick.doc_date ? ' · ' + fmtDate(pick.doc_date) : ''} <button type="button" className="linkbtn" onClick={() => setPick(null)}>change</button></div>}
      <div className="actions"><span style={{ flex: 1 }} /><Btn onClick={() => setLinking(false)}>Cancel</Btn><Btn primary disabled={!pick} onClick={addLink}>Add to Box {box}</Btn></div>
    </Card>}

    <Card><CardHead title={`BoG Approved Policies Compendium · Box ${box}`} />
      <p className="muted" style={{ marginTop: 0, lineHeight: 1.6 }}>The box file compiled on the Board of Governors' direction, page by page. Each line opens the actual document on the File Register, where its impact, links and status are kept; a document found in the box and elsewhere is entered once.</p>
      <label className="bigsearch" style={{ marginBottom: 12, height: 42 }}><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={`Filter Box ${box} by subject or reference`} aria-label="Filter compendium" /></label>
      {err && <div className="msg err">{err}</div>}
      <Table head={['#', 'Pages', 'Document', 'Date', 'Type / status', 'Scan', '']} min={900}>
        {list.map((x, i) => { const d = x.documents
          return <tr key={x.id}>
            <td style={{ whiteSpace: 'nowrap' }}>{x.seq}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{pages(x.page_from, x.page_to)}</td>
            <td>{d ? <Link to={'/doc/' + d.id}><b>{d.title}</b></Link> : <b>{x.title ?? '—'}</b>}
              {(d?.ref_no || x.item_ref) && <Sub><Mono>{d?.ref_no ?? x.item_ref}</Mono></Sub>}
              {x.file_id && <Sub>Also on the register as its own entry; this scan is kept there as the compendium copy.</Sub>}
              {!d && <Sub>The register entry was removed.</Sub>}
              {x.notes && <Sub>{x.notes}</Sub>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(d?.doc_date ?? x.item_date)}</td>
            <td>{d && <><Pill tone={catTone(d.category)}>{d.category ?? '—'}</Pill> <Pill tone={d.status === 'Superseded' || d.status === 'Withdrawn' ? 'red' : undefined}>{d.status ?? '—'}</Pill></>}</td>
            <td>{(x.file_id || d?.file_path || d?.drive_file_id || d?.drive_url) ? <button type="button" className="linkbtn" onClick={() => view(x)}>View</button> : <span className="muted">—</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{canUpload && <>
              <button type="button" className="linkbtn" disabled={i === 0 || !!q} onClick={() => move(x, -1)} aria-label="Move up">↑</button>{' '}
              <button type="button" className="linkbtn" disabled={i === list.length - 1 || !!q} onClick={() => move(x, 1)} aria-label="Move down">↓</button>{' '}
              <button type="button" className="linkbtn" onClick={() => setEdit({ ...x })}>Edit</button></>}
              {d && <>{' · '}<Link to={'/doc/' + d.id}>{d.impact_at ? 'Affects…' : 'Check impact'}</Link></>}</td>
          </tr> })}
      </Table>
      {loaded && list.length === 0 && <Empty>{q ? 'Nothing in this box matches.' : `Box ${box} is empty. Use “Add scanned pages” to scan it page by page.`}</Empty>}
      <p className="foot">{noEntry ? `${noEntry} item${noEntry > 1 ? 's' : ''} no longer point to a register entry. ` : ''}Adding pages asks for the page numbers and checks the register first: if the document is already there, the scan is kept on that entry instead of making a second one.</p>
    </Card>

    {edit && <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
      <div className="modal-h"><h3>Compendium item</h3><span>Box {edit.box} · item {edit.seq}</span></div>
      <div className="form">
        <div><label htmlFor="ce-f">Page from</label><input id="ce-f" inputMode="numeric" value={edit.page_from ?? ''} onChange={e => setEdit({ ...edit, page_from: e.target.value.replace(/\D/g, '') })} /></div>
        <div><label htmlFor="ce-t">Page to</label><input id="ce-t" inputMode="numeric" value={edit.page_to ?? ''} onChange={e => setEdit({ ...edit, page_to: e.target.value.replace(/\D/g, '') })} /></div>
        <div className="full"><label htmlFor="ce-ti">Title as listed in the box</label><input id="ce-ti" value={edit.title ?? ''} onChange={e => setEdit({ ...edit, title: e.target.value })} /></div>
        <div className="full"><label htmlFor="ce-n">Notes</label><textarea id="ce-n" rows={3} value={edit.notes ?? ''} onChange={e => setEdit({ ...edit, notes: e.target.value })} placeholder="e.g. copy incomplete, page missing, original is in the HR file" /></div>
      </div>
      <div className="actions">
        {perms.isAdmin && <button type="button" className="btn danger" onClick={() => removeItem(edit)}>Take out of the list</button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={() => setEdit(null)}>Close</button>
        <button type="button" className="btn primary" onClick={saveEdit}>Save</button>
      </div>
    </div></div>}
  </>
}
