import { supabase } from './supabase'

/** Open a file kept in the portal's own storage (private bucket) through a short-lived link. */
export async function openFile(path: string) {
  const w = window.open('', '_blank')
  const { data, error } = await supabase.storage.from('records').createSignedUrl(path, 300)
  if (error || !data) { w?.close(); alert('Could not open the file: ' + (error?.message ?? 'unknown error')); return }
  if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl
}

export const fmtSize = (n?: number | null) => !n ? '' : n < 1024 * 1024 ? Math.round(n / 1024) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB'
