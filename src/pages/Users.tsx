import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { Card, CardHead, Pill, Table, Sub } from '../ui'

const ROLES: Record<string, [string, string]> = { viewer: ['Viewer', 'Can read'], editor: ['Editor', 'Can add and edit'], admin: ['Administrator', 'Can also delete and manage access'] }

export default function Users() {
  const [rows, setRows] = useState<any[]>([])
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState('viewer'); const [err, setErr] = useState('')
  const load = () => supabase.from('app_users').select('*').order('email').then(({ data, error }) => { if (error) setErr(error.message); setRows(data ?? []) })
  useEffect(() => { load() }, [])
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!email.toLowerCase().trim().endsWith('@kiet.edu.pk')) { setErr('Use a @kiet.edu.pk address.'); return }
    const { error } = await supabase.from('app_users').upsert({ email: email.toLowerCase().trim(), full_name: name || null, role })
    if (error) setErr(error.message); else { setEmail(''); setName(''); load() }
  }
  async function del(e: string) { if (!confirm('Remove access for ' + e + '?')) return; const { error } = await supabase.from('app_users').delete().eq('email', e); if (error) setErr(error.message); load() }
  return <>
    <Card><CardHead title="Give access" />
      <form className="toolbar" onSubmit={add}>
        <input aria-label="KIET email" placeholder="name@kiet.edu.pk" value={email} onChange={e => setEmail(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
        <input aria-label="Full name" placeholder="Full name" value={name} onChange={e => setName(e.target.value)} style={{ flex: '1 1 200px', width: 'auto' }} />
        <select aria-label="Role" value={role} onChange={e => setRole(e.target.value)} style={{ flex: '0 1 170px', width: 'auto' }}>{Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn primary" type="submit">Add or update</button>
      </form>
      {err && <div className="msg err">{err}</div>}
      <p className="foot">After you add someone, they open the portal, choose "Create an account" with the same email, confirm it from their inbox, then sign in.</p>
    </Card>
    <Card><CardHead title="People with access" />
      <Table head={['Name', 'Email', 'Role', '']} min={600}>
        {rows.map(r => <tr key={r.email}><td><b>{r.full_name ?? '—'}</b></td><td>{r.email}</td><td><Pill tone={r.role === 'admin' ? 'purple' : r.role === 'editor' ? 'blue' : 'grey'}>{ROLES[r.role]?.[0] ?? r.role}</Pill><Sub>{ROLES[r.role]?.[1]}</Sub></td>
          <td style={{ textAlign: 'right' }}><button type="button" className="btn danger" style={{ height: 34 }} onClick={() => del(r.email)}>Remove</button></td></tr>)}
      </Table>
    </Card>
  </>
}
