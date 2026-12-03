import { useState } from 'react'
import { supabase } from '../supabase'
import { useRegister, type Perms, type Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Sub, Table, Empty } from '../ui'
import { Sheet, PrintBar } from '../print'

type FieldDef = { label: string; type: 'text' | 'date' | 'textarea' | 'select'; options?: string[]; required?: boolean }
const toLines = (f: FieldDef[]) => f.map(x => [x.label + (x.required ? ' *' : ''), x.type, (x.options ?? []).join(', ')].filter(Boolean).join(' | ')).join('\n')
const fromLines = (s: string): FieldDef[] => s.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [lab, type = 'text', opts = ''] = l.split('|').map(x => x.trim())
  const t = (['text', 'date', 'textarea', 'select'].includes(type) ? type : 'text') as FieldDef['type']
  return { label: lab.replace(/\s*\*$/, ''), required: /\*$/.test(lab), type: t, ...(t === 'select' ? { options: opts.split(',').map(x => x.trim()).filter(Boolean) } : {}) }
})

export default function Forms({ perms }: { perms: Perms }) {
  const { rows, open, add, modal, load } = useRegister('forms', perms)
  const [fill, setFill] = useState<Row | null>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [print, setPrint] = useState(false)
  const [design, setDesign] = useState<Row | null>(null)
  const [err, setErr] = useState('')

  async function saveDesign() {
    const { error } = await supabase.from('forms').update({ fields: fromLines(design!.text) }).eq('id', design!.id)
    if (error) { setErr(error.message); return }
    setDesign(null); load()
  }

  if (fill && print) return <>
    <PrintBar onBack={() => setPrint(false)} label="Print form" />
    <Sheet>
      <h3 className="ctr u" style={{ marginBottom: 2 }}>{fill.title.toUpperCase()}</h3>
      <p className="ctr" style={{ marginTop: 0 }}>{fill.office}{fill.code ? ' · Form ' + fill.code : ''}</p>
      <table className="grid form-print"><tbody>{(fill.fields as FieldDef[]).map((f, i) => <tr key={i}><th>{f.label}</th><td style={{ height: f.type === 'textarea' ? 90 : undefined }}>{vals[f.label] ?? ''}</td></tr>)}</tbody></table>
      <div className="sig two"><div>Signature of applicant<br /><br />Date: ____________</div><div>For office use<br /><br />Received by: ____________</div></div>
    </Sheet>
  </>

  return <>
    {fill ? <Card><CardHead title={fill.title} action="All forms" onAction={() => { setFill(null); setVals({}) }} />
      <p className="muted" style={{ marginTop: 0 }}>{fill.description} Fill in what you know; blank boxes print as lines to complete by hand.</p>
      <div className="form">{(fill.fields as FieldDef[]).map((f, i) => <div key={i} className={f.type === 'textarea' ? 'full' : ''}>
        <label htmlFor={'ff' + i}>{f.label}{f.required ? ' *' : ''}</label>
        {f.type === 'textarea' ? <textarea id={'ff' + i} value={vals[f.label] ?? ''} onChange={e => setVals({ ...vals, [f.label]: e.target.value })} />
          : f.type === 'select' ? <select id={'ff' + i} value={vals[f.label] ?? ''} onChange={e => setVals({ ...vals, [f.label]: e.target.value })}><option value="">—</option>{(f.options ?? []).map(o => <option key={o}>{o}</option>)}</select>
            : <input id={'ff' + i} type={f.type === 'date' ? 'date' : 'text'} value={vals[f.label] ?? ''} onChange={e => setVals({ ...vals, [f.label]: e.target.value })} />}
      </div>)}</div>
      <div className="actions"><span style={{ flex: 1 }} /><Btn onClick={() => setVals({})}>Clear</Btn><Btn icon="file" primary onClick={() => setPrint(true)}>Preview and print</Btn></div>
      <p className="foot">What you type here is not saved; it is only used to print the form.</p>
    </Card> : <Card><CardHead title="Forms library" {...(perms.canWrite ? { action: 'Add form', onAction: () => add({ status: 'Active' }) } : {})} />
      <Table head={['Form', 'Office', 'Fields', 'Status', '']} min={720}>
        {rows.map(r => <tr key={r.id}>
          <td><b>{r.title}</b><Sub>{r.code ? 'Form ' + r.code : ''}{r.description ? ' · ' + r.description : ''}</Sub></td>
          <td>{r.office}</td><td>{(r.fields ?? []).length}</td><td><Pill>{r.status ?? '—'}</Pill></td>
          <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
            <button type="button" className="btn" style={{ height: 34 }} onClick={() => { setFill(r); setVals({}) }}>Fill and print</button>{' '}
            {perms.canWrite && <><button type="button" className="btn" style={{ height: 34 }} onClick={() => { setErr(''); setDesign({ id: r.id, title: r.title, text: toLines(r.fields ?? []) }) }}>Fields</button>{' '}<button type="button" className="btn" style={{ height: 34 }} onClick={() => open(r)}>Details</button></>}
          </td></tr>)}
      </Table>
      {rows.length === 0 && <Empty>No forms yet.</Empty>}
    </Card>}
    {design && <div className="modal-bg" onClick={() => setDesign(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
      <div className="modal-h"><h3>Fields</h3><span>{design.title}</span></div>
      <p className="muted" style={{ marginTop: 0 }}>One field per line: <span className="mono">Label | type | options</span>. Types: text, date, textarea, select. Add * after a label to mark it required. Example: <span className="mono">Type of leave * | select | Casual, Earned, Medical</span></p>
      <textarea aria-label="Field list" rows={12} className="mono" value={design.text} onChange={e => setDesign({ ...design, text: e.target.value })} />
      {err && <div className="msg err">{err}</div>}
      <div className="actions"><span style={{ flex: 1 }} /><button type="button" className="btn" onClick={() => setDesign(null)}>Cancel</button><button type="button" className="btn primary" onClick={saveDesign}>Save fields</button></div>
    </div></div>}
    {modal}
  </>
}
