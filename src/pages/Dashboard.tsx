import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { fmtDate, statusTone } from '../util'

type Row = Record<string, any>
export default function Dashboard() {
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [meetings, setMeetings] = useState<Row[]>([])
  const [docs, setDocs] = useState<Row[]>([])
  const [mous, setMous] = useState<Row[]>([])
  const [acc, setAcc] = useState<Row[]>([])
  const today = new Date().toISOString().slice(0, 10)

  useEffect(() => {
    const tables = ['documents', 'policies', 'committees', 'meetings', 'accreditation', 'mous', 'events']
    Promise.all(tables.map(t => supabase.from(t).select('*', { count: 'exact', head: true }))).then(r => {
      const c: Record<string, number> = {}; r.forEach((x, i) => c[tables[i]] = x.count ?? 0); setCounts(c)
    })
    supabase.from('meetings').select('*').order('meeting_date', { ascending: true }).then(({ data }) => setMeetings(data ?? []))
    supabase.from('documents').select('*').order('doc_date', { ascending: false }).limit(6).then(({ data }) => setDocs(data ?? []))
    supabase.from('mous').select('*').then(({ data }) => setMous(data ?? []))
    supabase.from('accreditation').select('*').order('visit_date', { ascending: false }).limit(5).then(({ data }) => setAcc(data ?? []))
  }, [])

  const upcoming = meetings.filter(m => m.meeting_date && m.meeting_date >= today)
  const in90 = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10)
  const mouAlerts = mous.filter(m => m.valid_until && m.valid_until <= in90)
  const stats: [string, string, string][] = [['documents', 'Documents on register', '/documents'], ['policies', 'Policies & manuals', '/policies'], ['committees', 'Committees', '/committees'], ['accreditation', 'Accreditation entries', '/accreditation'], ['mous', 'MoUs', '/mous'], ['events', 'Events', '/events']]

  return (
    <div className="page">
      <h1>Dashboard</h1><p className="sub">Registrar Secretariat · records at a glance</p>
      <div className="grid">{stats.map(([k, l, to]) => <Link key={k} to={to} style={{ textDecoration: 'none', color: 'inherit' }}><div className="stat"><div className="n">{counts[k] ?? '–'}</div><div className="l">{l}</div></div></Link>)}</div>
      <div className="two">
        <div className="card"><h3>Alerts</h3>
          {mouAlerts.length === 0 && upcoming.length === 0 && <p className="muted">Nothing due.</p>}
          {mouAlerts.map(m => <p key={m.id}><span className={'pill ' + (m.valid_until < today ? 'red' : 'amber')}>{m.valid_until < today ? 'MoU expired' : 'MoU expiring'}</span> {m.partner} · valid until {fmtDate(m.valid_until)}{m.status ? ' · ' + m.status : ''}</p>)}
          {upcoming.slice(0, 4).map(m => <p key={m.id}><span className="pill blue">Meeting</span> {m.meeting_no} · {fmtDate(m.meeting_date)} {m.meeting_time ?? ''} {m.venue ? '· ' + m.venue : ''}</p>)}
        </div>
        <div className="card"><h3>Latest on the file register</h3>
          <table><tbody>{docs.map(d => <tr key={d.id}><td style={{ width: 110 }}>{fmtDate(d.doc_date)}</td><td>{d.title}<div className="muted">{d.ref_no ?? 'no reference yet'}</div></td><td><span className={'pill ' + statusTone(d.status)}>{d.status}</span></td></tr>)}</tbody></table>
        </div>
      </div>
      <div className="card"><h3>Accreditation · recent</h3>
        <table><thead><tr><th>Body</th><th>Program</th><th>Decision</th><th>Visit</th><th>Status</th></tr></thead>
          <tbody>{acc.map(a => <tr key={a.id}><td>{a.body}</td><td>{a.program}</td><td>{a.decision}</td><td>{fmtDate(a.visit_date)}</td><td><span className={'pill ' + statusTone(a.status)}>{a.status}</span></td></tr>)}</tbody></table>
      </div>
    </div>
  )
}
