import { useState } from 'react'
import { useRegister, type Perms } from '../useRegister'
import { Card, CardHead, Btn, Chip, Pill, Sub, Table, Empty } from '../ui'
import { fmtDate, iso, daysBetween } from '../util'

const TONE: Record<string, string> = { Examination: 'red', Holiday: 'green', Religious: 'green', Meeting: 'blue', Registration: 'amber', Academic: 'grey' }
const wk = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' })
const month = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export default function Calendars({ perms }: { perms: Perms }) {
  const { rows, open, add, modal } = useRegister('key_dates', perms)
  const [cal, setCal] = useState<string | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [past, setPast] = useState(false)
  const today = iso(new Date())
  const cals = [...new Set(rows.map(r => r.calendar).filter(Boolean))]
  const kinds = [...new Set(rows.map(r => r.kind).filter(Boolean))]
  const list = rows.filter(r => (!cal || r.calendar === cal) && (!kind || r.kind === kind) && (past || (r.date_to ?? r.date_from) >= today))
  const now = rows.filter(r => r.date_from <= today && (r.date_to ?? r.date_from) >= today)
  const next = rows.filter(r => r.date_from > today && daysBetween(today, r.date_from) <= 14)
  const months: [string, any[]][] = []
  list.forEach(r => { const m = month(r.date_from); const g = months.find(x => x[0] === m); g ? g[1].push(r) : months.push([m, [r]]) })

  return <>
    <Card><CardHead title="Now and the next two weeks" />
      {[...now, ...next].length ? <Table head={['Date', 'Event', 'Type']} min={640}>
        {[...now, ...next].map(r => <tr key={r.id} className="click" onClick={() => open(r)}>
          <td style={{ whiteSpace: 'nowrap' }}><b>{fmtDate(r.date_from)}</b>{r.date_to && <> – {fmtDate(r.date_to)}</>}<Sub>{r.date_from <= today ? 'In progress' : `In ${daysBetween(today, r.date_from)} days`}</Sub></td>
          <td>{r.title}</td><td><Pill tone={TONE[r.kind]}>{r.kind}</Pill></td></tr>)}
      </Table> : <Empty>Nothing in the next two weeks.</Empty>}
    </Card>
    <div className="toolbar">
      <Chip on={!cal} onClick={() => setCal(null)}>All calendars</Chip>
      {cals.map(c => <Chip key={c} on={cal === c} onClick={() => setCal(c)}>{c}</Chip>)}
      <span style={{ width: 12 }} />
      <Chip on={!kind} onClick={() => setKind(null)}>All types</Chip>
      {kinds.map(k => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{k}</Chip>)}
      <span style={{ width: 12 }} />
      <Chip on={past} onClick={() => setPast(!past)}>Show past dates</Chip>
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ calendar: cal ?? undefined })}>Add date</Btn>}</div>
    </div>
    {months.map(([m, rs]) => <Card key={m}><CardHead title={m} />
      <Table head={['Date', 'Event', 'Type', 'Calendar']} min={760}>
        {rs.map(r => <tr key={r.id} className="click" onClick={() => open(r)} style={(r.date_to ?? r.date_from) < today ? { opacity: .55 } : undefined}>
          <td style={{ whiteSpace: 'nowrap', width: 210 }}><b>{wk(r.date_from)}, {fmtDate(r.date_from)}</b>{r.date_to && <Sub>to {wk(r.date_to)}, {fmtDate(r.date_to)}</Sub>}</td>
          <td>{r.title}</td>
          <td style={{ width: 130 }}><Pill tone={TONE[r.kind]}>{r.kind ?? '—'}</Pill></td>
          <td style={{ fontSize: 12.5, width: 220 }} className="muted">{r.calendar}</td>
        </tr>)}
      </Table>
    </Card>)}
    {!months.length && <Card><Empty>No dates for this filter.</Empty></Card>}
    <p className="foot">Fall 2026 dates are from the Academic Calendar Fall 2026 (V3) circulated by the Controller of Examinations on 25 September 2026. Islamic dates are subject to the appearance of the moon.</p>
    {modal}
  </>
}
