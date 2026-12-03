import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Sub, Table, Chip, ListRow, Empty } from '../ui'
import { fmtDate, iso, daysBetween } from '../util'

export default function Meetings({ perms }: { perms: Perms }) {
  const nav = useNavigate()
  const { rows, add, modal } = useRegister('meetings', perms)
  const open = (m: Row) => nav('/meetings/' + m.id)
  const [coms, setComs] = useState<Row[]>([])
  const [f, setF] = useState('All')
  useEffect(() => { supabase.from('committees').select('code,name').then(({ data }) => setComs(data ?? [])) }, [])
  const today = iso(new Date())
  const name = (c: string) => coms.find(x => x.code === c)?.name ?? c
  const list = rows.filter(r => f === 'All' || r.committee_code === f)
  const upcoming = list.filter(r => !r.meeting_date || r.meeting_date >= today).sort((a, b) => (a.meeting_date ?? '9').localeCompare(b.meeting_date ?? '9'))
  const past = list.filter(r => r.meeting_date && r.meeting_date < today).sort((a, b) => b.meeting_date.localeCompare(a.meeting_date))
  const codes = ['All', ...new Set(rows.map(r => r.committee_code).filter(Boolean))]

  return <>
    <div className="toolbar">
      {codes.map(c => <Chip key={c} on={f === c} onClick={() => setF(c)}>{c === 'All' ? 'All meetings' : c}</Chip>)}
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ status: 'Proposed', committee_code: f !== 'All' ? f : undefined })}>Add meeting</Btn>}</div>
    </div>
    <div className="row">
      <div className="col-side" style={{ flex: '1 1 380px' }}>
        <Card><CardHead title="Upcoming" />
          {upcoming.length === 0 && <Empty>Nothing scheduled.</Empty>}
          {upcoming.map(m => { const d = m.meeting_date ? daysBetween(today, m.meeting_date) : null
            return <ListRow key={m.id} date={m.meeting_date} title={`${m.meeting_no ?? ''} · ${name(m.committee_code)}`} meta={[m.meeting_time, m.venue].filter(Boolean).join(' · ') || 'Time and venue to be notified'}
              status={m.status === 'Proposed' ? 'Proposed' : d === null ? m.status : d === 0 ? 'Today' : `In ${d} days`} tone={m.status === 'Proposed' ? 'amber' : 'blue'} onClick={() => open(m)} /> })}
        </Card>
      </div>
      <div className="col-main">
        <Card><CardHead title="Held" />
          <Table head={['Meeting', 'Body', 'Date', 'Minutes', 'Status']} min={640}>
            {past.map(m => <tr key={m.id} className="click" onClick={() => open(m)}>
              <td><b>{m.meeting_no}</b><Sub>{[m.meeting_time, m.venue].filter(Boolean).join(' · ')}</Sub></td>
              <td><Link to={'/committees/' + m.committee_code} onClick={e => e.stopPropagation()}>{name(m.committee_code)}</Link></td>
              <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(m.meeting_date)}</td>
              <td>{m.minutes_url ? <a href={m.minutes_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Open</a> : <Pill tone="amber">Pending</Pill>}</td>
              <td><Pill>{m.status ?? '—'}</Pill></td>
            </tr>)}
          </Table>
          {past.length === 0 && <Empty>No meetings held yet.</Empty>}
        </Card>
      </div>
    </div>
    {modal}
  </>
}
