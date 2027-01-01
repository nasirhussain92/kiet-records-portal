import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { WriteUp } from './WriteUp'
import { supabase, SITE_URL } from './supabase'
import { REGISTERS } from './config'

export type Row = Record<string, any>
export type Perms = { canWrite: boolean; isAdmin: boolean }

/** Loads one register and provides the add / edit modal used on every page. */
export function useRegister(regKey: string, perms: Perms) {
  const reg = REGISTERS[regKey]
  const [rows, setRows] = useState<Row[]>([])
  const [loaded, setLoaded] = useState(false)
  const [edit, setEdit] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  const [qr, setQr] = useState('')

  async function load() {
    // Read in pages: the server returns at most 1000 rows per request.
    const all: Row[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(reg.table).select(reg.select ?? '*').order(reg.order, { ascending: !!reg.asc, nullsFirst: false }).order('id', { ascending: false }).range(from, from + 999)
      if (error) { setErr(error.message); break }
      all.push(...((data ?? []) as Row[])); if (!data || data.length < 1000) break
    }
    setRows(all)
    setLoaded(true)
  }
  useEffect(() => { load() }, [regKey])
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
    if (!edit?.id || !confirm('Delete this entry permanently? This cannot be undone.')) return
    const res = await supabase.from(reg.table).delete().eq('id', edit.id)
    if (res.error) { setErr(res.error.message); return }
    setEdit(null); load()
  }
  const open = (r: Row) => { setErr(''); setEdit({ ...r }) }
  const add = (defaults: Row = {}) => { setErr(''); setEdit({ ...defaults }) }
  const { canWrite, isAdmin } = perms

  const modal = edit && (
    <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
      <div className="modal-h"><h3>{edit.id ? (canWrite ? 'Edit entry' : 'Entry') : 'New entry'}</h3><span>{reg.title}</span></div>
      <div className="form">
        {reg.fields.filter(f => !f.hidden).map(f => <div key={f.key} className={f.type === 'textarea' || f.key === 'title' || f.key === 'name' || f.key === 'partner' ? 'full' : ''}>
          <label htmlFor={'f-' + f.key}>{f.label}{f.required ? ' *' : ''}</label>
          {f.type === 'textarea' ? <><textarea id={'f-' + f.key} disabled={!canWrite} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })} /><WriteUp disabled={!canWrite} kind="general" value={edit[f.key] ?? ''} context={{ register: reg.title, field: f.label, title: edit.title ?? edit.name ?? edit.partner }} onUse={t => setEdit({ ...edit, [f.key]: t })} /></>
            : f.type === 'select' ? <select id={'f-' + f.key} disabled={!canWrite} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })}><option value="">—</option>{[...new Set([...(f.options ?? []), ...(edit[f.key] ? [edit[f.key]] : [])])].map(o => <option key={o}>{o}</option>)}</select>
              : <input id={'f-' + f.key} disabled={!canWrite} type={f.type === 'date' ? 'date' : 'text'} value={edit[f.key] ?? ''} onChange={e => setEdit({ ...edit, [f.key]: e.target.value })} />}
          {f.type === 'url' && edit[f.key] && <a href={edit[f.key]} target="_blank" rel="noreferrer" className="muted">Open link</a>}
        </div>)}
      </div>
      {qr && <div className="qrbox"><img src={qr} alt={'QR code for ' + edit.ref_no} width={110} height={110} /><div className="muted">QR verification code for <b>{edit.ref_no}</b>. Scanning it shows the reference, title, date, issuing office and status only.<br /><a href={qr} download={'QR-' + String(edit.ref_no).replace(/[^A-Za-z0-9-]+/g, '_') + '.png'}>Download QR</a></div></div>}
      {err && <div className="msg err">{err}</div>}
      <div className="actions">
        {isAdmin && edit.id && <button type="button" className="btn danger" onClick={remove}>Delete</button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={() => setEdit(null)}>Close</button>
        {canWrite && <button type="button" className="btn primary" onClick={save}>Save</button>}
      </div>
    </div></div>
  )
  return { reg, rows, loaded, err, load, open, add, modal }
}
