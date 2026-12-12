import { useEffect, useMemo, useState } from 'react'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Pill, Sub, Table, Stat, KV, Empty } from '../ui'
import { fmtDate } from '../util'

const statusTone = (s?: string) => /reported|enrolled|completed|passed|running|awarded$/i.test(s ?? '') ? 'green'
  : /pending|applied|scrutiny|eoi/i.test(s ?? '') ? 'amber' : /absent|failed|dropped|not awarded/i.test(s ?? '') ? 'red' : 'grey'

function csv(rows: Row[], prog: Row) {
  const cols = ['code', 'name', 'father_name', 'contact', 'cnic', 'status', 'nts_status', 'notes']
  const esc = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const cell = (r: Row, c: string) => (c === 'cnic' || c === 'contact') && r[c] ? '="' + r[c] + '"' : r[c]
  const body = [['S. No.', 'NSIS code', 'Name', 'Father name', 'Contact', 'CNIC', 'NSIS status', 'NTS status', 'Notes'],
    ...rows.map((r, i) => [i + 1, ...cols.map(c => cell(r, c))])].map(line => line.map(esc).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' }))
  a.download = `NAVTTC_${(prog.program + '_' + (prog.trade ?? '')).replace(/[^A-Za-z0-9]+/g, '_')}.csv`
  a.click()
}

export default function Navttc({ perms }: { perms: Perms }) {
  const P = useRegister('navttc_programs', perms)
  const C = useRegister('navttc_candidates', perms)
  const [selId, setSelId] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [st, setSt] = useState('')
  useEffect(() => { if (P.loaded && selId === null && P.rows.length) setSelId((P.rows.find(r => C.rows.some(c => c.program_id === r.id)) ?? P.rows[0]).id) }, [P.loaded, C.loaded])
  const sel = P.rows.find(r => r.id === selId)
  const count = (id: number) => C.rows.filter(c => c.program_id === id)
  const mine = sel ? count(sel.id) : []
  const statuses = [...new Set(mine.map(c => c.status).filter(Boolean))] as string[]
  const shown = useMemo(() => mine.filter(c => (!st || c.status === st) && (!q || [c.name, c.father_name, c.code, c.cnic, c.contact].join(' ').toLowerCase().includes(q.toLowerCase()))), [mine, q, st])
  const reported = C.rows.filter(c => /reported|enrolled/i.test(c.status ?? '')).length
  const campuses = [...new Set(P.rows.map(r => r.campus).filter(Boolean))]

  return <>
    <p className="foot" style={{ marginTop: 0 }}>Restricted page: visible only to the Administrator and the Assistant Registrar.</p>
    <div className="stats">
      <Stat label="Programs on record" value={P.rows.length} note={campuses.join(' · ') || '—'} icon="award" />
      <Stat label="Candidates on record" value={C.rows.length} note={`${P.rows.filter(r => count(r.id).length).length} program(s) with a candidate list`} icon="users" />
      <Stat label="Reported / enrolled" value={reported} note={sel?.awarded_seats ? `Awarded seats in selected program: ${sel.awarded_seats}` : 'Across all programs'} icon="check" />
    </div>

    <Card><CardHead title="Programs and trades" {...(perms.canWrite ? { action: 'Add program', onAction: () => P.add({ campus: 'North Nazimabad' }) } : {})} />
      <Table head={['Campus', 'Program / batch', 'Trade', 'Seats', 'Candidates', 'Status']} min={860}>
        {P.rows.map(r => <tr key={r.id} className={'click' + (sel?.id === r.id ? ' sel' : '')} onClick={() => { setSelId(r.id); setQ(''); setSt('') }}>
          <td>{r.campus ?? '—'}</td>
          <td><b>{r.program}</b><Sub>{r.contractor ?? ''}</Sub></td>
          <td>{r.trade ?? <span className="muted">[ ]</span>}<Sub>{r.duration ?? ''}</Sub></td>
          <td>{r.awarded_seats ?? '—'}</td>
          <td>{count(r.id).length || '—'}</td>
          <td>{r.status ? <Pill tone={statusTone(r.status)}>{r.status}</Pill> : <span className="muted">[ ]</span>}</td>
        </tr>)}
      </Table>
      <p className="foot">Click a program to see its candidates below. Rows with [ ] still need details.</p>
    </Card>

    {sel && <div className="row">
      <div className="col-main"><Card>
        <CardHead title={`Candidates · ${sel.program}${sel.trade ? ' · ' + sel.trade : ''}`} {...(perms.canWrite ? { action: 'Add candidate', onAction: () => C.add({ program_id: sel.id }) } : {})} />
        {mine.length ? <>
          <div className="toolbar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <input type="search" aria-label="Search candidates" placeholder="Search name, code, CNIC or phone" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px' }} />
            <select aria-label="Filter by status" value={st} onChange={e => setSt(e.target.value)} style={{ flex: '0 1 200px', width: 'auto' }}>
              <option value="">All statuses ({mine.length})</option>
              {statuses.map(s => <option key={s} value={s}>{s} ({mine.filter(c => c.status === s).length})</option>)}
            </select>
            <button type="button" className="btn" onClick={() => csv(shown, sel)}>Export CSV</button>
          </div>
          <Table head={['#', 'Name', 'NSIS code', 'Contact', 'CNIC', 'NSIS status', 'NTS']} min={900}>
            {shown.map((c, i) => <tr key={c.id} className="click" onClick={() => C.open(c)}>
              <td>{i + 1}</td>
              <td><b>{c.name}</b><Sub>s/o, d/o {c.father_name ?? '—'}</Sub></td>
              <td style={{ whiteSpace: 'nowrap' }}>{c.code ?? '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{c.contact ?? '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{c.cnic ?? '—'}</td>
              <td><Pill tone={statusTone(c.status)}>{c.status ?? '—'}</Pill></td>
              <td><Pill tone={statusTone(c.nts_status)}>{c.nts_status ?? '—'}</Pill></td>
            </tr>)}
          </Table>
          <p className="foot">Showing {shown.length} of {mine.length}. Click a candidate to edit.</p>
        </> : <Empty>No candidate list for this program yet.{perms.canWrite ? ' Use “Add candidate” to enter one.' : ''}</Empty>}
      </Card></div>
      <aside className="col-side"><Card><CardHead title="Program details" action={perms.canWrite ? 'Edit' : 'Details'} onAction={() => P.open(sel)} />
        <KV k="Campus">{sel.campus ?? '—'}</KV>
        <KV k="Trade">{sel.trade ?? '—'}</KV>
        <KV k="Duration">{sel.duration ?? '—'}</KV>
        <KV k="Awarded seats">{sel.awarded_seats ?? '—'}</KV>
        <KV k="Partner">{sel.contractor ?? '—'}</KV>
        <KV k="Classes">{sel.start_date ? fmtDate(sel.start_date) + (sel.end_date ? ' – ' + fmtDate(sel.end_date) : '') : '—'}</KV>
        <KV k="Status">{sel.status ? <Pill tone={statusTone(sel.status)}>{sel.status}</Pill> : '—'}</KV>
        {statuses.length > 0 && <KV k="By status">{statuses.map(s => `${s} ${mine.filter(c => c.status === s).length}`).join(' · ')}</KV>}
        {sel.notes && <KV k="Notes">{sel.notes}</KV>}
      </Card></aside>
    </div>}
    {P.modal}{C.modal}
  </>
}
