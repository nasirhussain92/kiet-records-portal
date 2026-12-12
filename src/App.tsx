import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { Icon } from './icons'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Documents from './pages/Documents'
import FileRegister from './pages/FileRegister'
import Policies from './pages/Policies'
import Committees from './pages/Committees'
import Committee from './pages/Committee'
import Meetings from './pages/Meetings'
import Accreditation from './pages/Accreditation'
import Linkages from './pages/Linkages'
import Calendars from './pages/Calendars'
import Convocation from './pages/Convocation'
import Events from './pages/Events'
import Verify from './pages/Verify'
import Users from './pages/Users'
import Meeting from './pages/Meeting'
import Issue from './pages/Issue'
import QrLabels from './pages/QrLabels'
import Forms from './pages/Forms'
import Navttc from './pages/Navttc'
import { NAVTTC_USERS } from './config'

type Item = [icon: string, label: string, to: string | null]
const NAV: [string, Item[]][] = [
  ['', [['home', 'Dashboard', '/'], ['upload', 'Upload & Intake', null], ['bell', 'Alerts', null]]],
  ['Records', [['docs', 'Documents', '/documents'], ['megaphone', 'Notifications & Notices', null], ['book', 'Policies & Manuals', '/policies'], ['file', 'Forms', '/forms'], ['hash', 'File Register', '/register'], ['plus', 'Issue a Number', '/issue']]],
  ['Governance', [['cal', 'Meetings', '/meetings'], ['users', 'Committees', '/committees'], ['award', 'Accreditation', '/accreditation']]],
  ['Institution', [['cal', 'Calendars', '/calendars'], ['mic', 'Events & Conferences', '/events'], ['cap', 'Convocation', '/convocation'], ['trophy', 'Achievements', null], ['news', 'Press Gallery', null], ['link', 'Linkages & MoUs', '/mous']]],
  ['', [['spark', 'Ask the Records', null]]],
]
const TITLES: [RegExp, string, string][] = [
  [/^\/$/, 'Dashboard', ''],
  [/^\/documents/, 'Documents', 'Search across letters, notifications, minutes and incoming correspondence'],
  [/^\/register/, 'File Register', 'One place for every reference number'],
  [/^\/issue/, 'Issue a Number', 'Reserve the next reference number and enter the document on the register'],
  [/^\/qr/, 'QR Labels', 'Print verification labels for documents on the register'],
  [/^\/forms/, 'Forms', 'Forms library: fill in and print'],
  [/^\/meetings\/.+/, 'Meeting', 'Notice, agenda, attendance and minutes'],
  [/^\/calendars/, 'Calendars', 'Academic calendar, holidays and key dates'],
  [/^\/convocation/, 'Convocation', 'Dates, committees, duties and preparatory meetings'],
  [/^\/policies/, 'Policies & Manuals', 'Codebook, manuals and every individual policy, with status'],
  [/^\/committees\/.+/, 'Committee', 'Committee workspace: notification, members and meetings'],
  [/^\/committees/, 'Committees', 'Every committee, its members, meetings and minutes'],
  [/^\/meetings/, 'Meetings Register', 'All statutory and committee meetings, past and upcoming'],
  [/^\/accreditation/, 'Accreditation Journal', 'Status, visits and decisions for every program and body'],
  [/^\/mous/, 'Linkages & MoUs', 'Agreements with universities, bodies and industry, with terms and renewal dates'],
  [/^\/events/, 'Events & Conferences', 'Conferences, seminars, workshops, guest sessions and sports'],
  [/^\/navttc/, 'NAVTTC', 'Skills-training programs, trades and NSIS candidate lists · restricted'],
  [/^\/users/, 'Users & Roles', 'Who can sign in, and what each person can do'],
]
const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', editor: 'Editor', viewer: 'Viewer', none: 'Access pending' }

