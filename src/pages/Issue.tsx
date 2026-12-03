import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { supabase, SITE_URL } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Mono, Sub, Table, Empty } from '../ui'
import { REGISTERS } from '../config'

const CATS = REGISTERS.documents.fields.find(f => f.key === 'category')!.options!

export default function Issue({ perms }: { perms: Perms }) {
  const ser = useRegister('ref_series', perms)
  const [f, setF] = useState<Row>({ series: '', title: '', category: 'Letter', date: new Date().toISOString().slice(0, 10), issued_by: 'Registrar, KIET', to: '', status: 'Draft' })
  const [done, setDone] = useState<Row | null>(null)
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!f.series && ser.rows[0]) setF(x => ({ ...x, series: ser.rows[0].code })) }, [ser.rows])
  const s = ser.rows.find(r => r.code === f.series)
  const preview = s ? s.prefix + String(s.next_no).padStart(s.pad, '0') : ''

  async function issue() {
    setErr('')
    if (!f.title.trim()) { setErr('Enter the subject of the document.'); return }
    if (!confirm(`Issue ${preview} for “${f.title}”? The number is reserved on the register at once.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('issue_reference', { p_series: f.series, p_title: f.title.trim(), p_category: f.category, p_doc_date: f.date || null, p_issued_by: f.issued_by || null, p_addressed_to: f.to || null, p_status: f.status })
    setBusy(false)
    if (error) { setErr(error.message); return }
    const r = (data as Row[])[0]
    setDone({ ...r, title: f.title })
    setQr(await QRCode.toDataURL(SITE_URL + '#/verify?ref=' + encodeURIComponent(r.ref_no), { margin: 1, width: 180 }))
    setF({ ...f, title: '', to: '' }); ser.load()
  }

  return <>
    <div className="row">
      <div className="col-main">
        <Card><CardHead title="Issue a reference number" />
          {!perms.canWrite ? <Empty>Only editors can issue numbers.</Empty> : <div className="form">
            <div><label htmlFor="i-s">Series</label><select id="i-s" value={f.series} onChange={e => setF({ ...f, series: e.target.value })}>{ser.rows.filter(r => r.active).map(r => <option key={r.code} value={r.code}>{r.code} · {r.description}</option>)}</select></div>
            <div><label>Number to be issued</label><div style={{ padding: '9px 0' }}><Mono>{preview || '—'}</Mono></div></div>
            <div className="full"><label htmlFor="i-t">Subject *</label><input id="i-t" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
            <div><label htmlFor="i-c">Type</label><select id="i-c" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div><label htmlFor="i-d">Date</label><input id="i-d" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
            <div><label htmlFor="i-b">Issued by</label><input id="i-b" value={f.issued_by} onChange={e => setF({ ...f, issued_by: e.target.value })} /></div>
            <div><label htmlFor="i-a">Addressed to</label><input id="i-a" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></div>
            <div><label htmlFor="i-st">Status</label><select id="i-st" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}><option>Draft</option><option>Issued</option></select></div>
          </div>}
          {err && <div className="msg err">{err}</div>}
          {perms.canWrite && <div className="actions"><span style={{ flex: 1 }} /><Btn icon="hash" primary disabled={busy || !s} onClick={issue}>Issue {preview}</Btn></div>}
          {done && <div className="qrbox">{qr && <img src={qr} alt={'QR code for ' + done.ref_no} width={110} height={110} />}<div><b>Issued: </b><Mono>{done.ref_no}</Mono><br /><span className="muted">{done.title}</span><br />
            {qr && <a href={qr} download={'QR-' + done.ref_no.replace(/[^A-Za-z0-9-]+/g, '_') + '.png'}>Download QR</a>} · <Link to={'/register?open=' + done.id}>Open on the register</Link> · <Link to={'/qr?ids=' + done.id}>Print label</Link></div></div>}
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="Series" {...(perms.isAdmin ? { action: 'Add series', onAction: () => ser.add({ next_no: 1, pad: 2 }) } : {})} />
          <Table head={['Series', 'Next']} min={280}>
            {ser.rows.map(r => <tr key={r.id} className={perms.isAdmin ? 'click' : ''} onClick={() => perms.isAdmin && ser.open(r)}>
              <td><b>{r.code}</b><Sub>{r.description}</Sub></td><td><Mono>{r.prefix}{String(r.next_no).padStart(r.pad, '0')}</Mono></td></tr>)}
          </Table>
          <p className="foot">Starting numbers were set from the last numbers seen in the records. Confirm them against the despatch register; an administrator can correct a series by clicking it.</p>
        </Card>
      </aside>
    </div>
    {ser.modal}
  </>
}
