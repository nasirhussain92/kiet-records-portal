import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../supabase'
import { fmtDate } from '../util'

export default function Verify() {
  const ref = new URLSearchParams(useLocation().search).get('ref') ?? ''
  const [row, setRow] = useState<any>(undefined)
  useEffect(() => { if (ref) supabase.rpc('verify_document', { p_ref: ref }).then(({ data }) => setRow((data as any[])?.[0] ?? null)); else setRow(null) }, [ref])
  return (
    <div style={{ padding: 16 }}><div className="verify">
      <img src={import.meta.env.BASE_URL + 'kiet-logo.png'} alt="KIET" style={{ height: 64 }} />
      <h2>Document verification</h2>
      <p className="muted">Karachi Institute of Economics &amp; Technology · Registrar Secretariat</p>
      {row === undefined && <p>Checking…</p>}
      {row === null && <p><span className="pill red">Not found</span><br /><br />No document with reference <b>{ref || '—'}</b> is on the KIET register. Please contact the Registrar Secretariat.</p>}
      {row && <div style={{ textAlign: 'left' }}>
        <p style={{ textAlign: 'center' }}><span className="pill green">Verified · on the KIET register</span></p>
        <table><tbody>
          <tr><th>Reference</th><td>{row.ref_no}</td></tr><tr><th>Title</th><td>{row.title}</td></tr>
          <tr><th>Type</th><td>{row.category}</td></tr><tr><th>Date</th><td>{fmtDate(row.doc_date)}</td></tr>
          <tr><th>Issued by</th><td>{row.issued_by}</td></tr><tr><th>Status</th><td>{row.status}</td></tr>
        </tbody></table></div>}
    </div></div>
  )
}