export default function App() {
  const loc = useLocation()
  const nav = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [role, setRole] = useState<string | null>(null)
  const [name, setName] = useState<string>('')
  const [q, setQ] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!session) { setRole(null); return }
    supabase.from('app_users').select('role, full_name').eq('email', session.user.email ?? '').maybeSingle()
      .then(({ data }) => { setRole(data?.role ?? 'none'); setName(data?.full_name ?? '') })
  }, [session])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])

  if (loc.pathname.startsWith('/verify')) return <Verify />
  if (!ready) return null
  if (!session) return <Login />

  const navttc = NAVTTC_USERS.includes((session.user.email ?? '').toLowerCase())
  const perms = { canWrite: role === 'admin' || role === 'editor', isAdmin: role === 'admin' }
  const [, title, subtitle] = TITLES.find(([re]) => re.test(loc.pathname)) ?? [null, 'KIET Records Portal', '']
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const display = name || session.user.email || ''
  const initials = (name || session.user.email || '?').replace(/^(Mr|Ms|Mrs|Dr|Prof)\.?\s+/i, '').split(/[\s.@]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')

  return (
    <div className="layout">
      <nav className="side" aria-label="Main">
        <div className="brand"><div className="brand-l">KIET</div><div><b>Records Portal</b><span>Registrar Secretariat</span></div></div>
        <div className="nav">
          {NAV.map(([group, items], gi) => <div key={gi} style={{ display: 'contents' }}>
            {group ? <h6>{group}</h6> : <span style={{ height: 6 }} />}
            {items.map(([ic, label, to]) => to
              ? <NavLink key={label} to={to} end={to === '/'}><Icon n={ic} /><span>{label}</span></NavLink>
              : <span key={label} className="soon" title="Coming in a later phase"><Icon n={ic} /><span>{label}</span><em>Soon</em></span>)}
          </div>)}
        </div>
        <div className="nav">
          <h6>Administration</h6>
          {navttc ? <NavLink to="/navttc"><Icon n="shield" /><span>NAVTTC</span></NavLink> : null}
          <NavLink to="/qr"><Icon n="qr" /><span>QR Labels</span></NavLink>
          {perms.isAdmin ? <NavLink to="/users"><Icon n="users" /><span>Users &amp; Roles</span></NavLink> : null}
        </div>
        <div className="side-foot"><b><Icon n="folder" s={16} />Google Drive</b>Signed files stay in the Secretariat&#39;s Drive. The portal keeps the index and links.</div>
      </nav>
      <div className="main">
        <header className="topbar">
          <div className="ttl"><h1>{title}</h1><span>{subtitle || today}</span></div>
          <form className="search" role="search" onSubmit={e => { e.preventDefault(); nav('/documents?q=' + encodeURIComponent(q.trim())) }}>
            <Icon n="search" s={17} />
            <label htmlFor="gsearch" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search records</label>
            <input id="gsearch" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search letters, notifications, reference numbers…" />
          </form>
          <span className="tag-test">Test launch</span>
          <div className="who">
            <div className="avatar" aria-hidden="true">{initials}</div>
            <div className="who-t"><b>{display}</b><span>{ROLE_LABEL[role ?? ''] ?? '…'}</span></div>
            <button type="button" className="iconbtn" title="Sign out" aria-label="Sign out" onClick={() => supabase.auth.signOut()}><Icon n="lock" s={17} /></button>
          </div>
        </header>
        {role === 'none' ? (
          <main className="content"><section className="card"><div className="card-head"><h2>Access pending</h2></div><p style={{ margin: 0, lineHeight: 1.6 }}>You are signed in as {session.user.email}, but this account has not been given access yet. Please ask the Registrar Secretariat (nhussain@kiet.edu.pk) to add you.</p></section></main>
        ) : role === null ? null : (
          <main className="content">
            <Routes>
              <Route path="/" element={<Dashboard perms={perms} />} />
              <Route path="/documents" element={<Documents perms={perms} />} />
              <Route path="/register" element={<FileRegister perms={perms} />} />
              <Route path="/policies" element={<Policies perms={perms} />} />
              <Route path="/committees" element={<Committees perms={perms} />} />
              <Route path="/committees/:code" element={<Committee perms={perms} />} />
              <Route path="/meetings" element={<Meetings perms={perms} />} />
              <Route path="/meetings/:id" element={<Meeting perms={perms} />} />
              <Route path="/issue" element={<Issue perms={perms} />} />
              <Route path="/qr" element={<QrLabels />} />
              <Route path="/forms" element={<Forms perms={perms} />} />
              <Route path="/accreditation" element={<Accreditation perms={perms} />} />
              <Route path="/mous" element={<Linkages perms={perms} />} />
              <Route path="/calendars" element={<Calendars perms={perms} />} />
              <Route path="/convocation" element={<Convocation perms={perms} />} />
              <Route path="/events" element={<Events perms={perms} />} />
              <Route path="/navttc" element={navttc ? <Navttc perms={perms} /> : <Navigate to="/" />} />
              <Route path="/users" element={perms.isAdmin ? <Users /> : <Navigate to="/" />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </main>
        )}
      </div>
    </div>
  )
}
