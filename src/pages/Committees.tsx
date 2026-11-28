import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Stat, Empty } from '../ui'
import { fmtDate, iso } from '../util'

export default function Committees({ perms }: { perms: Perms }) {
  const { rows, add, modal } = useRegister('committees', perms)
  const [meetings, setMeetings] = useState<Row[]>([])
  useEffect(() => { supabase.from('meetings').select('*').order('meeting_date').then(({ data }) => setMeetings(data ?? [])) }, [])
  const today = iso(new Date())
  const of = (code: string) => meetings.filter(m => m.committee_code === code)
  const nextOf = (code: string) => of(code).find(m => m.meeting_date && m.meeting_date >= today)
  const lastOf = (code: string) => of(code).filter(m => m.meeting_date && m.meeting_date < today).pop()
  const in14 = iso(new Date(Date.now() + 14 * 864e5))
  const soon = meetings.filter(m => m.meeting_date && m.meeting_date >= today && m.meeting_date <= in14)
  const minutesPending = meetings.filter(m => m.status === 'Held' && !m.minutes_url)

  return <>
    <div className="toolbar"><span className="muted" style={{ fontSize: 14 }}>Each committee keeps its own members, meetings and numbering.</span>
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ status: 'Active' })}>Register a committee</Btn>}</div></div>
    <div className="stats">
      <Stat label="Active committees" value={rows.filter(r => r.status === 'Active').length} note={`${rows.length} on the register`} icon="users" />
      <Stat label="Meetings in next 14 days" value={soon.length} note={soon[0] ? `Next ${soon[0].meeting_no}, ${fmtDate(soon[0].meeting_date)}` : 'None scheduled'} icon="cal" />
      <Stat label="Minutes pending" value={minutesPending.length} note="Held, minutes not yet linked" icon="docs" />
      <Stat label="Meetings on record" value={meetings.length} note="All committees" icon="check" />
    </div>
    <Card><CardHead title="Committee register" />
      <Table head={['Committee', 'Constituting notification', 'Convener / Chair', 'Meetings', 'Status']} min={900}>
        {rows.map(r => { const n = nextOf(r.code), l = lastOf(r.code); return <tr key={r.id}>
          <td><Link to={'/committees/' + encodeURIComponent(r.code)} style={{ fontWeight: 700, textDecoration: 'none', color: 'var(--ink)' }}>{r.name}</Link><Sub>Code {r.code}{r.constituted_on ? ' · constituted ' + fmtDate(r.constituted_on) : ''}</Sub></td>
          <td style={{ maxWidth: 230 }}>{r.notification_ref ? <Mono>{r.notification_ref}</Mono> : '—'}</td>
          <td>{r.chair ?? '—'}{r.secretary && <Sub>Secretary: {r.secretary}</Sub>}</td>
          <td>{n ? <>Next: {n.meeting_no}<Sub>{fmtDate(n.meeting_date)} · {n.status}</Sub></> : l ? <>Last: {l.meeting_no}<Sub>{fmtDate(l.meeting_date)}</Sub></> : <span className="muted">None yet</span>}</td>
          <td><Pill>{r.status ?? '—'}</Pill></td>
        </tr> })}
      </Table>
      {rows.length === 0 && <Empty>No committees yet.</Empty>}
    </Card>
    <Card><CardHead title="How each committee is kept separate" />
      <div className="split">
        <div><strong>Own workspace</strong><br />Notification, members, meetings and minutes of one committee, on one page.</div>
        <div><strong>Own numbering</strong><br />Meetings run 1st, 2nd, 3rd for each committee, with the code: AI-SC/M-01.</div>
        <div><strong>Own Drive folder</strong><br /><span className="mono" style={{ fontSize: 12 }}>Records/Committees/&lt;code&gt;/&lt;year&gt;/</span></div>
        <div><strong>Restricted bodies</strong><br />Inquiry and disciplinary committees show only their constitution here; proceedings stay off the portal.</div>
      </div>
    </Card>
    {modal}
  </>
}
