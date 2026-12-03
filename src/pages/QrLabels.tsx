import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { supabase, SITE_URL } from '../supabase'
import type { Row } from '../useRegister'
import { Card, CardHead, Btn, Mono, Sub, Table, Empty } from '../ui'
import { PrintBar } from '../print'
import { fmtDate } from '../util'

export default function QrLabels() {
  const [sp] = useSearchParams()
  const [rows, setRows] = useState<Row[]>([])
  const [sel, setSel] = useState<number[]>((sp.get('ids') ?? '').split(',').filter(Boolean).map(Number))
  const [q, setQ] = useState('')
  const [codes, setCodes] = useState<Record<number, string>>({})
  const [print, setPrint] = useState(false)
  useEffect(() => { supabase.from('documents').select('id,ref_no,title,doc_date,status').not('ref_no', 'is', null).order('doc_date', { ascending: false }).then(({ data }) => setRows(data ?? [])) }, [])
  const list = useMemo(() => rows.filter(r => !q || (r.ref_no + ' ' + r.title).toLowerCase().includes(q.toLowerCase())), [rows, q])
  const chosen = rows.filter(r => sel.includes(r.id))
  async function go() {
    const c: Record<number, string> = {}
    for (const r of chosen) c[r.id] = await QRCode.toDataURL(SITE_URL + '#/verify?ref=' + encodeURIComponent(r.ref_no), { margin: 1, width: 240 })
    setCodes(c); setPrint(true)
  }
  if (print) return <>
    <PrintBar onBack={() => setPrint(false)} label="Print labels" />
    <div className="labels">{chosen.map(r => <div key={r.id} className="label"><img src={codes[r.id]} alt="" /><div><div className="mono">{r.ref_no}</div><div className="lt">{r.title}</div><div className="lv">Verify: scan, or visit the KIET Records Portal</div></div></div>)}</div>
  </>
  return <Card><CardHead title="QR labels" />
    <p style={{ marginTop: 0 }} className="muted">Choose documents with a reference number. Each label carries a QR code that opens the public verification page, which shows only the reference, title, date, issuing office and status.</p>
    <div className="toolbar" style={{ marginBottom: 12 }}>
      <label className="bigsearch" style={{ height: 42 }}><input type="search" aria-label="Filter documents" placeholder="Filter by reference or subject" value={q} onChange={e => setQ(e.target.value)} /></label>
      <Btn icon="qr" primary disabled={!chosen.length} onClick={go}>Prepare {chosen.length || ''} label{chosen.length === 1 ? '' : 's'}</Btn>
    </div>
    <Table head={['', 'Reference', 'Subject', 'Date']} min={640}>
      {list.map(r => <tr key={r.id} className="click" onClick={() => setSel(sel.includes(r.id) ? sel.filter(x => x !== r.id) : [...sel, r.id])}>
        <td style={{ width: 40 }}><input type="checkbox" aria-label={'Select ' + r.ref_no} checked={sel.includes(r.id)} readOnly style={{ width: 16, height: 16, accentColor: 'var(--navy)' }} /></td>
        <td style={{ maxWidth: 260 }}><Mono>{r.ref_no}</Mono></td><td><b>{r.title}</b><Sub>{r.status}</Sub></td><td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.doc_date)}</td></tr>)}
    </Table>
    {list.length === 0 && <Empty>No documents with a reference number.</Empty>}
  </Card>
}
