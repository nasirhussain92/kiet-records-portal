import { useState } from 'react'
import { supabase, SITE_URL } from '../supabase'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    if (!email.toLowerCase().endsWith('@kiet.edu.pk')) { setMsg({ t: 'Please use your KIET email address (@kiet.edu.pk).', err: true }); setBusy(false); return }
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
      if (error) setMsg({ t: error.message, err: true })
    } else {
      const { error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: SITE_URL } })
      setMsg(error ? { t: error.message, err: true } : { t: 'Account created. Check your KIET inbox for the confirmation email, click the link, then sign in here.' })
    }
    setBusy(false)
  }

  return (
    <div className="login"><form className="box" onSubmit={submit}>
      <img src={import.meta.env.BASE_URL + 'kiet-logo.png'} alt="KIET" />
      <h2 style={{ margin: '14px 0 4px' }}>KIET Records Portal</h2>
      <p className="muted" style={{ marginTop: 0 }}>Registrar Secretariat · {mode === 'in' ? 'Sign in' : 'Create your account'}</p>
      <label htmlFor="em">KIET email</label>
      <input id="em" type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="name@kiet.edu.pk" />
      <div style={{ height: 10 }} />
      <label htmlFor="pw">Password</label>
      <input id="pw" type="password" value={pw} onChange={e => setPw(e.target.value)} required minLength={8} />
      <div style={{ height: 16 }} />
      <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      <p className="muted" style={{ textAlign: 'center' }}>
        {mode === 'in' ? <>First time? <a href="#" onClick={e => { e.preventDefault(); setMode('up') }}>Create an account</a></> :
          <>Already have an account? <a href="#" onClick={e => { e.preventDefault(); setMode('in') }}>Sign in</a></>}
      </p>
      {msg && <div className={'msg' + (msg.err ? ' err' : '')}>{msg.t}</div>}
      <p className="muted" style={{ fontSize: 11.5 }}>Access is limited to staff added by the Registrar Secretariat.</p>
    </form></div>
  )
}
