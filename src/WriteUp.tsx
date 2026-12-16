// "Write up properly": sends rough notes to the ai-write function and shows the formal version.
// The user chooses whether to use it; nothing changes until they press "Use this".
import { useState } from 'react'
import { supabase } from './supabase'

export type WriteKind = 'introduction' | 'discussion' | 'decision' | 'agenda' | 'notice' | 'letter' | 'general'

export function WriteUp({ value, kind, context, onUse, disabled }: { value: string; kind: WriteKind; context?: Record<string, unknown>; onUse: (t: string) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ text: string; unclear?: string } | null>(null)
  const [err, setErr] = useState('')
  if (disabled) return null
  const go = async () => {
    setBusy(true); setErr(''); setRes(null)
    try {
      const { data, error } = await supabase.functions.invoke('ai-write', { body: { text: value, kind, context } })
      if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { if (/non-2xx/.test(m)) m = 'the service took too long or was busy. Please try again in a minute' } throw new Error(m) }
      if ((data as any)?.error) throw new Error((data as any).error)
      setRes({ text: (data as any).text, unclear: (data as any).unclear })
    } catch (e: any) { setErr(e?.message ?? String(e)) } finally { setBusy(false) }
  }
  return <div className="writeup">
    {!res && <button type="button" className="linkbtn" disabled={busy || !value?.trim()} onClick={go} title="Turn rough notes (English, Urdu or Roman Urdu) into formal English">
      {busy ? 'Writing it up…' : '✎ Write up properly'}</button>}
    {err && <span className="writeup-err">{err}</span>}
    {res && <div className="writeup-box">
      <b>Suggested wording</b>
      <div className="writeup-text">{res.text}</div>
      {res.unclear && <p className="writeup-note">Not clear from your notes: {res.unclear}</p>}
      <div className="writeup-act">
        <button type="button" className="btn primary" onClick={() => { onUse(res.text); setRes(null) }}>Use this</button>
        <button type="button" className="btn" onClick={() => setRes(null)}>Keep mine</button>
        <button type="button" className="linkbtn" onClick={go} disabled={busy}>{busy ? 'Writing…' : 'Try again'}</button>
      </div>
    </div>}
  </div>
}
