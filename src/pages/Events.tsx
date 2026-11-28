import { useState } from 'react'
import { useRegister, type Perms } from '../useRegister'
import { Card, CardHead, Btn, Pill, Sub, Table, Chip, ListRow, Empty } from '../ui'
import { fmtDate, iso } from '../util'

export default function Events({ perms }: { perms: Perms }) {
  const { rows, open, add, modal } = useRegister('events', perms)
  const [k, setK] = useState('All')
  const today = iso(new Date())
  const kinds = ['All', ...new Set(rows.map(r => r.kind).filter(Boolean))]
  const list = rows.filter(r => k === 'All' || r.kind === k)
  const ahead = list.filter(r => (r.end_date ?? r.start_date ?? '') >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const past = list.filter(r => (r.end_date ?? r.start_date ?? '') < today)

  return <>
    <div className="toolbar">
      {kinds.map(x => <Chip key={x} on={k === x} onClick={() => setK(x)}>{x === 'All' ? 'All events' : x}</Chip>)}
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ kind: k !== 'All' ? k : undefined })}>Add event</Btn>}</div>
    </div>
    <div className="row">
      <div className="col-side" style={{ flex: '1 1 360px' }}><Card><CardHead title="Coming up" />
        {ahead.length === 0 && <Empty>Nothing coming up.</Empty>}
        {ahead.map(e => <ListRow key={e.id} date={e.start_date} title={e.title} meta={e.venue} status={e.kind} tone="blue" onClick={() => open(e)} />)}
      </Card></div>
      <div className="col-main"><Card><CardHead title="Held" />
        <Table head={['Event', 'Date', 'Organiser', 'Partner', 'Type']} min={760}>
          {past.map(e => <tr key={e.id} className="click" onClick={() => open(e)}>
            <td><b>{e.title}</b><Sub>{[e.venue, e.notes].filter(Boolean).join(' · ')}</Sub></td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(e.start_date)}{e.end_date && e.end_date !== e.start_date && <Sub>to {fmtDate(e.end_date)}</Sub>}</td>
            <td>{e.organiser}</td><td>{e.partner ?? '—'}</td><td><Pill tone="blue">{e.kind ?? '—'}</Pill></td>
          </tr>)}
        </Table>
        {past.length === 0 && <Empty>No events held yet.</Empty>}
      </Card></div>
    </div>
    {modal}
  </>
}
