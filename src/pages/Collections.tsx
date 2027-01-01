// Groups of register entries. A document can sit in several groups; it stays where it is on the
// register, with its file, impact and links. A pinned group shows as its own tab in the sidebar.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Empty } from '../ui'
import { fmtDate } from '../util'
import { viewDoc } from '../drive'
import { catTone } from './Dashboard'
import { collectionsChanged } from './Insights'
import type { Row } from '../useRegister'

export function CollectionsList({ canAct }: { canAct: boolean }) {
  const [list, setList] = useState<Row[]>([])
  const [counts, setCounts] = useState<Record<number, number>>({})
  const [name, setName] = useState('')
  const nav = useNavigate()
  const load = async () => {
    const { data } = await supabase.from('collections').select('*').order('pinned', { ascending: false }).order('name')
    setList(data ?? [])
    const { data: it } = await supabase.from('collection_items').select('collection_id')
    const m: Record<number, number> = {}; (it ?? []).forEach((x: Row) => m[x.collection_id] = (m[x.collection_id] ?? 0) + 1); setCounts(m)
  }
  useEffect(() => { load() }, [])
  const add = async () => {
    if (!name.trim()) return
    const { data, error } = await supabase.from('collections').insert({ name: name.trim(), source: 'manual' }).select('id').single()
    if (!error && data) { collectionsChanged(); nav('/collections/' + data.id) }
  }
  return <Card><CardHead title="Groups" />
    <p style={{ marginTop: 0, lineHeight: 1.6 }}>A group keeps related documents together: a series, one subject, one year's returns. Documents stay where they are on the register. A pinned group appears as its own tab in the sidebar. New groups are also suggested on the <Link to="/insights">Suggestions</Link> page.</p>
    {canAct && <div className="actions" style={{ marginBottom: 12 }}><input aria-label="Name of a new group" value={name} onChange={e => setName(e.target.value)} placeholder="Name of a new group" style={{ flex: 1 }} /><Btn primary icon="plus" disabled={!name.trim()} onClick={add}>New group</Btn></div>}
    <Table head={['Group', 'Documents', 'Tab', 'From']} min={640}>
      {list.map(c => <tr key={c.id} className="click" onClick={() => nav('/collections/' + c.id)}>
        <td><b>{c.name}</b>{c.description && <Sub>{c.description}</Sub>}</td>
        <td>{counts[c.id] ?? 0}</td>
        <td>{c.pinned ? <Pill tone="purple">In the sidebar</Pill> : <span className="muted">—</span>}</td>
        <td className="muted">{c.source === 'suggestion' ? 'Suggested by the portal' : 'Made by hand'}</td>
      </tr>)}
    </Table>
    {list.length === 0 && <Empty>No groups yet.</Empty>}
  </Card>
}

