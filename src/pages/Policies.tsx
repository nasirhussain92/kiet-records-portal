import { useEffect, useState } from 'react'
import { WriteUp } from '../WriteUp'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Empty, KV, Timeline } from '../ui'
import { Icon } from '../icons'
import { REGISTERS } from '../config'
import { fmtDate } from '../util'

const secKey = (s?: string | null) => (s ?? '~').split(/[.\s]/).map(x => x.padStart(4, '0')).join('.')

export default function Policies({ perms }: { perms: Perms }) {
  const { rows, open, add, modal, load } = useRegister('policies', perms)
  const [book, setBook] = useState<string | null>(null)
  const [selId, setSelId] = useState<number | null>(null)
  const [versions, setVersions] = useState<Row[]>([])
  const [pub, setPub] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  const books = REGISTERS.policies.fields.find(f => f.key === 'category')!.options!
  const list = rows.filter(r => !book || r.category === book).sort((a, b) => book ? secKey(a.section).localeCompare(secKey(b.section)) : 0)
  const sel = rows.find(r => r.id === selId) ?? null

  useEffect(() => { if (selId) supabase.from('policy_versions').select('*').eq('policy_id', selId).order('recorded_at', { ascending: false }).then(({ data }) => setVersions(data ?? [])); else setVersions([]) }, [selId, rows])

  function startPublish(p: Row) {
    const last = versions[0]?.version
    const next = last ? String(Math.floor(parseFloat(last) || 1) + 1) + '.0' : (p.version || '1.0')
    setErr(''); setPub({ book: p.category ?? book ?? books[0], section: p.section ?? '', version: next, effective: new Date().toISOString().slice(0, 10), note: '', url: p.drive_url ?? '' })
  }
  async function publish() {
    if (!sel || !pub) return
    if (!pub.version.trim()) { setErr('Enter a version.'); return }
    const v = await supabase.from('policy_versions').insert({ policy_id: sel.id, version: pub.version.trim(), change_note: pub.note || null, effective_from: pub.effective || null, drive_url: pub.url || null })
    if (v.error) { setErr(v.error.message); return }
    const u = await supabase.from('policies').update({ category: pub.book, section: pub.section || null, version: pub.version.trim(), published_on: pub.effective || null, status: 'In force', drive_url: pub.url || sel.drive_url || null }).eq('id', sel.id)
    if (u.error) { setErr(u.error.message); return }
    setPub(null); setBook(pub.book); load()
  }

  return <>
    <div className="toolbar">
      <span className="muted" style={{ fontSize: 14 }}>Pick a book to see its policies in section order.</span>
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ status: 'Draft', category: book ?? undefined })}>Add policy</Btn>}</div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
      {books.map(b => {
        const items = rows.filter(r => r.category === b)
        const live = items.filter(r => r.status === 'In force').length
        const on = book === b
        return <button key={b} type="button" onClick={() => { setBook(on ? null : b); setSelId(null) }} className="card" style={{ textAlign: 'left', display: 'flex', gap: 14, alignItems: 'flex-start', cursor: 'pointer', borderColor: on ? 'var(--navy)' : undefined, boxShadow: on ? '0 0 0 3px rgba(34,50,122,.08)' : undefined }}>
          <div style={{ width: 42, height: 54, borderRadius: '4px 8px 8px 4px', background: on ? 'var(--navy)' : 'var(--navy-d)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderLeft: '4px solid var(--gold)' }}><Icon n="book" s={18} /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}><b style={{ fontSize: 15 }}>{b}</b><span className="muted">{items.length} {items.length === 1 ? 'policy' : 'policies'} · {live} in force</span></div>
        </button>
      })}
    </div>
    <div className="row">
      <div className="col-main"><Card><CardHead title={book ? `Contents of ${book}` : 'All policies'} {...(book ? { action: 'Show all', onAction: () => setBook(null) } : {})} />
        <Table head={book ? ['Section', 'Policy', 'Version', 'Status'] : ['Policy', 'Reference', 'Placed in', 'Status']} min={640}>
          {list.map(r => <tr key={r.id} className={'click' + (selId === r.id ? ' sel' : '')} onClick={() => setSelId(r.id)}>
            {book ? <><td style={{ whiteSpace: 'nowrap' }}>{r.section ?? <span className="muted">—</span>}</td><td><b>{r.title}</b>{r.ref_no && <Sub>{r.ref_no}</Sub>}</td><td>{r.version ?? '—'}</td></>
              : <><td><b>{r.title}</b><Sub>{r.year ?? ''}{r.approved_by && r.approved_by !== '—' ? ' · Approved by ' + r.approved_by : ''}</Sub></td><td>{r.ref_no ? <Mono>{r.ref_no}</Mono> : <span className="muted">—</span>}</td><td>{r.category}</td></>}
            <td><Pill>{r.status ?? '—'}</Pill></td></tr>)}
        </Table>
        {list.length === 0 && <Empty>Nothing placed in this book yet.</Empty>}
      </Card></div>
      <aside className="col-side">
        {sel ? <Card><CardHead title={sel.title} action={perms.canWrite ? 'Edit' : 'Details'} onAction={() => open(sel)} />
          <KV k="Placed in">{sel.category ?? '—'}{sel.section ? ', section ' + sel.section : ''}</KV>
          <KV k="Version">{sel.version ?? '—'}{sel.published_on ? ' · in force from ' + fmtDate(sel.published_on) : ''}</KV>
          <KV k="Status"><Pill>{sel.status ?? '—'}</Pill></KV>
          <KV k="Approved by">{sel.approved_by ?? '—'}</KV>
          {sel.drive_url && <KV k="Document"><a href={sel.drive_url} target="_blank" rel="noreferrer">Open on Drive</a></KV>}
          {perms.canWrite && <div style={{ marginTop: 14 }}><Btn icon="upload" primary onClick={() => startPublish(sel)}>{sel.status === 'In force' ? 'Record a revised version' : 'Publish into the book'}</Btn></div>}
          <h4 style={{ margin: '18px 0 8px', fontSize: 13 }}>Version history</h4>
          {versions.length ? <Timeline items={versions.map((v, i) => ({ date: fmtDate(v.effective_from) || fmtDate(v.recorded_at?.slice(0, 10)), title: 'Version ' + v.version, text: [v.change_note, v.recorded_by ? 'Recorded by ' + v.recorded_by : ''].filter(Boolean).join(' · '), label: i === 0 ? 'Current' : 'Earlier', tone: i === 0 ? 'green' : 'grey' }))} /> : <Empty>No versions recorded yet.</Empty>}
        </Card> : <Card><CardHead title="Policy details" /><Empty>Click a policy to see its versions or publish it into its book.</Empty></Card>}
      </aside>
    </div>
    {pub && sel && <div className="modal-bg" onClick={() => setPub(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
      <div className="modal-h"><h3>Publish into the book</h3><span>{sel.title}</span></div>
      <div className="form">
        <div><label htmlFor="p-b">Book</label><select id="p-b" value={pub.book} onChange={e => setPub({ ...pub, book: e.target.value })}>{books.map(b => <option key={b}>{b}</option>)}</select></div>
        <div><label htmlFor="p-s">Section (e.g. 4.2)</label><input id="p-s" value={pub.section} onChange={e => setPub({ ...pub, section: e.target.value })} /></div>
        <div><label htmlFor="p-v">Version</label><input id="p-v" value={pub.version} onChange={e => setPub({ ...pub, version: e.target.value })} /></div>
        <div><label htmlFor="p-e">In force from</label><input id="p-e" type="date" value={pub.effective} onChange={e => setPub({ ...pub, effective: e.target.value })} /></div>
        <div className="full"><label htmlFor="p-u">Drive link of the approved text</label><input id="p-u" value={pub.url} onChange={e => setPub({ ...pub, url: e.target.value })} /></div>
        <div className="full"><label htmlFor="p-n">What changed / approval</label><textarea id="p-n" value={pub.note} placeholder="e.g. Adopted by the Academic Council, Resolution No. AC-56/43" onChange={e => setPub({ ...pub, note: e.target.value })} /><WriteUp kind="general" value={pub.note} context={{ field: "What changed / approval of a policy version" }} onUse={t => setPub({ ...pub, note: t })} /></div>
      </div>
      <p className="muted">The policy is marked In force, placed at this section of the book, and this version is added to its history.</p>
      {err && <div className="msg err">{err}</div>}
      <div className="actions"><span style={{ flex: 1 }} /><button type="button" className="btn" onClick={() => setPub(null)}>Cancel</button><button type="button" className="btn primary" onClick={publish}>Publish</button></div>
    </div></div>}
    {modal}
  </>
}
