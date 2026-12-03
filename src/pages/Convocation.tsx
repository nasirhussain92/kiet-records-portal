import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import type { Perms } from '../useRegister'
import { Card, CardHead, Chip, Pill, Sub, Table, Empty, Note, ListRow, KV } from '../ui'
import { fmtDate, iso, daysBetween, statusTone } from '../util'

type Duty = { text: string; offset?: number }
type Member = { name: string; role: string }

const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return iso(x) }
const wk = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long' })
const rel = (n: number) => n === 0 ? 'Event day' : n < 0 ? `${-n} days before` : `${n} days after`

// What each candidate date runs into, from key_dates
function clashes(date: string, keys: any[]) {
  const ad = addDays(date, -40), out: { tone: string; text: string }[] = []
  for (const k of keys) {
    const a = k.date_from, b = k.date_to ?? k.date_from
    if (date >= a && date <= b) out.push({ tone: 'red', text: `Falls in: ${k.title}` })
    else if (Math.abs(daysBetween(date, a)) <= 3 || Math.abs(daysBetween(date, b)) <= 3) out.push({ tone: 'amber', text: `Within 3 days of: ${k.title} (${fmtDate(a)})` })
    else if (b >= ad && a < date && /ramadan|ramzan|eid/i.test(k.title)) { const ov = daysBetween(a > ad ? a : ad, b < date ? b : date) + 1; if (ov >= 3) out.push({ tone: 'grey', text: `Preparation period overlaps ${k.title} (${ov} days)` }) }
  }
  return out
}

