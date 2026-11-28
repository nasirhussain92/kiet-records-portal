import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

export default function Users() {
  const [rows, setRows] = useState<any[]>([])
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState('viewer'); const [err, setErr] = useState('')
  const load = () => supabase.from('app_users').select('*').order('email').then(({ data, error }) => { if (error) setErr(error.message); setRows(data ?? []) })
  useEffect(() => { load() }, [])
  async function add() {
    setErr(''); if (!email.toLowerCase().endsWith('@kiet.edu.pk')) { setErr('Use a @kiet.edu.pk address.'); return }
    const { error } = await supabase.from('app_users').upsert({ email: email.toLowerCase().trim(), full_name: name || null, role })
    if (error) setErr(error.message); else { setEmail(''); setName(''); load() }
  }
  async function del(e: string) { if (!confirm('Remove access for ' + e + '?')) return; const { error } = await supabase.from('app_users').delete().eq('email', e); if (error) setErr(error.message); load() }
  return (
    <div className="page"><h1>Users &amp; access</h1><p className="sub">Who can see and edit the portal. Viewers can read; editors can add and edit; admins can also delete and manage access.</p>
      <div className="card"><div className="toolbar">
        <input placeholder="name@kiet.edu.pk" value={email} onChange={e => setEmail(e.target.value)} />
        <input placeholder="Full name" value={name} onChange={e => setName(e.target.value)} />
        <select value={role} onChange={e => setRole(e.target.value)} style={{ maxWidth: 140 }}><option>viewer</option><option>editor</option><option>admin</option></select>
        <button className="primary" onClick={add}>Add / update</button></div>
        {err && <div className="msg err">{err}</div>}
        <table><thead><tr><th>Email</th><th>Name</th><th>Role</th><th></th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.email}><td>{r.email}</td><td>{r.full_name}</td><td>{r.role}</td><td><button className="danger" onClick={() => del(r.email)}>Remove</button></td></tr>)}</tbody></table>
      </div></div>
  )
}
