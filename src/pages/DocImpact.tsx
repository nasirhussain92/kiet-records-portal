import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, KV, Empty } from '../ui'
import { fmtDate } from '../util'
import { viewDoc, viewSupporting } from '../drive'
import { fmtSize } from '../files'
import { KIND_LABEL, applyAction, dismissAction, whereTo } from '../impact'
import type { Row } from '../useRegister'
import { WriteUp } from '../WriteUp'
import { attachDraft, sourceLine } from '../draftLetter'

const long = (k: string) => /body|note|notes|change_note|scope|conditions/.test(k)
const isDate = (k: string) => /date|_from$|_on$|until/.test(k) && k !== 'calendar'
const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())

function ActionCard({ a, doc, canAct, email, onDone }: { a: Row; doc: Row; canAct: boolean; email: string; onDone: () => void }) {
  const [p, setP] = useState<Row>({ ...(a.payload ?? {}) })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(false)
  const [kl, mod] = KIND_LABEL[a.kind] ?? [a.kind, '']
  const to = whereTo(a)
  const keys = Object.keys(p).filter(k => !['target_table', 'target_id', 'document_id', 'policy_id', 'ends_previous_id'].includes(k))
  const go = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await fn(); onDone() } catch (e: any) { setErr(e?.message ?? String(e)) } finally { setBusy(false) } }
  const done = a.status !== 'proposed'
  return <div className="card" style={{ margin: '0 0 12px', padding: 14, opacity: a.status === 'dismissed' ? 0.6 : 1, background: a.severity === 'clash' ? '#FFF4F2' : undefined }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <Pill tone={a.severity === 'clash' ? 'red' : 'blue'}>{kl}</Pill>
      {mod && <span className="muted" style={{ fontSize: 13 }}>{mod}</span>}
      {done && <Pill tone={a.status === 'applied' ? 'green' : 'grey'}>{a.status === 'applied' ? 'Applied' : 'Dismissed'}</Pill>}
      <span style={{ flex: 1 }} />
      {to && <Link to={to} style={{ fontSize: 13 }}>{a.severity === 'clash' ? 'Open the item' : done ? 'Open' : 'Where it goes'}</Link>}
    </div>
    <b style={{ display: 'block', marginTop: 6 }}>{a.title}</b>
    {a.reason && <p style={{ margin: '4px 0 0', lineHeight: 1.5 }}>{a.reason}</p>}
    {keys.length > 0 && a.severity !== 'clash' && (edit && !done
      ? <div className="form" style={{ marginTop: 10 }}>{keys.map(k => <div key={k} className={long(k) ? 'full' : ''}><label htmlFor={`p${a.id}${k}`}>{label(k)}</label>
          {long(k) ? <><textarea id={`p${a.id}${k}`} rows={k === 'body' ? 8 : 3} value={p[k] ?? ''} onChange={e => setP({ ...p, [k]: e.target.value })} /><WriteUp kind={k === 'body' ? 'letter' : 'general'} value={p[k] ?? ''} context={{ document: doc.title, ref: doc.ref_no }} onUse={t => setP({ ...p, [k]: t })} /></>
            : <input id={`p${a.id}${k}`} type={isDate(k) ? 'date' : 'text'} value={p[k] ?? ''} onChange={e => setP({ ...p, [k]: e.target.value })} />}</div>)}</div>
      : <div style={{ marginTop: 8, fontSize: 14 }}>{keys.filter(k => p[k] !== null && p[k] !== '').map(k => <div key={k} style={{ display: 'flex', gap: 8 }}><span className="muted" style={{ minWidth: 110 }}>{label(k)}</span><span style={{ whiteSpace: 'pre-wrap' }}>{isDate(k) ? fmtDate(p[k]) : String(p[k])}</span></div>)}</div>)}
    {err && <div className="msg err">{err}</div>}
    {!done && canAct && <div className="actions" style={{ marginTop: 10 }}>
      {a.severity !== 'clash' && <Btn primary disabled={busy} onClick={() => go(() => applyAction(a, doc, p, email))}>{busy ? 'Working…' : 'Apply'}</Btn>}
      {a.severity !== 'clash' && keys.length > 0 && <Btn disabled={busy} onClick={() => setEdit(!edit)}>{edit ? 'Done editing' : 'Edit'}</Btn>}
      <Btn disabled={busy} onClick={() => go(() => dismissAction(a, email))}>{a.severity === 'clash' ? 'Noted' : 'Dismiss'}</Btn>
    </div>}
    {done && a.kind === 'notice' && a.status === 'applied' && a.result_id && <div className="actions" style={{ marginTop: 10 }}>
      <Btn icon="download" disabled={busy} onClick={async () => {
        setBusy(true); setErr('')
        try {
          const { data: e } = await supabase.from('documents').select('file_path, drive_file_id').eq('id', a.result_id).single()
          const src = sourceLine(doc)
          if (e && !e.file_path && !e.drive_file_id) await attachDraft(a.result_id, p, src)
          else { const { buildDraft } = await import('../draftLetter'); const b = await buildDraft(p, src); const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = 'Draft – ' + (p.title || 'Notice').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 90) + '.docx'; l.click() }
        } catch (x: any) { setErr(x?.message ?? String(x)) } finally { setBusy(false) }
      }}>{busy ? 'Working…' : 'Word draft'}</Btn>
    </div>}
    {done && a.decided_by && <Sub>{a.status === 'applied' ? 'Applied' : 'Dismissed'} by {a.decided_by}{a.decided_at ? ' on ' + fmtDate(a.decided_at.slice(0, 10)) : ''}</Sub>}
  </div>
}

