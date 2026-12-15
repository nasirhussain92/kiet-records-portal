import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { Card, CardHead, Pill, Table, Sub } from '../ui'

const ROLES: Record<string, [string, string]> = { viewer: ['Viewer', 'Can read'], editor: ['Editor', 'Can add and edit'], admin: ['Administrator', 'Sees and manages everything, deletes, manages access'] }
const LEVELS: [string, string][] = [['', 'Default (from role)'], ['none', 'No access'], ['view', 'View only'], ['edit', 'View and edit']]
const LABEL: Record<string, string> = { none: 'No access', view: 'View', edit: 'Edit' }
const TONE: Record<string, string> = { none: 'red', view: 'grey', edit: 'blue' }

type Mod = { key: string; label: string; covers: string | null; default_access: string }
export default function Users() {
  const [MODS, setMods] = useState<Mod[]>([])
  const MODULES: [string, string, string][] = MODS.map(m => [m.key, m.label, m.covers ?? ''])
  const roleDefault = (role: string, m: string) => { const d = MODS.find(x => x.key === m)?.default_access ?? 'role'; return role === 'admin' ? 'edit' : d === 'none' ? 'none' : d === 'view' ? 'view' : role === 'editor' ? 'edit' : 'view' }
  const [rows, setRows] = useState<any[]>([])
  const [acc, setAcc] = useState<Record<string, Record<string, string>>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState('viewer'); const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  const load = async () => {
    const { data: pm } = await supabase.from('portal_modules').select('key, label, covers, default_access').order('sort'); setMods(pm ?? [])
    const { data, error } = await supabase.from('app_users').select('*').order('email'); if (error) setErr(error.message); setRows(data ?? [])
    const { data: a } = await supabase.from('user_module_access').select('email, module, access')
    const m: Record<string, Record<string, string>> = {}; (a ?? []).forEach((r: any) => { (m[r.email.toLowerCase()] ??= {})[r.module] = r.access }); setAcc(m)
  }
  useEffect(() => { load() }, [])
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!email.toLowerCase().trim().endsWith('@kiet.edu.pk')) { setErr('Use a @kiet.edu.pk address.'); return }
    const { error } = await supabase.from('app_users').upsert({ email: email.toLowerCase().trim(), full_name: name || null, role })
    if (error) setErr(error.message); else { setOpen(email.toLowerCase().trim()); setEmail(''); setName(''); load() }
  }
  async function del(e: string) {
    if (!confirm('Remove access for ' + e + '?')) return
    await supabase.from('user_module_access').delete().eq('email', e)
    const { error } = await supabase.from('app_users').delete().eq('email', e); if (error) setErr(error.message); load()
  }
  async function setRoleOf(e: string, r: string) { const { error } = await supabase.from('app_users').update({ role: r }).eq('email', e); if (error) setErr(error.message); load() }
  async function setLevel(e: string, m: string, v: string) {
    setErr(''); setOk('')
    const { error } = v ? await supabase.from('user_module_access').upsert({ email: e, module: m, access: v, updated_at: new Date().toISOString() })
      : await supabase.from('user_module_access').delete().eq('email', e).eq('module', m)
    if (error) setErr(error.message); else setOk('Saved. The change applies the next time this person opens the portal.')
    load()
  }
  async function setAll(e: string, v: string) {
    setErr(''); setOk('')
    const { error } = v ? await supabase.from('user_module_access').upsert(MODULES.map(([m]) => ({ email: e, module: m, access: v, updated_at: new Date().toISOString() })))
      : await supabase.from('user_module_access').delete().eq('email', e)
    if (error) setErr(error.message); else setOk('Saved.')
    load()
  }
  const eff = (r: any, m: string) => r.role === 'admin' ? 'edit' : acc[r.email.toLowerCase()]?.[m] ?? roleDefault(r.role, m)

  return <>
    <Card><CardHead title="Give access" />
      <form className="toolbar" onSubmit={add}>
        <input aria-label="KIET email" placeholder="name@kiet.edu.pk" value={email} onChange={e => setEmail(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
        <input aria-label="Full name" placeholder="Full name" value={name} onChange={e => setName(e.target.value)} style={{ flex: '1 1 200px', width: 'auto' }} />
        <select aria-label="Role" value={role} onChange={e => setRole(e.target.value)} style={{ flex: '0 1 170px', width: 'auto' }}>{Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn primary" type="submit">Add or update</button>
      </form>
      {err && <div className="msg err">{err}</div>}
      {ok && <div className="msg ok">{ok}</div>}
      <p className="foot">After you add someone, they open the portal, choose "Create an account" with the same email, confirm it from their inbox, then sign in. Then open "Module access" to choose what they see.</p>
    </Card>
    <Card><CardHead title="People with access" />
      <Table head={['Name', 'Email', 'Role', 'Modules', '']} min={820}>
        {rows.map(r => {
          const e = r.email.toLowerCase(), isOpen = open === e, admin = r.role === 'admin'
          const seen = MODULES.filter(([m]) => eff(r, m) !== 'none')
          return [<tr key={e}>
            <td><b>{r.full_name ?? '—'}</b></td><td>{r.email}</td>
            <td><select aria-label={'Role of ' + r.email} value={r.role} onChange={ev => setRoleOf(r.email, ev.target.value)} style={{ width: 'auto' }}>{Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select><Sub>{ROLES[r.role]?.[1]}</Sub></td>
            <td>{admin ? <Pill tone="purple">All modules</Pill> : <>{seen.length} of {MODULES.length}<Sub>{seen.map(([, l]) => l).join(', ') || 'None'}</Sub></>}</td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              {!admin && <button type="button" className="btn" style={{ height: 34, marginRight: 8 }} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e)}>{isOpen ? 'Close' : 'Module access'}</button>}
              <button type="button" className="btn danger" style={{ height: 34 }} onClick={() => del(r.email)}>Remove</button></td>
          </tr>,
          isOpen && !admin ? <tr key={e + '-m'}><td colSpan={5} style={{ background: 'var(--bg, #f7f7f9)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0 10px' }}>
              <b style={{ marginRight: 6 }}>Set all modules:</b>
              {LEVELS.map(([v, l]) => <button key={v || 'def'} type="button" className="btn" style={{ height: 32 }} onClick={() => setAll(r.email, v)}>{l}</button>)}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
              {MODULES.map(([m, l, covers]) => {
                const set = acc[e]?.[m] ?? '', now = eff(r, m)
                return <tr key={m} style={{ borderTop: '1px solid #e5e5ea' }}>
                  <td style={{ padding: '6px 4px' }}><b>{l}</b><Sub>{covers}</Sub></td>
                  <td style={{ padding: '6px 4px', width: 210 }}><select aria-label={l + ' access for ' + r.email} value={set} onChange={ev => setLevel(r.email, m, ev.target.value)}>
                    {LEVELS.map(([v, lab]) => <option key={v} value={v}>{v ? lab : `${lab}: ${LABEL[roleDefault(r.role, m)]}`}</option>)}</select></td>
                  <td style={{ padding: '6px 4px', width: 110, textAlign: 'right' }}><Pill tone={TONE[now]}>{LABEL[now]}</Pill></td>
                </tr>
              })}
            </tbody></table>
            <p className="foot">"No access" hides the module from the menu and the database will not return its data. Documents uploaded by anyone appear on the File Register and wherever they are linked, whatever the uploader's module access. Only Administrators can delete.</p>
          </td></tr> : null]
        })}
      </Table>
    </Card>
  </>
}
