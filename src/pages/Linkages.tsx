import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Pill, Sub, Table, Stat, KV, Timeline, Empty } from '../ui'
import { fmtDate, iso } from '../util'

const KEY = (p: string) => { const m = p.match(/\(([^)]+)\)/); return (m ? m[1] : p.split(' ')[0]).toLowerCase() }

export default function Linkages({ perms }: { perms: Perms }) {
  const [sp, setSp] = useSearchParams()
  const { rows, loaded, open, add, modal } = useRegister('mous', perms)
  const [events, setEvents] = useState<Row[]>([])
  const [selId, setSelId] = useState<number | null>(null)
  useEffect(() => { supabase.from('events').select('*').order('start_date').then(({ data }) => setEvents(data ?? [])) }, [])
  useEffect(() => { if (loaded) { const id = sp.get('open'); if (id) { setSelId(Number(id)); setSp({}, { replace: true }) } } }, [loaded])
  const today = iso(new Date())
  const sel = rows.find(r => r.id === selId) ?? rows.find(r => r.valid_until && r.valid_until < today) ?? rows[0]
  const intl = rows.filter(r => r.kind === 'International').length
  const onFile = rows.filter(r => /on file/i.test(r.signed_copy ?? '')).length
  const expired = rows.filter(r => r.valid_until && r.valid_until < today)
  const tone = (r: Row) => r.valid_until && r.valid_until < today ? 'red' : !r.status ? 'grey' : undefined
  const copyTone = (s?: string) => /on file/i.test(s ?? '') ? 'green' : /write-up|verify/i.test(s ?? '') ? 'amber' : 'grey'

  const acts = sel ? events.filter(e => e.partner && e.partner.toLowerCase().includes(KEY(sel.partner))) : []
  const items = sel ? [
    ...(sel.signed_on ? [{ d: sel.signed_on, date: fmtDate(sel.signed_on), title: 'MoU signed', text: sel.scope ?? '', label: 'Signed', tone: 'green' }] : []),
    ...acts.map(e => ({ d: e.start_date, date: fmtDate(e.start_date) + (e.end_date && e.end_date !== e.start_date ? ' – ' + fmtDate(e.end_date) : ''), title: e.title, text: [e.venue, e.notes].filter(Boolean).join(' · '), label: e.kind ?? 'Activity', tone: 'blue' })),
    ...(sel.valid_until ? [{ d: sel.valid_until, date: fmtDate(sel.valid_until), title: sel.valid_until < today ? 'Term ended' : 'Term ends', text: sel.status ?? '', label: sel.valid_until < today ? 'Expired' : 'Ends', tone: sel.valid_until < today ? 'red' : 'amber' }] : []),
  ].sort((a, b) => a.d.localeCompare(b.d)) : []

  return <>
    <div className="stats">
      <Stat label="MoUs on record" value={rows.length} note={`National ${rows.length - intl} · International ${intl}`} icon="link" />
      <Stat label="Signed copy on file" value={onFile} note={rows.filter(r => /on file/i.test(r.signed_copy ?? '')).map(r => KEY(r.partner).toUpperCase()).join(', ') || '—'} icon="file" />
      <Stat label="Expired, renewal pending" value={expired.length} note={expired.map(r => `${KEY(r.partner).toUpperCase()} · ended ${fmtDate(r.valid_until)}`).join('; ') || 'None'} icon="bell" />
    </div>
    <Card><CardHead title="MoU register" {...(perms.canWrite ? { action: 'Add MoU', onAction: () => add({ kind: 'National' }) } : {})} />
      <Table head={['Partner', 'Signed', 'Valid until', 'Signed copy', 'Status']} min={820}>
        {rows.map(r => <tr key={r.id} className={'click' + (sel?.id === r.id ? ' sel' : '')} onClick={() => setSelId(r.id)}>
          <td><b>{r.partner}</b><Sub>{[r.scope, r.kind].filter(Boolean).join(' · ')}</Sub></td>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.signed_on) || <span className="muted">[ ]</span>}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.valid_until) || <span className="muted">[ ]</span>}</td>
          <td><Pill tone={copyTone(r.signed_copy)}>{r.signed_copy ?? '—'}</Pill></td>
          <td><Pill tone={tone(r)}>{r.status ?? '[ ]'}</Pill></td>
        </tr>)}
      </Table>
      <p className="foot">Click a row to see its terms and activity below. Rows with [ ] need the signed copy to complete.</p>
    </Card>
    {sel && <div className="row">
      <div className="col-main"><Card><CardHead title={sel.partner} action={perms.canWrite ? 'Edit' : 'Details'} onAction={() => open(sel)} />
        <KV k="Type">{sel.kind ?? '—'}</KV>
        <KV k="Scope">{sel.scope ?? '—'}</KV>
        <KV k="Signed">{fmtDate(sel.signed_on) || '—'}</KV>
        <KV k="Valid until">{fmtDate(sel.valid_until) || '—'}</KV>
        <KV k="Signed copy">{sel.signed_copy ?? '—'}</KV>
        <KV k="Status"><Pill tone={tone(sel)}>{sel.status ?? '—'}</Pill></KV>
        {sel.notes && <KV k="Notes">{sel.notes}</KV>}
      </Card></div>
      <aside className="col-side"><Card><CardHead title="Activity under this MoU" />
        {items.length ? <Timeline items={items} /> : <Empty>No activity recorded. Events whose partner field names this institution appear here.</Empty>}
      </Card></aside>
    </div>}
    {modal}
  </>
}
