import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import RegisterPage from './pages/RegisterPage'
import Verify from './pages/Verify'
import Users from './pages/Users'

const NAV = [
  ['Overview', [['/', 'Dashboard']]],
  ['Records', [['/documents', 'File Register'], ['/policies', 'Policies & Manuals']]],
  ['Governance', [['/committees', 'Committees'], ['/meetings', 'Meetings'], ['/accreditation', 'Accreditation']]],
  ['Institution', [['/events', 'Events & Conferences'], ['/mous', 'Linkages & MoUs']]],
] as const

export default function App() {
  const loc = useLocation()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [role, setRole] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!session) { setRole(null); return }
    supabase.from('app_users').select('role').eq('email', session.user.email ?? '').maybeSingle().then(({ data }) => setRole(data?.role ?? 'none'))
  }, [session])

  if (loc.pathname.startsWith('/verify')) return <Verify />
  if (!ready) return null
  if (!session) return <Login />

  const canWrite = role === 'admin' || role === 'editor'
  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><img src={import.meta.env.BASE_URL + 'kiet-logo.png'} alt="KIET" /><div><b>Records Portal</b><span>Registrar Secretariat</span></div></div>
        {NAV.map(([group, items]) => (
          <div key={group}><h6>{group}</h6>{items.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</div>
        ))}
        {role === 'admin' && <><h6>Admin</h6><NavLink to="/users">Users &amp; access</NavLink></>}
      </aside>
      <div className="main">
        <div className="banner">Test launch · data here is a working copy for review; signed documents stay on Google Drive.</div>
        <div className="top"><b>KIET Records Portal</b><span className="who">{session.user.email} · {role ?? '…'} &nbsp;<button onClick={() => supabase.auth.signOut()}>Sign out</button></span></div>
        {role === 'none' ? (
          <div className="page"><div className="card"><h3>Access pending</h3><p>Your account is signed in but has not been given access yet. Please ask the Registrar Secretariat (nhussain@kiet.edu.pk) to add {session.user.email}.</p></div></div>
        ) : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            {['documents', 'policies', 'committees', 'meetings', 'accreditation', 'mous', 'events'].map(k =>
              <Route key={k} path={'/' + k} element={<RegisterPage regKey={k} canWrite={canWrite} isAdmin={role === 'admin'} />} />)}
            <Route path="/users" element={<Users />} />
          </Routes>
        )}
      </div>
    </div>
  )
}
