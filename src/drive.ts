// Google Drive filing through the drive-sync function (office account, or service account on a Shared Drive).
import { supabase, SUPABASE_URL, SUPABASE_KEY } from './supabase'
import { openFile } from './files'

export type DriveStatus = { connected: boolean; account?: string | null; mode?: string | null; can_connect?: boolean; folder?: string | null }
let status: Promise<DriveStatus> | null = null
export function driveStatus(fresh = false) {
  if (!status || fresh) status = supabase.functions.invoke('drive-sync', { method: 'GET' }).then(({ data }) => (data as any) ?? { connected: false }).catch(() => ({ connected: false }))
  return status
}
async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('drive-sync', { body })
  if (error) { let m = error.message; try { m = (await (error as any).context.json()).error ?? m } catch { /* keep */ } throw new Error(m) }
  if ((data as any)?.error) throw new Error((data as any).error)
  return data as any
}
export const sendToDrive = (id: number) => call({ document_id: id })
export const sendPending = () => call({ pending: true })
export const disconnectDrive = () => call({ action: 'disconnect' })
export async function connectDrive(loginHint = 'asst.registrar@kiet.edu.pk') {
  const r = await call({ action: 'connect', login_hint: loginHint, return_to: window.location.origin + window.location.pathname + '#/users' })
  window.location.href = r.url
}

/** Open a filed record: from Drive through the portal (no Drive access needed), else the portal copy. */
export const viewSupporting = (x: { [k: string]: any }) => viewDoc(x, { action: 'view', file_id: x.id })
export async function viewDoc(d: { [k: string]: any }, req?: Record<string, unknown>) {
  if (d.file_path) return openFile(d.file_path)
  if (!d.drive_file_id) { if (d.drive_url) window.open(d.drive_url, '_blank'); return }
  const w = window.open('', '_blank')
  if (w) w.document.write('<p style="font:15px system-ui;padding:24px;color:#555">Opening the file…</p>')
  try {
    const { data: s } = await supabase.auth.getSession()
    const r = await fetch(SUPABASE_URL + '/functions/v1/drive-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s.session?.access_token ?? ''), apikey: SUPABASE_KEY }, body: JSON.stringify(req ?? { action: 'view', document_id: d.id }) })
    if (!r.ok) { let m = 'Google Drive ' + r.status; try { m = (await r.json()).error ?? m } catch { /* keep */ } throw new Error(m) }
    const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: r.headers.get('content-type') ?? 'application/octet-stream' }))
    if (w) w.location.href = url; else window.location.href = url
  } catch (e: any) {
    // The portal could not stream the file (e.g. it sits outside the office Drive folder):
    // go straight to its Drive link in the same tab instead of closing it behind a dialog.
    if (d.drive_url) { if (w) w.location.href = d.drive_url; else window.open(d.drive_url, '_blank'); return }
    const msg = 'Could not open the file: ' + (e?.message ?? e)
    if (w) w.document.body.innerHTML = '<p style="font:15px system-ui;padding:24px;color:#a00">' + msg.replace(/</g, '&lt;') + '</p>'
    else alert(msg)
  }
}