export function CollectionView({ canAct, isAdmin }: { canAct: boolean; isAdmin: boolean }) {
  const { id } = useParams()
  const nav = useNavigate()
  const [c, setC] = useState<Row | null>(null)
  const [docs, setDocs] = useState<Row[]>([])
  const [edit, setEdit] = useState(false)
  const [lq, setLq] = useState('')
  const [found, setFound] = useState<Row[]>([])
  const [err, setErr] = useState('')
  const load = async () => {
    const { data } = await supabase.from('collections').select('*').eq('id', id).single(); setC(data ?? null)
    const { data: it } = await supabase.from('collection_items').select('document_id, documents(id, title, ref_no, doc_date, category, status, issued_by, file_path, drive_file_id, drive_url, impact_at)').eq('collection_id', id)
    setDocs(((it ?? []).map((x: Row) => x.documents).filter(Boolean) as Row[]).sort((a, b) => String(a.doc_date ?? '9999').localeCompare(String(b.doc_date ?? '9999'))))
  }
  useEffect(() => { load() }, [id])
  useEffect(() => {
    if (lq.trim().length < 3) { setFound([]); return }
    const t = setTimeout(() => supabase.rpc('search_documents', { q: lq.trim(), lim: 12, off: 0 }).then(({ data }) => setFound(((data as Row[]) ?? []).filter(d => !docs.some(x => x.id === d.id)))), 350)
    return () => clearTimeout(t)
  }, [lq, docs])
  const save = async (p: Row) => { const u = await supabase.from('collections').update(p).eq('id', id); if (u.error) setErr(u.error.message); else { collectionsChanged(); load() } }
  const addDoc = async (d: Row) => { const i = await supabase.from('collection_items').insert({ collection_id: Number(id), document_id: d.id }); if (i.error) setErr(i.error.message); else { setLq(''); load() } }
  const removeDoc = async (d: Row) => { const u = await supabase.from('collection_items').delete().eq('collection_id', id).eq('document_id', d.id); if (u.error) setErr(u.error.message); else load() }
  const drop = async () => { if (!confirm('Delete this group? The documents stay on the register.')) return; const u = await supabase.from('collections').delete().eq('id', id); if (!u.error) { collectionsChanged(); nav('/collections') } }
  if (!c) return <Card><Empty>Loading…</Empty></Card>
  const years = [...new Set(docs.map(d => d.doc_date?.slice(0, 4)).filter(Boolean))]
  return <>
    <Card><CardHead title={c.name} />
      {edit ? <div className="form">
        <div className="full"><label htmlFor="cv-n">Name</label><input id="cv-n" value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></div>
        <div className="full"><label htmlFor="cv-d">What it holds</label><textarea id="cv-d" rows={2} value={c.description ?? ''} onChange={e => setC({ ...c, description: e.target.value })} /></div>
        <div className="full actions" style={{ marginTop: 0 }}><span style={{ flex: 1 }} /><Btn onClick={() => { setEdit(false); load() }}>Cancel</Btn><Btn primary onClick={() => { save({ name: c.name, description: c.description || null }); setEdit(false) }}>Save</Btn></div>
      </div> : <>
        {c.description && <p style={{ marginTop: 0, lineHeight: 1.6 }}>{c.description}</p>}
        <Sub>{docs.length} document{docs.length === 1 ? '' : 's'}{years.length ? ` · ${years[0]}${years.length > 1 ? '–' + years[years.length - 1] : ''}` : ''} · {c.pinned ? 'shown as a tab in the sidebar' : 'not in the sidebar'}</Sub>
        {canAct && <div className="actions" style={{ marginTop: 10 }}>
          <Btn onClick={() => setEdit(true)}>Rename</Btn>
          <Btn onClick={() => save({ pinned: !c.pinned })}>{c.pinned ? 'Take off the sidebar' : 'Show as a tab in the sidebar'}</Btn>
          {isAdmin && <button type="button" className="btn danger" onClick={drop}>Delete group</button>}
          <span style={{ flex: 1 }} /><Link to="/collections">All groups</Link>
        </div>}
      </>}
      {err && <div className="msg err">{err}</div>}
    </Card>
    <Card><CardHead title="Documents" />
      {canAct && <div style={{ marginBottom: 12 }}><input aria-label="Add a document" value={lq} onChange={e => setLq(e.target.value)} placeholder="Add a document: type its subject, reference or words from it" />
        {found.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{found.map(d => <li key={d.id} style={{ padding: '3px 0' }}><button type="button" className="linkbtn" onClick={() => addDoc(d)}>+ {d.title}</button>{d.ref_no ? <> · <Mono>{d.ref_no}</Mono></> : null}{d.doc_date ? ' · ' + fmtDate(d.doc_date) : ''}</li>)}</ul>}</div>}
      <Table head={['Date', 'Document', 'Type / status', 'File', '']} min={760}>
        {docs.map(d => <tr key={d.id}>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(d.doc_date)}</td>
          <td><Link to={'/doc/' + d.id}><b>{d.title}</b></Link>{d.ref_no && <Sub><Mono>{d.ref_no}</Mono></Sub>}{d.issued_by && <Sub>{d.issued_by}</Sub>}</td>
          <td><Pill tone={catTone(d.category)}>{d.category ?? '—'}</Pill> <Pill>{d.status ?? '—'}</Pill></td>
          <td>{(d.file_path || d.drive_file_id || d.drive_url) ? <button type="button" className="linkbtn" onClick={() => viewDoc(d)}>View</button> : <span className="muted">—</span>}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{canAct && <button type="button" className="linkbtn" onClick={() => removeDoc(d)}>Take out</button>}</td>
        </tr>)}
      </Table>
      {docs.length === 0 && <Empty>No documents in this group yet.</Empty>}
    </Card>
  </>
}
