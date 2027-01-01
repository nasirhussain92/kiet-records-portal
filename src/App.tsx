import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { Icon } from './icons'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Appointments from './pages/Appointments'
import { driveStatus } from './drive'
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
import Intake from './pages/Intake'
import DocImpact from './pages/DocImpact'
import Compendium from './pages/Compendium'
import Batch from './pages/Batch'
import Insights from './pages/Insights'
import { CollectionsList, CollectionView } from './pages/Collections'
import { moduleOf } from './config'

type Item = [icon: string, label: string, to: string | null]
const NAV: [string, Item[]][] = [
  ['', [['home', 'Dashboard', '/'], ['upload', 'Upload & Intake', '/intake'], ['docs', 'Batch upload', '/batch'], ['spark', 'Suggestions', '/insights'], ['bell', 'Alerts', null]]],
  ['Records', [['docs', 'Documents', '/documents'], ['megaphone', 'Notifications & Notices', '/notices'], ['book', 'Policies & Manuals', '/policies'], ['folder', 'BoG Policies Compendium', '/compendium'], ['link', 'Groups', '/collections'], ['file', 'Forms', '/forms'], ['hash', 'File Register', '/register'], ['plus', 'Issue a Number', '/issue']]],
  ['Governance', [['cal', 'Meetings', '/meetings'], ['users', 'Committees', '/committees'], ['award', 'Accreditation', '/accreditation'], ['clock', 'Appointments & Terms', '/appointments']]],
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
  [/^\/compendium/, 'BoG Approved Policies Compendium', 'The box files of policies compiled on the Board of Governors\' direction, page by page'],
  [/^\/policies/, 'Policies & Manuals', 'Codebook, manuals and every individual policy, with status'],
  [/^\/committees\/.+/, 'Committee', 'Committee workspace: notification, members and meetings'],
  [/^\/committees/, 'Committees', 'Every committee, its members, meetings and minutes'],
  [/^\/meetings/, 'Meetings Register', 'All statutory and committee meetings, past and upcoming'],
  [/^\/appointments/, 'Appointments & Terms', 'Office holders, appointing authority and when each term ends'],
  [/^\/accreditation/, 'Accreditation Journal', 'Status, visits and decisions for every program and body'],
  [/^\/mous/, 'Linkages & MoUs', 'Agreements with universities, bodies and industry, with terms and renewal dates'],
  [/^\/events/, 'Events & Conferences', 'Conferences, seminars, workshops, guest sessions and sports'],
  [/^\/navttc/, 'NAVTTC', 'Skills-training programs, trades and NSIS candidate lists · restricted'],
  [/^\/batch/, 'Batch upload', 'Many scans at once: each file is read and entered on the register by itself'],
  [/^\/insights/, 'Suggestions', 'Groups, new tabs, links, duplicates and gaps the portal noticed across the register'],
  [/^\/collections\/.+/, 'Group', 'Documents kept together; each stays where it is on the register'],
  [/^\/collections/, 'Groups', 'Series and subjects kept together'],
  [/^\/intake/, 'Upload & Intake', 'Upload a scan or file and enter it on the File Register'],
  [/^\/doc\//, 'What this document affects', 'Proposed updates across the portal, related documents and clashes'],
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
  const [driveOn, setDriveOn] = useState(false)
  const [q, setQ] = useState('')
  const [mods, setMods] = useState<Record<string, string>>({})
  const [pins, setPins] = useState<{ id: number; name: string }[]>([])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!session) { setRole(null); return }
    supabase.from('app_users').select('role, full_name').eq('email', session.user.email ?? '').maybeSingle()
      .then(({ data }) => { setRole(data?.role ?? 'none'); setName(data?.full_name ?? '') })
    supabase.rpc('my_modules').then(({ data }) => setMods((data as Record<string, string>) ?? {}))
    driveStatus().then(st => setDriveOn(!!st.connected))
    // Pinned groups appear as their own tabs.
    const loadPins = () => supabase.from('collections').select('id, name').eq('pinned', true).order('name').then(({ data }) => setPins(data ?? []))
    loadPins(); window.addEventListener('collections-changed', loadPins)
    return () => window.removeEventListener('collections-changed', loadPins)
  }, [session])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])

  if (loc.pathname.startsWith('/verify')) return <Verify />
  if (!ready) return null
  if (!session) return <Login />

  const isAdmin = role === 'admin'
  const acc = (m?: string) => isAdmin ? 'edit' : !m ? (role === 'editor' ? 'edit' : 'view') : (mods[m] ?? 'none')
  const canUpload = isAdmin || Object.values(mods).includes('edit')
  const sees = (path: string) => path === '/intake' || path === '/batch' ? canUpload : acc(moduleOf(path)) !== 'none'
  const P = (path: string) => ({ canWrite: acc(moduleOf(path)) === 'edit', isAdmin })
  const perms = { canWrite: role === 'admin' || role === 'editor', isAdmin }
  const G = (path: string, el: JSX.Element) => sees(path) ? el : <Navigate to="/" />
  const [, title, subtitle] = TITLES.find(([re]) => re.test(loc.pathname)) ?? [null, 'KIET Records Portal', '']
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const display = name || session.user.email || ''
  const initials = (name || session.user.email || '?').replace(/^(Mr|Ms|Mrs|Dr|Prof)\.?\s+/i, '').split(/[\s.@]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')

  return (
    <div className="layout">
      <nav className="side" aria-label="Main">
        <div className="brand"><div className="brand-l"><img src={import.meta.env.BASE_URL + 'favicon-192.png'} alt="KIET" /></div><div><b>Records Portal</b><span>Registrar Secretariat</span></div></div>
        <div className="nav">
          {NAV.map(([group, items], gi) => <div key={gi} style={{ display: 'contents' }}>
            {group ? <h6>{group}</h6> : <span style={{ height: 6 }} />}
            {items.filter(([, , to]) => !to || sees(to)).map(([ic, label, to]) => to
              ? <NavLink key={label} to={to} end={to === '/'}><Icon n={ic} /><span>{label}</span></NavLink>
              : <span key={label} className="soon" title="Coming in a later phase"><Icon n={ic} /><span>{label}</span><em>Soon</em></span>)}
          </div>)}
        </div>
        {pins.length > 0 && sees('/collections') && <div className="nav"><h6>Groups</h6>{pins.map(p => <NavLink key={p.id} to={'/collections/' + p.id}><Icon n="folder" /><span>{p.name}</span></NavLink>)}</div>}
        <div className="nav">
          <h6>Administration</h6>
          {sees('/navttc') ? <NavLink to="/navttc"><Icon n="shield" /><span>NAVTTC</span></NavLink> : null}
          {sees('/qr') ? <NavLink to="/qr"><Icon n="qr" /><span>QR Labels</span></NavLink> : null}
          {perms.isAdmin ? <NavLink to="/users"><Icon n="users" /><span>Users &amp; Roles</span></NavLink> : null}
        </div>
        <div className="side-foot"><b><Icon n="folder" s={16} />Google Drive</b>{driveOn ? 'Every upload is filed on the office Google Drive by section and year. The portal keeps the index.' : 'Google Drive is not connected yet. Uploads are kept in the portal until it is.'}</div>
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
              <Route path="/documents" element={G('/documents', <Documents perms={P('/documents')} />)} />
              <Route path="/register" element={G('/register', <FileRegister perms={P('/register')} />)} />
              <Route path="/batch" element={canUpload ? <Batch /> : <Navigate to="/" />} />
              <Route path="/insights" element={G('/insights', <Insights canAct={canUpload} />)} />
              <Route path="/collections" element={G('/collections', <CollectionsList canAct={canUpload} />)} />
              <Route path="/collections/:id" element={G('/collections/:id', <CollectionView canAct={canUpload} isAdmin={perms.isAdmin} />)} />
              <Route path="/compendium" element={G('/compendium', <Compendium perms={P('/compendium')} canUpload={canUpload} />)} />
              <Route path="/notices" element={<Navigate to={'/documents?cat=' + encodeURIComponent('Notification,Circular,Office order,Meeting notice')} replace />} />
              <Route path="/policies" element={G('/policies', <Policies perms={P('/policies')} />)} />
              <Route path="/committees" element={G('/committees', <Committees perms={P('/committees')} />)} />
              <Route path="/committees/:code" element={G('/committees/:code', <Committee perms={P('/committees/:code')} />)} />
              <Route path="/meetings" element={G('/meetings', <Meetings perms={P('/meetings')} />)} />
              <Route path="/meetings/:id" element={G('/meetings/:id', <Meeting perms={P('/meetings/:id')} />)} />
              <Route path="/issue" element={G('/issue', <Issue perms={P('/issue')} />)} />
              <Route path="/qr" element={G('/qr', <QrLabels />)} />
              <Route path="/forms" element={G('/forms', <Forms perms={P('/forms')} />)} />
              <Route path="/appointments" element={G('/appointments', <Appointments perms={P('/appointments')} />)} />
              <Route path="/accreditation" element={G('/accreditation', <Accreditation perms={P('/accreditation')} />)} />
              <Route path="/mous" element={G('/mous', <Linkages perms={P('/mous')} />)} />
              <Route path="/calendars" element={G('/calendars', <Calendars perms={P('/calendars')} />)} />
              <Route path="/convocation" element={G('/convocation', <Convocation perms={P('/convocation')} />)} />
              <Route path="/events" element={G('/events', <Events perms={P('/events')} />)} />
              <Route path="/navttc" element={G('/navttc', <Navttc perms={P('/navttc')} />)} />
              <Route path="/intake" element={G('/intake', <Intake />)} />
              <Route path="/doc/:id" element={G('/doc/:id', <DocImpact canAct={canUpload} />)} />
              <Route path="/users" element={perms.isAdmin ? <Users /> : <Navigate to="/" />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </main>
        )}
      </div>
    </div>
  )
}
