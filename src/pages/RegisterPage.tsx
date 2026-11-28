import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { supabase, SITE_URL } from '../supabase'
import { REGISTERS } from '../config'
import { fmtDate, statusTone } from '../util'

type Row = Record<string, any>
export default function RegisterPage({ regKey, canWrite, isAdmin }: { regKey: string; canWrite: boolean; isAdmin: boolean }) {
  const reg = REGISTERS[regKey]
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  const [qr, setQr] = useState('')

  async function load() {
    const { data, error } = await supabase.from(reg.table).select('*').order(reg.order, { ascending: !!reg.asc, nullsFirst: false })
    if (error) setErr(error.message); else setRows(data ?? [])
  }
  useEffect(() => { setQ(''); setEdit(null); load() }, [regKey])

  const listFields = reg.fields.filter(f => f.list)
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase(); if (!s) return rows
    return rows.filter(r => reg.fields.some(f => String(r[f.key] ?? '').toLowerCase().includes(s)))
  }, [rows, q, reg])

  useEffect(() => {
    if (regKey === 'documents' && edit?.ref_no) QRCode.toDataURL(SITE_URL + '#/verify?ref=' + encodeURIComponent(edit.ref_no), { margin: 1, width: 160 }).then(setQr)
    else setQr('')
  }, [edit, regKey])

  async function save() {
    if (!edit) return
    setErr('')
    const payload: Row = {}
    reg.fields.forEach(f => { const v = edit[f.key]; payload[f.key] = v === '' ? null : v })
    const missing = reg.fields.filter(f => f.required && !payload[f.key])
    if (missing.length) { setErr('Please fill: ' + missing.map(m => m.label).join(', ')); return }
    const res = edit.id ? await supabase.from(reg.table).update(payload).eq('id', edit.id) : await supabase.from(reg.table).insert(payload)
    if (res.error) { setErr(res.error.message); return }
    setEdit(null); load()
  }
  async function remove() {
    if (!edit?.id || !confirm('Delete this entry permanently?')) return
    const res = await supabase.from(reg.table).delete().eq('id', edit.id)
    if (res.error) { setErr(res.error.message); return }
    setEdit(null); load()
  }
  function cell(r: Row, k: string, type?: string) {
    const v = r[k]
    if (type === 'date') return fmtDate(v)
    if (k === 'status' && v) return <span className={'pill ' + statusTone(v)}>{v}</span>
    return v ?? ''
  }

  return (
    <div className="page">
      <h1>{reg.title}</h1><p className="sub">{reg.subtitle}</p>
      <div className="toolbar">
        <input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="muted">{filtered.length} of {rows.length}</span>
        <span style={{ flex: 1 }} />
        {canWrite && <button className="primary" onClick={() => setEdit({})}>+ Add</button>}
      </div>
      {err && !edit && <div className="msg err">{err}</div>}
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table><thead><tr>{listFields.map(f => <th key={f.key}>{f.label}</th>)}</tr></thead>
          <tbody>{filtered.map(r => <tr key={r.id} className="click" onClick={() => { setErr(''); setEdit({ ...r }) }}>{listFields.map(f => <td key={f.key}>{cell(r, f.key, f.type)}</td>)}</tr>)}</tbody></table>
        {filtered.length === 0 && <p className="muted" style={{ padding: 16 }}>No entries.</p>}
      </div>

      {edit && <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>{edit.id ? (canWrite ? 'Edit entry' : 'Entry') : 'New entry'} · {reg.title}</h3>
        <div className="form">
          {reg.fields.map(f => <div key={f.key} className={f.type === 'textarea' || f.key === 'title' || f.key === 'name' ? 'full' : ''}>
            <label>{f.label}{f.required ? ' *' : ''}</label>
            {f.type === 'textarea' ? <textarea disabled={!canWrite} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })} />
              : f.type === 'select' ? <select disabled={!canWrite} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })}><option value="">—</option>{[...new Set([...(f.options ?? []), ...(edit[f.key] ? [edit[f.key]] : [])])].map(o => <option key={o}>{o}</option>)}</select>
              : <input disabled={!canWrite} type={f.type === 'date' ? 'date' : 'text'} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })} />}
            {f.type === 'url' && edit[f.key] && <a href={edit[f.key]} target="_blank" rel="noreferrer" className="muted">Open link</a>}
          </div>)}
        </div>
        {qr && <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 14 }}><img src={qr} alt="QR" width={110} height={110} /><div className="muted">QR verification code for {edit.ref_no}. Anyone scanning it sees the reference, title, date, issuing office and status, and nothing else.<br /><a href={qr} download={'QR-' + String(edit.ref_no).replace(/[^A-Za-z0-9-]+/g, '_') + '.png'}>Download QR</a></div></div>}
        {err && <div className="msg err">{err}</div>}
        <div className="actions">
          {isAdmin && edit.id && <button className="danger" onClick={remove}>Delete</button>}
          <span style={{ flex: 1 }} />
          <button onClick={() => setEdit(null)}>Close</button>
          {canWrite && <button className="primary" onClick={save}>Save</button>}
        </div>
      </div></div>}
    </div>
  )
}