export default function Convocation({ perms }: { perms: Perms }) {
  const [c, setC] = useState<any>(null)
  const [cm, setCm] = useState<any[]>([])
  const [keys, setKeys] = useState<any[]>([])
  const [meets, setMeets] = useState<any[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [nd, setNd] = useState('')
  const [nl, setNl] = useState('')
  const today = iso(new Date())

  useEffect(() => {
    supabase.from('convocations').select('*').order('edition', { ascending: false }).limit(1).maybeSingle().then(({ data }: any) => {
      setC(data); if (!data) return
      const o0 = (data.date_options ?? [])[0]; setSel(data.event_date ?? (typeof o0 === 'string' ? o0 : o0?.date) ?? null)
      supabase.from('convo_committees').select('*').eq('convocation_id', data.id).order('sort').then(({ data }: any) => setCm(data ?? []))
      supabase.from('meetings').select('*').eq('committee_code', data.committee_code).order('meeting_date').then(({ data }: any) => setMeets(data ?? []))
    })
    supabase.from('key_dates').select('*').order('date_from').then(({ data }: any) => setKeys(data ?? []))
  }, [])

  if (!c) return <Card><Empty>Loading convocation…</Empty></Card>
  const opts: { date: string; label?: string; note?: string }[] = (c.date_options ?? []).map((o: any) => typeof o === 'string' ? { date: o } : o)

  async function saveOpts(list: any[]) {
    const { error } = await supabase.from('convocations').update({ date_options: list }).eq('id', c.id)
    if (!error) setC({ ...c, date_options: list }); else alert(error.message)
  }
  async function addOpt() {
    if (!nd) return
    if (opts.some(o => o.date === nd)) { alert('This date is already in the list.'); return }
    const list = [...opts, { date: nd, label: nl.trim(), note: '' }].sort((a, b) => a.date.localeCompare(b.date))
    await saveOpts(list); setSel(nd); setNd(''); setNl('')
  }
  async function delOpt(d: string) {
    if (c.event_date === d) { alert('Undo the final date first.'); return }
    if (!confirm(`Remove ${fmtDate(d)} from the date options?`)) return
    await saveOpts(opts.filter(o => o.date !== d)); if (sel === d) setSel(null)
  }

  async function fix(d: string | null) {
    const { error } = await supabase.from('convocations').update({ event_date: d, status: d ? 'Date fixed' : 'Planning' }).eq('id', c.id)
    if (!error) setC({ ...c, event_date: d, status: d ? 'Date fixed' : 'Planning' })
  }

  // all dated duties against the selected date
  const plan = sel ? cm.flatMap(x => (x.duties as Duty[] ?? []).filter(d => d.offset != null).map(d => ({ due: addDays(sel, d.offset!), off: d.offset!, text: d.text, cm: x }))).sort((a, b) => a.due.localeCompare(b.due)) : []
  const nextMeet = meets.find(m => m.meeting_date && m.meeting_date >= today)
  const d = c.event_date ? daysBetween(today, c.event_date) : null

  return <>
    <div className="hero">
      <div className="hero-n">{d !== null ? <><b>{d}</b><span>days</span></> : <><b style={{ fontSize: 22 }}>TBD</b><span>date</span></>}</div>
      <div className="hero-t"><small>{c.status ?? 'Planning'}</small><b>{c.title}</b>
        <span>{c.event_date ? `${wk(c.event_date)}, ${fmtDate(c.event_date)}` : 'Date not fixed'} · {c.venue ?? 'Venue to be decided'}{nextMeet ? ` · Next meeting ${fmtDate(nextMeet.meeting_date)}` : ''}</span></div>
      {nextMeet && <Link className="btn" to={'/meetings/' + nextMeet.id}>Open {nextMeet.meeting_no}</Link>}
    </div>

    <Card><CardHead title="Date options" />
      <Table head={['Date', 'Advertisement (−40 days)', 'Days from today', 'Clashes and notes', '']} min={860}>
        {opts.map(({ date: o, label, note }) => { const cl = clashes(o, keys)
          return <tr key={o} className="click" onClick={() => setSel(o)} style={sel === o ? { background: 'var(--tint, #eef2f8)' } : undefined}>
            <td style={{ whiteSpace: 'nowrap' }}><b>{fmtDate(o)}</b><Sub>{wk(o)}{label ? ' · ' + label : ''}</Sub></td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(addDays(o, -40))}<Sub>{wk(addDays(o, -40))}</Sub></td>
            <td>{daysBetween(today, o)}</td>
            <td style={{ fontSize: 13 }}>{note && <div className="muted" style={{ marginBottom: 4 }}>{note}</div>}{cl.length ? cl.map((x, i) => <div key={i}><Pill tone={x.tone}>{x.tone === 'red' ? 'Clash' : x.tone === 'amber' ? 'Close' : 'Note'}</Pill> {x.text}</div>) : !note && <span className="muted">No clash on record</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{c.event_date === o
              ? <><Pill tone="green">Final date</Pill>{perms.canWrite && <button type="button" className="btn" style={{ marginLeft: 8 }} onClick={e => { e.stopPropagation(); fix(null) }}>Undo</button>}</>
              : perms.canWrite && <>{!c.event_date && <button type="button" className="btn" title="Record this as the approved convocation date" onClick={e => { e.stopPropagation(); if (confirm(`Record ${fmtDate(o)} as the approved date of the convocation? You can undo this later.`)) fix(o) }}>Set as final date</button>}<button type="button" className="btn" style={{ marginLeft: 6 }} title="Remove this option" onClick={e => { e.stopPropagation(); delOpt(o) }}>Remove</button></>}</td>
          </tr> })}
      </Table>
      {perms.canWrite && <div className="toolbar" style={{ marginTop: 14 }}>
        <b style={{ fontSize: 13.5 }}>Add another date</b>
        <input type="date" className="input" value={nd} onChange={e => setNd(e.target.value)} />
        <input className="input" placeholder="Label, e.g. Expo Centre offer" value={nl} onChange={e => setNl(e.target.value)} style={{ minWidth: 240 }} />
        <button type="button" className="btn" disabled={!nd} onClick={addOpt}>Add</button>
      </div>}
      <p className="foot">Click a row to see its timeline below; this changes nothing. "Set as final date" is only for the date approved by the President after the Expo Centre booking. Expo Centre availability decides the final choice. Clashes are checked against the key dates below; add the Academic Calendar dates there as they are notified.</p>
    </Card>

    <div className="grid2">
      <Card><CardHead title={`Preparatory meetings · ${c.committee_code}`} to={'/committees/' + c.committee_code} action="Committee" />
        {meets.length ? meets.map(m => <ListRow key={m.id} date={m.meeting_date} title={m.meeting_no} meta={[m.meeting_time, m.venue].filter(Boolean).join(' · ')} status={m.status} tone={statusTone(m.status)} onClick={() => { location.hash = '#/meetings/' + m.id }} />) : <Empty>No meetings yet.</Empty>}
      </Card>
      <Card><CardHead title="Key dates" to="/calendars" action="Calendars" />
        {keys.filter(k => k.date_from >= today && /Holiday|Religious|Examination|Academic/.test(k.kind ?? '')).slice(0, 10).map(k => <KV key={k.id} k={fmtDate(k.date_from) + (k.date_to ? ' – ' + fmtDate(k.date_to) : '')}>{k.title}{k.calendar && <Sub>{k.calendar}</Sub>}</KV>)}
      </Card>
    </div>

    {sel && <Card><CardHead title={`Timeline if held on ${fmtDate(sel)} (${wk(sel)})`} />
      <Note tone="navy" icon="cal">Deadlines are carried over from the 23rd Convocation Administrative Instructions (event 20 April 2026) as days before the event. Advertisement in newspapers: {fmtDate(addDays(sel, -40))}.</Note>
      <Table head={['Due', '', 'Committee', 'Task']} min={820}>
        {[{ due: addDays(sel, -40), off: -40, text: 'Newspaper advertisement for the convocation', cm: { letter: '—', name: 'Registrar / Controller' } }, ...plan].sort((a, b) => a.due.localeCompare(b.due)).map((p, i) =>
          <tr key={i} style={p.due < today ? { opacity: .55 } : undefined}>
            <td style={{ whiteSpace: 'nowrap' }}><b>{fmtDate(p.due)}</b><Sub>{wk(p.due)}</Sub></td>
            <td style={{ whiteSpace: 'nowrap', fontSize: 12 }} className="muted">{rel(p.off)}</td>
            <td style={{ minWidth: 170 }}><b>{p.cm.letter}</b> {p.cm.name}</td>
            <td style={{ fontSize: 13 }}>{p.text}</td>
          </tr>)}
      </Table>
    </Card>}

    <Card><CardHead title={`Committees (${cm.length})`} />
      <p className="foot" style={{ marginTop: 0 }}>Tentative, taken from the 23rd Convocation Administrative Instructions. Names to be confirmed in the preparatory meeting.</p>
      <Table head={['', 'Committee', 'In-charge', 'Members', 'Status']} min={820}>
        {cm.map(x => <Fragment key={x.id}>
          <tr className="click" onClick={() => setOpen(open === x.id ? null : x.id)}>
            <td><b>{x.letter}</b></td>
            <td><b>{x.name}</b></td>
            <td>{x.incharge}</td>
            <td>{(x.members ?? []).length}</td>
            <td><Pill tone="amber">{x.status ?? 'Tentative'}</Pill></td>
          </tr>
          {open === x.id && <tr><td></td><td colSpan={4} style={{ fontSize: 13, lineHeight: 1.55 }}>
            <div className="grid2" style={{ gap: 18 }}>
              <div><b>Members</b>{(x.members as Member[] ?? []).map((m, i) => <div key={i}>{m.name} <span className="muted">· {m.role}</span></div>)}</div>
              <div><b>Duties</b>{(x.duties as Duty[] ?? []).map((t, i) => <div key={i} style={{ marginBottom: 4 }}>{t.offset != null && sel ? <b>{fmtDate(addDays(sel, t.offset))}: </b> : null}{t.text}</div>)}</div>
            </div>
            {x.notes && <p className="muted" style={{ marginTop: 8 }}>{x.notes}</p>}
          </td></tr>}
        </Fragment>)}
      </Table>
    </Card>
  </>
}
