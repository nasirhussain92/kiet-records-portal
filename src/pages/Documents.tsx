import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, Btn, Pill, Mono, Empty } from '../ui'
import { Icon } from '../icons'
import { fmtDate } from '../util'
import { catTone } from './Dashboard'
import { viewDoc } from '../drive'

const TEXT = ['ref_no', 'title', 'category', 'issued_by', 'addressed_to', 'tags', 'notes', 'status', 'content_text']

function mark(text: string, words: string[]) {
  if (!words.length || !text) return text
  const re = new RegExp('(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig')
  return text.split(re).map((p, i) => i % 2 ? <mark key={i}>{p}</mark> : p)
}

export default function Documents({ perms }: { perms: Perms }) {
  const [sp, setSp] = useSearchParams()
  const { rows, open, add, modal } = useRegister('documents', perms)
  const [q, setQ] = useState(sp.get('q') ?? '')
  const [cats, setCats] = useState<string[]>([])
  const [sts, setSts] = useState<string[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  useEffect(() => { setQ(sp.get('q') ?? '') }, [sp])

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const count = (k: string, v: string) => rows.filter(r => (r[k] ?? '—') === v).length
  const catList = [...new Set(rows.map(r => r.category ?? '—'))].sort()
  const stList = [...new Set(rows.map(r => r.status ?? '—'))].sort()
  const hits = useMemo(() => rows.filter(r => {
    if (cats.length && !cats.includes(r.category ?? '—')) return false
    if (sts.length && !sts.includes(r.status ?? '—')) return false
    if (from && (!r.doc_date || r.doc_date.slice(0, 4) < from)) return false
    if (to && (!r.doc_date || r.doc_date.slice(0, 4) > to)) return false
    const hay = TEXT.map(k => String(r[k] ?? '')).join(' ').toLowerCase()
    return words.every(w => hay.includes(w))
  }), [rows, cats, sts, from, to, q])
  const tog = (arr: string[], set: (a: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v])
  const snippet = (r: Row) => [r.addressed_to && 'To: ' + r.addressed_to, r.issued_by && 'Issued by: ' + r.issued_by, r.notes].filter(Boolean).join(' · ')

  return <>
    <form className="toolbar" role="search" onSubmit={e => { e.preventDefault(); setSp(q.trim() ? { q: q.trim() } : {}) }}>
      <label className="bigsearch"><Icon n="search" s={18} /><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search documents</span>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by title, reference, office or notes" /></label>
      {perms.canWrite && <Btn icon="plus" primary onClick={() => add({ status: 'Issued' })}>Add document</Btn>}
      <Btn icon="hash" to="/register">File register</Btn>
    </form>
    <div className="row">
      <aside style={{ flex: '1 1 250px', minWidth: 0 }}><Card><div className="filters">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15, marginBottom: 10 }}><Icon n="filter" s={17} />Filters</div>
        <h4>Document type</h4>
        {catList.map(c => <label key={c} className="chk"><input type="checkbox" checked={cats.includes(c)} onChange={() => tog(cats, setCats, c)} /><span>{c}</span><small>{count('category', c)}</small></label>)}
        <h4>Status</h4>
        {stList.map(c => <label key={c} className="chk"><input type="checkbox" checked={sts.includes(c)} onChange={() => tog(sts, setSts, c)} /><span>{c}</span><small>{count('status', c)}</small></label>)}
        <h4>Year</h4>
        <div style={{ display: 'flex', gap: 8 }}>
          <label style={{ flex: 1, fontSize: 12, color: 'var(--mute)' }}>From<input inputMode="numeric" maxLength={4} value={from} onChange={e => setFrom(e.target.value)} placeholder="2021" /></label>
          <label style={{ flex: 1, fontSize: 12, color: 'var(--mute)' }}>To<input inputMode="numeric" maxLength={4} value={to} onChange={e => setTo(e.target.value)} placeholder="2026" /></label>
        </div>
        {(cats.length || sts.length || from || to) ? <button type="button" className="linkbtn card-act" style={{ marginTop: 14 }} onClick={() => { setCats([]); setSts([]); setFrom(''); setTo('') }}>Clear filters</button> : null}
      </div></Card></aside>
      <div style={{ flex: '999 1 520px', minWidth: 0 }}><Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, paddingBottom: 6, borderBottom: '1px solid var(--line)' }}>
          <span className="muted" style={{ fontSize: 14 }}><strong style={{ color: 'var(--ink)' }}>{hits.length} {hits.length === 1 ? 'result' : 'results'}</strong> in {rows.length} documents{words.length ? ' · searched titles, references and notes' : ''}</span>
          <span className="muted">Newest first</span>
        </div>
        {hits.map(r => <article key={r.id} className="result">
          <div className="tags"><Pill tone={catTone(r.category)}>{r.category ?? '—'}</Pill><Pill>{r.status ?? '—'}</Pill><span>{fmtDate(r.doc_date)}</span></div>
          <button type="button" className="t" onClick={() => open(r)}>{mark(r.title, words)}</button>
          {snippet(r) && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#3D4459' }}>{mark(snippet(r), words)}</p>}
          <div className="acts">
            {r.ref_no && <Mono>{mark(r.ref_no, words)}</Mono>}
            <button type="button" onClick={() => open(r)}><Icon n="eye" s={15} />Details{r.ref_no ? ' and QR' : ''}</button>
            {(r.file_path || r.drive_file_id) && <button type="button" onClick={() => viewDoc(r)}><Icon n="file" s={15} />View file</button>}
            {r.drive_url && <a href={r.drive_url} target="_blank" rel="noreferrer" title={r.drive_path ?? 'Opens only for accounts with access to the Drive folder'}><Icon n="folder" s={15} />Open on Drive</a>}
          </div>
        </article>)}
        {hits.length === 0 && <Empty>No documents match. Try fewer words or clear the filters.</Empty>}
      </Card></div>
    </div>
    {modal}
  </>
}
