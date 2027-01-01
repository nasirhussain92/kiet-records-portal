import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useRegister, type Perms } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Chip, Stat, Empty } from '../ui'
import { Icon } from '../icons'
import { fmtDate } from '../util'
import { catTone } from './Dashboard'
import { openFile } from '../files'
import { supabase } from '../supabase'
import { driveStatus, sendToDrive, sendPending, viewDoc } from '../drive'

export default function FileRegister({ perms }: { perms: Perms }) {
  const [sp, setSp] = useSearchParams()
  const { rows, loaded, open, add, modal, load } = useRegister('documents', perms)
  const [sup, setSup] = useState<Record<number, { n: number; waiting: number }>>({})
  useEffect(() => { supabase.from('document_files').select('document_id, file_path, drive_file_id').then(({ data }) => { const m: Record<number, { n: number; waiting: number }> = {}; (data ?? []).forEach((x: any) => { const e = (m[x.document_id] ??= { n: 0, waiting: 0 }); e.n++; if (x.file_path && !x.drive_file_id) e.waiting++ }); setSup(m) }) }, [rows])
  const [cat, setCat] = useState('All')
  const [q, setQ] = useState('')
  const [yr, setYr] = useState('All')
  const [show, setShow] = useState(200)
  const [drive, setDrive] = useState<{ connected: boolean } | null>(null)
  const [dmsg, setDmsg] = useState('')
  const [dbusy, setDbusy] = useState<number | 'all' | null>(null)
  useEffect(() => { driveStatus().then(setDrive) }, [])

  useEffect(() => {
    if (!loaded) return
    const id = sp.get('open'); const nw = sp.get('new')
    if (id) { const r = rows.find(x => String(x.id) === id); if (r) open(r) }
    if (nw && perms.canWrite) add({ status: 'Issued' })
    if (id || nw) setSp({}, { replace: true })
  }, [loaded])

  const cats = ['All', ...new Set(rows.map(r => r.category).filter(Boolean))]
  const years = ['All', ...[...new Set(rows.map(r => r.doc_date?.slice(0, 4)).filter(Boolean))].sort().reverse(), ...(rows.some(r => !r.doc_date) ? ['No date'] : [])]
  const list = useMemo(() => rows.filter(r => (cat === 'All' || r.category === cat) &&
    (yr === 'All' || (yr === 'No date' ? !r.doc_date : r.doc_date?.startsWith(yr))) &&
    (!q || [r.ref_no, r.title, r.issued_by, r.addressed_to, r.physical_location, r.tags].join(' ').toLowerCase().includes(q.toLowerCase()))), [rows, cat, q, yr])
  useEffect(() => setShow(200), [cat, q, yr])
  const withRef = rows.filter(r => r.ref_no).length
  const year = String(new Date().getFullYear())
  const thisYear = rows.filter(r => r.doc_date?.startsWith(year)).length

  return <>
    <div className="toolbar">
      {cats.map(c => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{c}</Chip>)}
      <div className="grow">{perms.canWrite && <><Btn icon="upload" primary to="/intake">Upload</Btn><Btn icon="hash" to="/issue">Issue a number</Btn><Btn icon="plus" onClick={() => add({ status: 'Issued' })}>Add an existing document</Btn></>}</div>
    </div>
    <div className="stats">
      <Stat label="Entries on register" value={rows.length} note={`${withRef} with a reference number`} icon="hash" />
      <Stat label={`Entries in ${year}`} value={thisYear} note="By document date" icon="cal" />
      <Stat label="Without a reference" value={rows.length - withRef} note="Notices and drafts" icon="alert" />
      <Stat label="QR verifiable" value={withRef} note="Public check by reference" icon="qr" />
    </div>
    {(() => { const waiting = rows.filter(r => r.file_path && !r.drive_file_id).length + Object.values(sup).reduce((a, x) => a + x.waiting, 0)
      if (!drive) return null
      if (!drive.connected) return <div className="msg">Google Drive is not connected yet. Uploaded files are kept in the portal until it is; they will then be filed on the Records Shared Drive.</div>
      return (waiting > 0 || dmsg) ? <div className="msg">{waiting > 0 && <>{waiting} file{waiting === 1 ? '' : 's'} not yet on Google Drive. {perms.canWrite && <button type="button" className="linkbtn" disabled={dbusy !== null} onClick={async () => {
        setDbusy('all'); setDmsg('')
        try { let left = waiting, n = 0; while (left > 0 && n < 40) { const r = await sendPending(); left = r.remaining; n++; const bad = (r.done ?? []).filter((x: any) => x.error); if (bad.length) { setDmsg('Some files could not be filed: ' + bad[0].error); break } } if (left === 0) setDmsg('All files are filed on Google Drive.') }
        catch (e: any) { setDmsg('Could not file on Google Drive: ' + e.message) } finally { setDbusy(null); load() }
      }}>{dbusy === 'all' ? 'Filing…' : 'File them all on Drive'}</button>}</>} {dmsg}</div> : null })()}
    <Card><CardHead title="File register" />
      <label className="bigsearch" style={{ marginBottom: 12, height: 42 }}><Icon n="search" s={17} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Filter by reference, subject, office or where the paper is kept" aria-label="Filter register" /></label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}><label htmlFor="fr-y" className="muted" style={{ fontSize: 13 }}>Year</label>
        <select id="fr-y" value={yr} onChange={e => setYr(e.target.value)} style={{ width: 'auto' }}>{years.map(y => <option key={y}>{y}</option>)}</select>
        <span className="muted" style={{ fontSize: 13 }}>{list.length} of {rows.length} entries</span></div>
      <Table head={['Reference', 'Subject', 'Date', 'Issued by', 'Type', 'Status', 'File', '']} min={960}>
        {list.slice(0, show).map(r => <tr key={r.id} className="click" onClick={() => open(r)}>
          <td style={{ maxWidth: 240 }}>{r.ref_no ? <Mono>{r.ref_no}</Mono> : <span className="muted">—</span>}</td>
          <td><b>{r.title}</b>{r.addressed_to && <Sub>To: {r.addressed_to}</Sub>}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.doc_date)}</td>
          <td>{r.issued_by}</td>
          <td><Pill tone={catTone(r.category)}>{r.category ?? '—'}</Pill></td>
          <td><Pill>{r.status ?? '—'}</Pill></td>
          <td onClick={e => e.stopPropagation()}>{r.drive_file_id ? <><button type="button" className="linkbtn" title={r.drive_path ?? r.file_name} onClick={() => viewDoc(r)}><Icon n="file" s={15} /> View</button>{r.drive_url && <a href={r.drive_url} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }} title={'On Google Drive: ' + (r.drive_path ?? '')}><Icon n="folder" s={15} /> Drive</a>}</> : r.file_path ? <><button type="button" className="linkbtn" title={r.file_name} onClick={() => openFile(r.file_path)}><Icon n="file" s={15} /> View</button>{drive?.connected && perms.canWrite && <button type="button" className="linkbtn" style={{ marginLeft: 8 }} disabled={dbusy !== null} onClick={async () => { setDbusy(r.id); setDmsg(''); try { await sendToDrive(r.id) } catch (e: any) { setDmsg('Could not file on Google Drive: ' + e.message) } finally { setDbusy(null); load() } }}>{dbusy === r.id ? 'Filing…' : 'Send to Drive'}</button>}</> : r.drive_url ? <a href={r.drive_url} target="_blank" rel="noreferrer"><Icon n="folder" s={15} /> Drive</a> : perms.canWrite ? <Link to={'/intake?attach=' + r.id} title="Upload the signed copy or scan of this entry"><Icon n="upload" s={15} /> Attach file</Link> : <span className="muted">—</span>}{sup[r.id] ? <Link to={'/doc/' + r.id} style={{ display: 'block', fontSize: 13, marginTop: 2 }}>+{sup[r.id].n} supporting</Link> : null}</td>
          <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}><Link to={'/doc/' + r.id}>{r.impact_at ? 'Affects…' : 'Check impact'}</Link></td>
        </tr>)}
      </Table>
      {list.length > show && <div className="actions"><Btn onClick={() => setShow(show + 300)}>Show more ({list.length - show} left)</Btn></div>}
      {list.length === 0 && <Empty>No entries.</Empty>}
      <p className="foot">Click an entry to see its details and download its QR verification code. Use “Issue a number” to reserve the next number in a series; existing documents can be entered with the number they already carry.</p>
    </Card>
    {modal}
  </>
}
