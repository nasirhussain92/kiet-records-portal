import { useState } from 'react'
import { useRegister, type Perms } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, Sub, Table, Empty } from '../ui'
import { Icon } from '../icons'
import { REGISTERS } from '../config'

export default function Policies({ perms }: { perms: Perms }) {
  const { rows, open, add, modal } = useRegister('policies', perms)
  const [book, setBook] = useState<string | null>(null)
  const books = REGISTERS.policies.fields.find(f => f.key === 'category')!.options!
  const list = rows.filter(r => !book || r.category === book)

  return <>
    <div className="toolbar">
      <span className="muted" style={{ fontSize: 14 }}>Pick a book to see what is placed in it.</span>
      <div className="grow">{perms.canWrite && <Btn icon="plus" primary onClick={() => add({ status: 'In force', category: book ?? undefined })}>Add policy</Btn>}</div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
      {books.map(b => {
        const items = rows.filter(r => r.category === b)
        const live = items.filter(r => r.status === 'In force').length
        const on = book === b
        return <button key={b} type="button" onClick={() => setBook(on ? null : b)} className="card" style={{ textAlign: 'left', display: 'flex', gap: 14, alignItems: 'flex-start', cursor: 'pointer', borderColor: on ? 'var(--navy)' : undefined, boxShadow: on ? '0 0 0 3px rgba(34,50,122,.08)' : undefined }}>
          <div style={{ width: 42, height: 54, borderRadius: '4px 8px 8px 4px', background: on ? 'var(--navy)' : 'var(--navy-d)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderLeft: '4px solid var(--gold)' }}><Icon n="book" s={18} /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}><b style={{ fontSize: 15 }}>{b}</b><span className="muted">{items.length} {items.length === 1 ? 'policy' : 'policies'} · {live} in force</span></div>
        </button>
      })}
    </div>
    <Card><CardHead title={book ? `Policies in ${book}` : 'All policies'} {...(book ? { action: 'Show all', onAction: () => setBook(null) } : {})} />
      <Table head={['Policy', 'Reference', 'Year', 'Placed in', 'Status']} min={760}>
        {list.map(r => <tr key={r.id} className="click" onClick={() => open(r)}>
          <td><b>{r.title}</b>{((r.approved_by && r.approved_by !== '—') || r.notes) && <Sub>{r.approved_by && r.approved_by !== '—' ? 'Approved by ' + r.approved_by : r.notes}</Sub>}</td>
          <td>{r.ref_no ? <Mono>{r.ref_no}</Mono> : <span className="muted">—</span>}</td>
          <td>{r.year}</td><td>{r.category}</td><td><Pill>{r.status ?? '—'}</Pill></td>
        </tr>)}
      </Table>
      {list.length === 0 && <Empty>Nothing placed in this book yet.</Empty>}
      <p className="foot">Reading, versions and placing a policy at its section of the Codebook come in a later phase. For now each entry links to its file on Drive.</p>
    </Card>
    {modal}
  </>
}
