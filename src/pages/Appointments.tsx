import { Link } from 'react-router-dom'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Sub, Table, Empty } from '../ui'
import { fmtDate, iso, daysBetween } from '../util'

// Office holders and their terms. A term with an end date gets a countdown; 90/30/7 days drive the Dashboard alerts.
export function termState(r: Row, today = iso(new Date())): { label: string; tone: string; days: number | null } {
  if (/ended/i.test(r.status ?? '')) return { label: 'Ended', tone: 'grey', days: null }
  if (!r.end_date) return { label: r.end_basis === 'open' ? 'No fixed term' : 'End date not on record', tone: 'grey', days: null }
  const d = daysBetween(today, r.end_date)
  if (d < 0) return { label: `Term ended ${-d} day${d === -1 ? '' : 's'} ago`, tone: 'red', days: d }
  if (d <= 30) return { label: `Ends in ${d} day${d === 1 ? '' : 's'}`, tone: 'red', days: d }
  if (d <= 90) return { label: `Ends in ${d} days`, tone: 'amber', days: d }
  return { label: `Ends in ${Math.round(d / 30)} months`, tone: 'green', days: d }
}

export default function Appointments({ perms }: { perms: Perms }) {
  const { rows, open, add, modal } = useRegister('appointments', perms)
  const current = rows.filter(r => !/ended/i.test(r.status ?? ''))
  const past = rows.filter(r => /ended/i.test(r.status ?? ''))
  const urgent = current.map(r => ({ r, s: termState(r) })).filter(x => x.s.days !== null && x.s.days <= 90).sort((a, b) => (a.s.days ?? 0) - (b.s.days ?? 0))[0]

  const table = (list: Row[]) => <Table head={['Office', 'Holder', 'Appointed by', 'Term', 'Status', 'Notification']} min={980}>
    {list.map(r => { const s = termState(r); return <tr key={r.id} className="click" onClick={() => open(r)}>
      <td><b>{r.office}</b>{r.authority && <Sub>{r.authority}</Sub>}</td>
      <td>{r.holder}</td>
      <td style={{ maxWidth: 200 }}>{r.appointed_by ?? '—'}</td>
      <td>{fmtDate(r.start_date) || '—'} to {r.end_date ? fmtDate(r.end_date) : '—'}<Sub>{r.term}{r.end_basis === 'calculated' ? ' · end date calculated from the term' : ''}</Sub></td>
      <td><Pill tone={s.tone}>{s.label}</Pill><Sub>{r.status}</Sub></td>
      <td onClick={e => e.stopPropagation()}>{r.document_id ? <Link to={'/doc/' + r.document_id}>Open</Link> : <span className="muted">—</span>}</td>
    </tr> })}
  </Table>

  return <>
    {urgent && <div className="hero">
      <div className="hero-n"><b>{Math.max(urgent.s.days ?? 0, 0)}</b><span>{urgent.s.days === 1 ? 'day' : 'days'}</span></div>
      <div className="hero-t"><small>Term ending soon</small><b>{urgent.r.office} · {urgent.r.holder}</b><span>Term ends {fmtDate(urgent.r.end_date)}{urgent.r.end_basis === 'calculated' ? ' (calculated)' : ''}. Renewal or a new appointment by {urgent.r.appointed_by ?? 'the appointing authority'} is needed.</span></div>
      <button type="button" className="btn" onClick={() => open(urgent.r)}>{perms.canWrite ? 'Update' : 'Details'}</button>
    </div>}
    <Card><CardHead title="Current office holders" action={perms.canWrite ? 'Add appointment' : undefined} onAction={() => add({ status: 'Current' })} />
      {current.length ? table(current) : <Empty>No appointments on record yet. They are also proposed automatically when an appointment notification is uploaded.</Empty>}
      <p className="foot">Alerts appear on the Dashboard 90, 30 and 7 days before a term ends.</p>
    </Card>
    {past.length > 0 && <Card><CardHead title="Earlier office holders" />{table(past)}</Card>}
    {perms.canWrite && current.length === 0 && <div className="toolbar"><div className="grow"><Btn icon="plus" primary onClick={() => add({ status: 'Current' })}>Add appointment</Btn></div></div>}
    {modal}
  </>
}
