import { useState } from 'react'
import { useRegister, type Perms } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Chip, Timeline, Empty } from '../ui'
import { fmtDate, iso, daysBetween, statusTone } from '../util'

export default function Accreditation({ perms }: { perms: Perms }) {
  const { rows, open, add, modal } = useRegister('accreditation', perms)
  const bodies = [...new Set(rows.map(r => r.body))]
  const [body, setBody] = useState<string | null>(null)
  const today = iso(new Date())
  const b = body ?? bodies[0] ?? null
  const of = rows.filter(r => r.body === b).sort((x, y) => (y.visit_date ?? y.letter_date ?? '').localeCompare(x.visit_date ?? x.letter_date ?? ''))

  const nextVisit = rows.filter(r => r.visit_date && r.visit_date >= today).sort((x, y) => x.visit_date.localeCompare(y.visit_date))[0]
  const awaited = rows.filter(r => /awaited|visit held/i.test(r.status ?? '')).sort((x, y) => (y.visit_date ?? '').localeCompare(x.visit_date ?? ''))[0]
  const hero = nextVisit ?? awaited
  const d = hero?.visit_date ? daysBetween(today, hero.visit_date) : null

  const journal = [...of].filter(r => r.visit_date || r.letter_date)
    .sort((x, y) => (x.visit_date ?? x.letter_date).localeCompare(y.visit_date ?? y.letter_date))
    .map(r => ({ date: fmtDate(r.visit_date ?? r.letter_date), title: `${r.program} · ${r.decision ?? ''}`, text: [r.letter_date && r.visit_date ? 'Letter of ' + fmtDate(r.letter_date) : '', r.conditions].filter(Boolean).join('. '), label: r.visit_date && r.visit_date >= today ? 'Planned' : r.status ?? 'Visit', tone: r.visit_date && r.visit_date >= today ? 'red' : statusTone(r.status) }))

  return <>
    {hero && <div className="hero">
      <div className="hero-n">{d !== null && d >= 0 ? <><b>{d}</b><span>{d === 1 ? 'day' : 'days'}</span></> : <><b style={{ fontSize: 22 }}>…</b><span>awaited</span></>}</div>
      <div className="hero-t"><small>{nextVisit ? 'Upcoming visit' : 'Outcome awaited'}</small><b>{hero.body} · {hero.program}</b><span>{hero.decision}{hero.visit_date ? ' · ' + fmtDate(hero.visit_date) : ''}{hero.conditions ? ' · ' + hero.conditions : ''}</span></div>
      <button type="button" className="btn" onClick={() => open(hero)}>{perms.canWrite ? 'Record outcome' : 'Details'}</button>
    </div>}
    <Card><CardHead title="Accreditation summary" />
      <Table head={['Body', 'Programs on record', 'Latest status', 'Last visit', 'Next visit']} min={760}>
        {bodies.map(x => { const rs = rows.filter(r => r.body === x); const vs = rs.filter(r => r.visit_date).sort((p, q) => q.visit_date.localeCompare(p.visit_date)); const last = vs.find(r => r.visit_date < today), next = [...vs].reverse().find(r => r.visit_date >= today)
          return <tr key={x} className="click" onClick={() => setBody(x)}><td><b>{x}</b></td><td>{[...new Set(rs.map(r => r.program))].length} entries<Sub>{[...new Set(rs.map(r => r.program))].slice(0, 3).join(' · ')}</Sub></td><td>{vs[0] ? <><Pill>{vs[0].status}</Pill><Sub>{vs[0].program}</Sub></> : '—'}</td><td>{last ? fmtDate(last.visit_date) : '—'}</td><td>{next ? <b>{fmtDate(next.visit_date)}</b> : '—'}</td></tr> })}
      </Table>
      {rows.length === 0 && <Empty>No accreditation entries yet.</Empty>}
      <p className="foot">NBEAC, PEC, NACTE and Sindh HEC/CIEC rows will appear here once their letters are entered.</p>
    </Card>
    <div className="toolbar">
      {bodies.map(x => <Chip key={x} on={b === x} onClick={() => setBody(x)}>{x}</Chip>)}
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ body: b ?? undefined })}>Add letter or visit</Btn>}</div>
    </div>
    {b && <>
      <Card><CardHead title={`${b} record`} />
        <Table head={['Program', 'Decision', 'Letter', 'Intake allowed', 'Conditions and next step']} min={980}>
          {of.map(r => <tr key={r.id} className="click" onClick={() => open(r)}>
            <td style={{ minWidth: 180 }}><b>{r.program}</b>{r.visit_date && <Sub>Visit {fmtDate(r.visit_date)}</Sub>}</td>
            <td style={{ minWidth: 170 }}><Pill>{r.status ?? '—'}</Pill><Sub>{r.decision}</Sub></td>
            <td style={{ maxWidth: 220 }}>{r.letter_ref && r.letter_ref !== '—' ? <Mono>{r.letter_ref}</Mono> : <span className="muted">—</span>}{r.letter_date && <Sub>{fmtDate(r.letter_date)}</Sub>}</td>
            <td>{r.intake ?? '—'}</td>
            <td style={{ fontSize: 13, lineHeight: 1.5 }}>{r.conditions}</td>
          </tr>)}
        </Table>
      </Card>
      <Card><CardHead title={`Journal · ${b}`} />{journal.length ? <Timeline items={journal} /> : <Empty>No dated entries.</Empty>}</Card>
    </>}
    {modal}
  </>
}
