// Suggestions: the portal looks across the whole register (portal-insights) and proposes groups,
// new tabs, links, probable duplicates and gaps. Nothing changes until a user accepts one.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { Card, CardHead, Btn, Pill, Mono, Sub, Empty } from '../ui'
import { fmtDate } from '../util'
import type { Row } from '../useRegister'

const KIND: Record<string, [string, string]> = {
  group: ['Group these', 'blue'], tab: ['New tab', 'purple'], link: ['Link these', 'blue'],
  duplicate: ['Possible duplicate', 'amber'], gap: ['Missing in a series', 'amber'], other: ['Note', 'grey'],
}
export const collectionsChanged = () => window.dispatchEvent(new Event('collections-changed'))

function Suggestion({ s, docs, canAct, email, onDone }: { s: Row; docs: Record<number, Row>; canAct: boolean; email: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [name, setName] = useState(s.payload?.name ?? s.title)
  const [all, setAll] = useState(false)
  const [kl, tone] = KIND[s.kind] ?? [s.kind, 'grey']
  const ids: number[] = s.document_ids ?? []
  const done = s.status !== 'proposed'
  const decide = async (status: string, result_id: number | null = null) => {
    const u = await supabase.from('insights').update({ status, result_id, decided_by: email, decided_at: new Date().toISOString() }).eq('id', s.id); if (u.error) throw u.error
  }
  const go = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn(); onDone() } catch (e: any) { setErr(e?.message ?? String(e)) } finally { setBusy(false) } }
  const makeCollection = (pinned: boolean) => go(async () => {
    const c = await supabase.from('collections').insert({ name: String(name).trim() || s.title, description: s.payload?.description ?? s.detail ?? null, pinned, source: 'suggestion' }).select('id').single()
    if (c.error) throw c.error
    if (ids.length) { const i = await supabase.from('collection_items').insert(ids.map(d => ({ collection_id: c.data.id, document_id: d }))); if (i.error) throw i.error }
    await decide('accepted', c.data.id); collectionsChanged()
  })
  const link = () => go(async () => {
    const pairs: Row[] = (s.payload?.pairs ?? []).filter((p: Row) => p.from && p.to && p.from !== p.to)
    if (!pairs.length) throw new Error('No pairs to link.')
    const u = await supabase.from('document_links').upsert(pairs.map(p => ({ from_id: Number(p.from), to_id: Number(p.to), relation: p.relation || 'same subject', note: 'Suggested by the portal' })), { onConflict: 'from_id,to_id' })
    if (u.error) throw u.error
    await decide('accepted')
  })
  const shown = all ? ids : ids.slice(0, 8)
  return <div className="card" style={{ margin: '0 0 12px', padding: 14, opacity: s.status === 'dismissed' ? 0.6 : 1 }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <Pill tone={tone}>{kl}</Pill>
      {ids.length > 0 && <span className="muted" style={{ fontSize: 13 }}>{ids.length} document{ids.length > 1 ? 's' : ''}</span>}
      {done && <Pill tone={s.status === 'accepted' ? 'green' : 'grey'}>{s.status === 'accepted' ? 'Done' : 'Dismissed'}</Pill>}
      <span style={{ flex: 1 }} />
      {s.status === 'accepted' && s.result_id && (s.kind === 'group' || s.kind === 'tab') && <Link to={'/collections/' + s.result_id}>Open the group</Link>}
    </div>
    <b style={{ display: 'block', marginTop: 6 }}>{s.title}</b>
    {s.detail && <p style={{ margin: '4px 0 0', lineHeight: 1.5 }}>{s.detail}</p>}
    {s.kind === 'gap' && s.payload?.missing && <Sub>Missing: {Array.isArray(s.payload.missing) ? s.payload.missing.join(', ') : String(s.payload.missing)}</Sub>}
    {s.kind === 'link' && Array.isArray(s.payload?.pairs) && <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 14 }}>{s.payload.pairs.map((p: Row, i: number) => <li key={i}>
      <Link to={'/doc/' + p.from}>{docs[p.from]?.title ?? '#' + p.from}</Link> <span className="muted">is {p.relation ?? 'related to'}</span> <Link to={'/doc/' + p.to}>{docs[p.to]?.title ?? '#' + p.to}</Link></li>)}</ul>}
    {s.kind !== 'link' && ids.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 14 }}>{shown.map(d => <li key={d}>
      <Link to={'/doc/' + d}>{docs[d]?.title ?? 'Entry #' + d}</Link>{docs[d]?.ref_no ? <> · <Mono>{docs[d].ref_no}</Mono></> : null}{docs[d]?.doc_date ? ' · ' + fmtDate(docs[d].doc_date) : ''}</li>)}
      {ids.length > 8 && <li style={{ listStyle: 'none' }}><button type="button" className="linkbtn" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${ids.length}`}</button></li>}</ul>}
    {err && <div className="msg err">{err}</div>}
    {!done && canAct && <div className="actions" style={{ marginTop: 10, flexWrap: 'wrap' }}>
      {(s.kind === 'group' || s.kind === 'tab') && <input aria-label="Name of the group" value={name} onChange={e => setName(e.target.value)} style={{ flex: '1 1 240px' }} />}
      {s.kind === 'tab' && <Btn primary disabled={busy} onClick={() => makeCollection(true)}>Make it a tab</Btn>}
      {(s.kind === 'group' || s.kind === 'tab') && <Btn primary={s.kind === 'group'} disabled={busy} onClick={() => makeCollection(false)}>{s.kind === 'tab' ? 'Only a group' : 'Make this a group'}</Btn>}
      {s.kind === 'link' && <Btn primary disabled={busy} onClick={link}>Link them</Btn>}
      {(s.kind === 'duplicate' || s.kind === 'gap' || s.kind === 'other') && <Btn primary disabled={busy} onClick={() => go(() => decide('accepted'))}>Noted</Btn>}
      <Btn disabled={busy} onClick={() => go(() => decide('dismissed'))}>Dismiss</Btn>
    </div>}
    {done && s.decided_by && <Sub>{s.status === 'accepted' ? 'Done' : 'Dismissed'} by {s.decided_by}{s.decided_at ? ' on ' + fmtDate(s.decided_at.slice(0, 10)) : ''}</Sub>}
  </div>
}

export default function Insights({ canAct }: { canAct: boolean }) {
  const [list, setList] = useState<Row[]>([])
  const [docs, setDocs] = useState<Record<number, Row>>({})
  const [email, setEmail] = useState('')
  const [running, setRunning] = useState(false)
  const [msg, setMsg] = useState('')
  const [showOld, setShowOld] = useState(false)
  const [count, setCount] = useState(0)
  async function load() {
    const { data } = await supabase.from('insights').select('*').order('id', { ascending: false }).limit(300)
    setList(data ?? [])
    const ids = [...new Set((data ?? []).flatMap((s: Row) => [...(s.document_ids ?? []), ...((s.payload?.pairs ?? []) as Row[]).flatMap(p => [Number(p.from), Number(p.to)])]))].filter(Boolean)
    const m: Record<number, Row> = {}
    for (let i = 0; i < ids.length; i += 200) {
      const { data: d } = await supabase.from('documents').select('id, title, ref_no, doc_date').in('id', ids.slice(i, i + 200)); (d ?? []).forEach((x: Row) => m[x.id] = x)
    }
    setDocs(m)
  }
  useEffect(() => {
    load(); supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''))
    supabase.from('documents').select('id', { count: 'exact', head: true }).then(({ count: c }) => setCount(c ?? 0))
  }, [])
  async function run() {
    setRunning(true); setMsg('')
    // The run can take a minute; suggestions are saved as they are made, so the list is also
    // refreshed while waiting, and the wait is capped so the page never hangs.
    const before = list.length
    const poll = setInterval(load, 8000)
    try {
      const call = supabase.functions.invoke('portal-insights', { body: {} })
      const cap = new Promise<{ data: null; error: Error }>(r => setTimeout(() => r({ data: null, error: new Error('timeout') }), 110000))
      const { data, error } = await Promise.race([call, cap]) as { data: any; error: any }
      if (error?.message === 'timeout') { await load(); setMsg('Still working on the server; new suggestions will appear here. Refresh in a minute.'); return }
      if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { /* keep */ } throw new Error(m) }
      const r = data as Row
      setMsg(r.note ?? (r.count ? `${r.count} new suggestion${r.count > 1 ? 's' : ''} from ${r.looked_at} documents.` : `Nothing new to suggest from ${r.looked_at} documents.`))
      load()
    } catch (e: any) { await load(); setMsg('Could not look across the register: ' + (e?.message ?? e) + (list.length > before ? ' (some suggestions were saved)' : '')) } finally { clearInterval(poll); setRunning(false) }
  }
  const open = list.filter(s => s.status === 'proposed'), old = list.filter(s => s.status !== 'proposed')
  return <>
    <Card><CardHead title="Suggestions" />
      <p style={{ marginTop: 0, lineHeight: 1.6 }}>The portal reads across the File Register ({count} documents) and points out series worth keeping together, subjects big enough for their own tab, documents that belong together, papers entered twice and gaps in a series. Nothing changes until you accept a suggestion. Run it again after each batch of uploads.</p>
      {msg && <div className="msg">{msg}</div>}
      {canAct && <div className="actions"><span style={{ flex: 1 }} /><Btn primary icon="spark" disabled={running} onClick={run}>{running ? 'Looking across the register… (up to a minute)' : 'Look across the register now'}</Btn></div>}
    </Card>
    <Card><CardHead title={`Open suggestions (${open.length})`} />
      {open.map(s => <Suggestion key={s.id} s={s} docs={docs} canAct={canAct} email={email} onDone={load} />)}
      {open.length === 0 && <Empty>No open suggestions.</Empty>}
    </Card>
    {old.length > 0 && <Card><CardHead title={`Decided (${old.length})`} action={showOld ? 'Hide' : 'Show'} onAction={() => setShowOld(!showOld)} />
      {showOld && old.map(s => <Suggestion key={s.id} s={s} docs={docs} canAct={false} email={email} onDone={load} />)}
    </Card>}
  </>
}
