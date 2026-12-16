import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, KV, ListRow, Empty, Sub } from '../ui'
import { Icon } from '../icons'
import { fmtDate, iso } from '../util'
import { openFile } from '../files'

export default function Committee({ perms }: { perms: Perms }) {
  const code = decodeURIComponent(useParams().code ?? '')
  const nav = useNavigate()
  const com = useRegister('committees', perms)
  const meet = useRegister('meetings', perms)
  const [doc, setDoc] = useState<Row | null>(null)
  const [rel, setRel] = useState<Row[]>([])
  const c = com.rows.find(r => r.code === code)
  const ms = meet.rows.filter(m => m.committee_code === code).sort((a, b) => (a.meeting_date ?? '9').localeCompare(b.meeting_date ?? '9'))
  const today = iso(new Date())

  useEffect(() => {
    if (c?.notification_ref) supabase.from('documents').select('*').eq('ref_no', c.notification_ref).maybeSingle().then(({ data }) => setDoc(data))
  }, [c?.notification_ref])
  useEffect(() => { if (code) supabase.from('documents').select('id, ref_no, title, doc_date, category, file_path, drive_url').ilike('link_ref', code).order('doc_date', { ascending: false }).then(({ data }) => setRel(data ?? [])) }, [code])

  if (com.loaded && !c) return <Card><p style={{ margin: 0 }}>No committee with code {code}. <Link to="/committees">Back to committees</Link></p></Card>
  if (!c) return null
  const nextNo = `${code}/M-${String(ms.length + 1).padStart(2, '0')}`
  const ml: Row[] = c.members_list ?? []
  const members = ml.length ? ml.map(x => `${x.name}, ${x.role}${x.capacity && !/member/i.test(x.capacity) ? ' (' + x.capacity + ')' : ''}`) : (c.members ?? '').split(/;\s*|\n/).filter(Boolean)

  return <>
    <div className="crumb"><Link to="/committees">Committees</Link><span>/</span><b>{c.name}</b></div>
    <div className="hero">
      <div className="hero-n"><b style={{ fontSize: 18 }}>{code}</b><span>code</span></div>
      <div className="hero-t"><small>Committee workspace</small><b>{c.name}</b><span>{c.constituted_on ? 'Constituted ' + fmtDate(c.constituted_on) : ''}{c.notification_ref ? ' · ' + c.notification_ref : ''}</span></div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {perms.canWrite && <button type="button" className="btn" onClick={async () => { const { data, error } = await supabase.from('meetings').insert({ committee_code: code, meeting_no: nextNo, status: 'Proposed', agenda: [{ title: `Any other matter, with the permission of the ${/president/i.test(c.chair ?? '') ? 'Chair' : 'Convener'}` }] }).select('id').single(); if (!error && data) nav('/meetings/' + data.id) }}><Icon n="plus" s={17} />Schedule {nextNo}</button>}
        <button type="button" className="btn" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.35)' }} onClick={() => com.open(c)}>{perms.canWrite ? 'Edit details' : 'Details'}</button>
      </div>
    </div>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title="Meetings" />
          {ms.length === 0 && <Empty>No meetings recorded yet.</Empty>}
          {ms.map(m => <ListRow key={m.id} date={m.meeting_date} title={m.meeting_no}
            meta={[m.meeting_time, m.venue, m.notes].filter(Boolean).join(' · ') || 'Time and venue to be notified'}
            status={m.status === 'Held' && !m.minutes_url ? 'Held · minutes pending' : m.meeting_date && m.meeting_date >= today && m.status !== 'Proposed' ? 'Upcoming' : m.status}
            tone={m.status === 'Held' && !m.minutes_url ? 'amber' : undefined} onClick={() => nav('/meetings/' + m.id)} />)}
          <p className="foot">Open a meeting to set its agenda, print the notice, keep attendance and minutes, and record the signed minutes.</p>
        </Card>
        <Card><CardHead title="Constituting notification" />
          {doc ? <div className="doccell"><Icon n="file" /><div><b>{doc.title}</b><Sub>{fmtDate(doc.doc_date)} · {doc.issued_by ?? ''}</Sub><div style={{ marginTop: 6, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}><Mono>{doc.ref_no}</Mono><Pill>{doc.status}</Pill>{doc.file_path && <button type="button" className="linkbtn" onClick={() => openFile(doc.file_path)}>View file</button>}{doc.drive_url && <a href={doc.drive_url} target="_blank" rel="noreferrer">Open on Drive</a>}<Link to={'/register?open=' + doc.id}>Details and QR</Link></div></div></div>
            : <Empty>{c.notification_ref ? `${c.notification_ref} is not on the file register yet.` : 'No notification reference recorded.'}</Empty>}
        </Card>
        <Card><CardHead title="Related documents" />
          {rel.length ? rel.map(d => <div key={d.id} className="doccell" style={{ marginBottom: 10 }}><Icon n="file" /><div><b>{d.title}</b><Sub>{fmtDate(d.doc_date)} · {d.category ?? ''}{d.ref_no ? ' · ' + d.ref_no : ''}</Sub>
            <div style={{ marginTop: 4, display: 'flex', gap: 12, flexWrap: 'wrap' }}>{d.file_path ? <button type="button" className="linkbtn" onClick={() => openFile(d.file_path)}>View file</button> : d.drive_url ? <a href={d.drive_url} target="_blank" rel="noreferrer">View file</a> : null}{d.drive_url && <a href={d.drive_url} target="_blank" rel="noreferrer">Open on Drive</a>}<Link to={'/register?open=' + d.id}>Details</Link></div></div></div>)
            : <Empty>Documents uploaded with “Related to: Governance” and this committee’s code ({code}) appear here.</Empty>}
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="Composition" />
          <KV k="Convener / Chair">{c.chair ?? '—'}</KV>
          <KV k="Secretary">{c.secretary ?? '—'}</KV>
          <KV k="Members">{members.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{members.map((m: string, i: number) => <li key={i}>{m}</li>)}</ul> : <span className="muted">As per the notification</span>}</KV>
          <KV k="Status"><Pill>{c.status ?? '—'}</Pill></KV>
          {c.notes && <KV k="Notes">{c.notes}</KV>}
        </Card>
      </aside>
    </div>
    {com.modal}{meet.modal}
  </>
}
