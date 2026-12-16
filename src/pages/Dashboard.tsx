import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { fmtDate, iso, daysBetween } from '../util'
import { Card, CardHead, Stat, QuickAction, Table, Pill, Sub, Mono, ListRow, Note, Empty } from '../ui'
import { Icon } from '../icons'
import type { Perms, Row } from '../useRegister'
import { termState } from './Appointments'

export default function Dashboard({ perms }: { perms: Perms }) {
  const nav = useNavigate()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [docs, setDocs] = useState<Row[]>([])
  const [meetings, setMeetings] = useState<Row[]>([])
  const [events, setEvents] = useState<Row[]>([])
  const [acc, setAcc] = useState<Row[]>([])
  const [mous, setMous] = useState<Row[]>([])
  const [coms, setComs] = useState<Row[]>([])
  const [apps, setApps] = useState<Row[]>([])
  const [pending, setPending] = useState<Row[]>([])
  const today = iso(new Date())

  useEffect(() => {
    const t = ['documents', 'policies', 'committees', 'mous']
    Promise.all(t.map(x => supabase.from(x).select('*', { count: 'exact', head: true }))).then(r => {
      const c: Record<string, number> = {}; r.forEach((x, i) => c[t[i]] = x.count ?? 0); setCounts(c)
    })
    supabase.from('documents').select('*').order('doc_date', { ascending: false, nullsFirst: false }).limit(6).then(({ data }) => setDocs(data ?? []))
    supabase.from('meetings').select('*').order('meeting_date').then(({ data }) => setMeetings(data ?? []))
    supabase.from('events').select('*').order('start_date').then(({ data }) => setEvents(data ?? []))
    supabase.from('accreditation').select('*').order('visit_date', { ascending: false, nullsFirst: false }).then(({ data }) => setAcc(data ?? []))
    supabase.from('mous').select('*').then(({ data }) => setMous(data ?? []))
    supabase.from('committees').select('code,name').then(({ data }) => setComs(data ?? []))
    supabase.from('appointments').select('*').then(({ data }) => setApps(data ?? []))
    supabase.from('doc_actions').select('document_id, severity, documents(title, ref_no)').eq('status', 'proposed').then(({ data }) => setPending(data ?? []))
  }, [])

  const comName = (c: string) => coms.find(x => x.code === c)?.name ?? c
  const ahead = (d?: string | null) => d && d >= today
  const upcoming = [
    ...meetings.filter(m => ahead(m.meeting_date)).map(m => ({ date: m.meeting_date, title: m.meeting_no ?? m.committee_code, meta: [comName(m.committee_code), m.meeting_time, m.venue].filter(Boolean).join(' · '), status: m.status, to: '/meetings/' + m.id })),
    ...events.filter(e => ahead(e.end_date ?? e.start_date)).map(e => ({ date: e.start_date, title: e.title, meta: e.venue ?? '', status: e.kind, to: '/events' })),
    ...acc.filter(a => ahead(a.visit_date)).map(a => ({ date: a.visit_date, title: `${a.body} visit · ${a.program}`, meta: a.decision ?? '', status: 'Visit', to: '/accreditation' })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)
  const recentHeld = meetings.filter(m => m.meeting_date && m.meeting_date < today && m.status === 'Held' && !m.minutes_url)

  const in90 = iso(new Date(Date.now() + 90 * 864e5))
  const mouExpired = mous.filter(m => m.valid_until && m.valid_until < today)
  const mouSoon = mous.filter(m => m.valid_until && m.valid_until >= today && m.valid_until <= in90)
  const mouUnknown = mous.filter(m => !m.valid_until)
  const awaited = acc.filter(a => /awaited|visit held/i.test(a.status ?? ''))
  const nextUp = upcoming[0]
  const terms = apps.map(r => ({ r, s: termState(r, today) })).filter(x => x.s.days !== null && x.s.days <= 90).sort((a, b) => (a.s.days ?? 0) - (b.s.days ?? 0))
  const pendingDocs = Object.values(pending.reduce((m: Record<number, Row>, a) => { const k = a.document_id; m[k] = m[k] ?? { id: k, title: a.documents?.title, ref: a.documents?.ref_no, n: 0, clash: 0 }; m[k].n++; if (a.severity === 'clash') m[k].clash++; return m }, {}))

  return <>
    <div className="qas">
      {perms.canWrite
        ? <QuickAction label="Add a document" desc="Enter a letter or notification on the register" icon="plus" to="/register?new=1" />
        : <QuickAction label="Browse documents" desc="Letters, notifications and minutes" icon="docs" to="/documents" />}
      <QuickAction label="Issue reference no." desc="Look up the last number in the series" icon="hash" to="/register" />
      <QuickAction label="QR verification" desc="Open a document on the register for its QR" icon="qr" to="/register" />
      <QuickAction label="Search the records" desc="By title, reference or office" icon="search" to="/documents" />
    </div>
    <div className="stats">
      <Stat label="Documents on register" value={counts.documents ?? '–'} note="Letters, notifications, incoming" icon="docs" to="/documents" />
      <Stat label="Coming up" value={upcoming.length} note={nextUp ? 'Next: ' + fmtDate(nextUp.date) : 'Nothing scheduled'} icon="cal" to="/meetings" />
      <Stat label="Active committees" value={counts.committees ?? '–'} note="With their own meeting numbering" icon="users" to="/committees" />
      <Stat label="MoUs on record" value={counts.mous ?? '–'} note={mouExpired.length ? `${mouExpired.length} expired, renewal pending` : 'All within term'} icon="link" to="/mous" />
    </div>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title="Recent documents" action="All documents" to="/documents" />
          <Table head={['Document', 'Reference', 'Type']} min={560}>
            {docs.map(d => <tr key={d.id} className="click" onClick={() => nav('/register?open=' + d.id)}>
              <td><div className="doccell"><Icon n="file" /><div><b>{d.title}</b><Sub>{[fmtDate(d.doc_date), d.status].filter(Boolean).join(' · ')}</Sub></div></div></td>
              <td>{d.ref_no ? <Mono>{d.ref_no}</Mono> : <span className="muted">No reference yet</span>}</td>
              <td><Pill tone={catTone(d.category)}>{d.category ?? '—'}</Pill></td>
            </tr>)}
          </Table>
          {docs.length === 0 && <Empty>No documents yet.</Empty>}
        </Card>
        <Card><CardHead title="Accreditation · latest" action="Journal" to="/accreditation" />
          <Table head={['Body', 'Program', 'Decision', 'Status']} min={560}>
            {acc.slice(0, 4).map(a => <tr key={a.id}><td><b>{a.body}</b></td><td>{a.program}<Sub>{a.visit_date ? 'Visit ' + fmtDate(a.visit_date) : ''}</Sub></td><td>{a.decision}</td><td><Pill>{a.status}</Pill></td></tr>)}
          </Table>
        </Card>
      </div>
      <div className="col-side">
        <Card><CardHead title="Upcoming meetings and visits" action="Register" to="/meetings" />
          {upcoming.length === 0 && <Empty>Nothing scheduled ahead.</Empty>}
          {upcoming.map((u, i) => { const d = daysBetween(today, u.date); return <ListRow key={i} date={u.date} title={u.title} meta={u.meta} status={d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`} tone={d <= 7 ? 'red' : 'blue'} onClick={() => nav(u.to)} /> })}
        </Card>
        <Card><CardHead title="Needs attention" />
          <div className="notes">
            {terms.map(({ r, s: st }) => <Note key={'t' + r.id} tone={st.tone === 'red' ? 'red' : 'amber'} icon="clock" onClick={() => nav('/appointments')}><strong>{r.office}: {r.holder}</strong>. {st.days !== null && st.days < 0 ? `Term ended on ${fmtDate(r.end_date)}` : `Term ends ${fmtDate(r.end_date)} (${st.days} days)`}{r.end_basis === 'calculated' ? ', calculated' : ''}. Renewal or new appointment needed.</Note>)}
            {pendingDocs.slice(0, 5).map((d: Row) => <Note key={'p' + d.id} tone={d.clash ? 'red' : 'navy'} icon="docs" onClick={() => nav('/doc/' + d.id)}><strong>{d.n} proposed update{d.n === 1 ? '' : 's'}</strong>{d.clash ? ` (${d.clash} clash${d.clash === 1 ? '' : 'es'})` : ''} from {d.ref || d.title}. Review and apply.</Note>)}
            {mouExpired.map(m => <Note key={m.id} tone="red" icon="link" onClick={() => nav('/mous?open=' + m.id)}><strong>MoU with {short(m.partner)} expired</strong> on {fmtDate(m.valid_until)}. {m.status}.</Note>)}
            {mouSoon.map(m => <Note key={m.id} tone="amber" icon="clock" onClick={() => nav('/mous?open=' + m.id)}><strong>MoU with {short(m.partner)}</strong> ends {fmtDate(m.valid_until)}. Plan renewal.</Note>)}
            {recentHeld.map(m => <Note key={m.id} tone="navy" icon="docs" onClick={() => nav('/meetings/' + m.id)}><strong>Minutes of {m.meeting_no}</strong> (held {fmtDate(m.meeting_date)}) not yet linked.</Note>)}
            {awaited.map(a => <Note key={a.id} tone="amber" icon="award" onClick={() => nav('/accreditation')}><strong>{a.body} · {a.program}</strong>: {a.status.toLowerCase()} (visit {fmtDate(a.visit_date)}).</Note>)}
            {mouUnknown.length > 0 && <Note tone="grey" icon="link" onClick={() => nav('/mous')}><strong>{mouUnknown.length} MoUs</strong> have no end date on record. Check the signed copies.</Note>}
          </div>
        </Card>
        <p className="muted" style={{ margin: 0 }}>Signed copies stay on Google Drive. <Link to="/documents">Search the register</Link>.</p>
      </div>
    </div>
  </>
}
export function short(p: string) { const m = p.match(/\(([^)]+)\)/); return m ? m[1] : p }
export function catTone(c?: string | null) {
  const v = (c ?? '').toLowerCase()
  if (v.includes('notification')) return 'blue'
  if (v.includes('incoming')) return 'grey'
  if (v.includes('policy')) return 'green'
  if (v.includes('minutes') || v.includes('meeting')) return 'purple'
  if (v.includes('letter')) return 'amber'
  return 'grey'
}
