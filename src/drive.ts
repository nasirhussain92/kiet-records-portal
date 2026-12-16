// Google Drive filing through the drive-sync function (service account → Records Shared Drive).
import { supabase } from './supabase'

let status: Promise<{ connected: boolean; account?: string | null }> | null = null
export function driveStatus() {
  if (!status) status = supabase.functions.invoke('drive-sync', { method: 'GET' }).then(({ data }) => (data as any) ?? { connected: false }).catch(() => ({ connected: false }))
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