export default function DocImpact({ canAct }: { canAct: boolean }) {
  const { id } = useParams()
  const [sp, setSp] = useSearchParams()
  const [doc, setDoc] = useState<Row | null>(null)
  const [acts, setActs] = useState<Row[]>([])
  const [links, setLinks] = useState<Row[]>([])
  const [email, setEmail] = useState('')
  const [running, setRunning] = useState(false)
  const [secs, setSecs] = useState(0)
  const [err, setErr] = useState('')
  const [showOld, setShowOld] = useState(false)
  const started = useRef(false)
  const [extra, setExtra] = useState<any[]>([])

  const load = async () => {
    const [d, a, l1, l2, sf] = await Promise.all([
      supabase.from('documents').select('*').eq('id', id).single(),
      supabase.from('doc_actions').select('*').eq('document_id', id).order('severity').order('id'),
      supabase.from('document_links').select('relation, note, to:to_id(id, ref_no, title, doc_date, status)').eq('from_id', id),
      supabase.from('document_links').select('relation, note, from:from_id(id, ref_no, title, doc_date, status)').eq('to_id', id),
      supabase.from('document_files').select('*').eq('document_id', id).order('sort').order('id'),
    ])
    setExtra(sf.data ?? [])
    setDoc(d.data ?? null); setActs(a.data ?? [])
    setLinks([...(l1.data ?? []).map((x: any) => ({ ...x.to, relation: x.relation, dir: 'out' })), ...(l2.data ?? []).map((x: any) => ({ ...x.from, relation: x.relation, dir: 'in' }))])
  }
  const run = async () => {
    setRunning(true); setErr(''); setSecs(0)
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    try {
      const { data, error } = await supabase.functions.invoke('doc-impact', { body: { document_id: Number(id) } })
      if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { if (/non-2xx/.test(m)) m = 'the service took too long or was busy. Please try again in a minute' } throw new Error(m) }
      if ((data as any)?.error) throw new Error((data as any).error)
      await load()
    } catch (e: any) { setErr('Could not work out what this document affects: ' + (e?.message ?? e)) }
    finally { clearInterval(t); setRunning(false) }
  }
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? '')); load() }, [id])
  useEffect(() => {
    if (!doc || started.current) return
    if (sp.get('run') && canAct) { started.current = true; setSp({}, { replace: true }); run() }
  }, [doc])

  if (!doc) return <Card><Empty>Loading…</Empty></Card>
  const open = acts.filter(a => a.status === 'proposed')
  const clashes = open.filter(a => a.severity === 'clash')
  const todo = open.filter(a => a.severity !== 'clash')
  const old = acts.filter(a => a.status !== 'proposed')

  return <div className="row">
    <div className="col-main">
      <Card><CardHead title="What this document means" />
        {doc.impact_summary ? <p style={{ margin: 0, lineHeight: 1.6 }}>{doc.impact_summary}</p>
          : doc.ai_summary ? <p style={{ margin: 0, lineHeight: 1.6 }}>{doc.ai_summary}</p>
          : <p className="muted" style={{ margin: 0 }}>Not reviewed yet.</p>}
        {doc.impact_at && <Sub>Checked against the portal on {fmtDate(doc.impact_at.slice(0, 10))}</Sub>}
        {running && <div className="msg" style={{ marginBottom: 0 }}>Comparing this document with the whole portal: calendars, events, meetings, committees, policies, MoUs, accreditation and the File Register… {secs} s</div>}
        {err && <div className="msg err" style={{ marginBottom: 0 }}>{err}</div>}
        {canAct && <div className="actions"><span style={{ flex: 1 }} /><Btn primary icon="search" disabled={running} onClick={run}>{doc.impact_at ? 'Check again' : 'Check what this affects'}</Btn></div>}
      </Card>

      {clashes.length > 0 && <Card><CardHead title={`Clashes to look at (${clashes.length})`} />
        {clashes.map(a => <ActionCard key={a.id} a={a} doc={doc} canAct={canAct} email={email} onDone={load} />)}</Card>}

      <Card><CardHead title={`Proposed updates${todo.length ? ` (${todo.length})` : ''}`} />
        {todo.length ? <>
          <p className="muted" style={{ margin: '0 0 12px' }}>Nothing changes until you press Apply. Use Edit to correct a value first. Each update is made under your own access rights.</p>
          {todo.map(a => <ActionCard key={a.id} a={a} doc={doc} canAct={canAct} email={email} onDone={load} />)}
        </> : <Empty>{doc.impact_at ? 'No open proposals.' : 'Press “Check what this affects” to get proposals.'}</Empty>}
      </Card>

      {old.length > 0 && <Card><CardHead title={`Decided (${old.length})`} action={showOld ? 'Hide' : 'Show'} onAction={() => setShowOld(!showOld)} />
        {showOld && old.map(a => <ActionCard key={a.id} a={a} doc={doc} canAct={canAct} email={email} onDone={load} />)}</Card>}
    </div>

    <aside className="col-side">
      <Card><CardHead title="The document" />
        <b style={{ display: 'block', marginBottom: 8 }}>{doc.title}</b>
        {doc.ref_no && <KV k="Reference"><Mono>{doc.ref_no}</Mono></KV>}
        <KV k="Date">{fmtDate(doc.doc_date)}</KV>
        {doc.issued_by && <KV k="From">{doc.issued_by}</KV>}
        {doc.addressed_to && <KV k="To">{doc.addressed_to}</KV>}
        <KV k="Type"><Pill>{doc.category ?? '—'}</Pill> <Pill>{doc.status ?? '—'}</Pill></KV>
        <div className="actions">
          {doc.file_path || doc.drive_file_id ? <Btn icon="file" onClick={() => viewDoc(doc)}>View file</Btn> : doc.drive_url ? <a className="btn" href={doc.drive_url} target="_blank" rel="noreferrer">Open on Drive</a> : canAct ? <Btn icon="upload" to={'/intake?attach=' + doc.id}>Attach file</Btn> : null}
          <Btn to={'/register?open=' + doc.id}>Register entry</Btn>
        </div>
        {extra.length > 0 && <div style={{ marginTop: 12 }}><b style={{ display: 'block', marginBottom: 4 }}>Supporting files</b>
          {extra.map(x => <div key={x.id} style={{ padding: '3px 0' }}><button type="button" className="linkbtn" onClick={() => viewSupporting(x)}>{x.file_name}</button> <span className="muted" style={{ fontSize: 13 }}>{x.label ? x.label + ' · ' : ''}{fmtSize(x.file_size)}</span></div>)}</div>}
        {canAct && (doc.file_path || doc.drive_file_id) && <div style={{ marginTop: 10 }}><a href={'#/intake?attach=' + doc.id}>Add supporting files</a></div>}
      </Card>
      <Card><CardHead title="Connected documents" />
        {links.length ? links.map((l, i) => <div key={i} style={{ marginBottom: 10 }}>
          <Link to={'/doc/' + l.id}><b>{l.title}</b></Link>
          <Sub>{l.dir === 'out' ? 'This document: ' + l.relation + ' that one' : 'That one: ' + l.relation + ' this document'}{l.ref_no ? ' · ' + l.ref_no : ''}</Sub>
        </div>) : <Empty>None yet.</Empty>}
      </Card>
    </aside>
  </div>
}
