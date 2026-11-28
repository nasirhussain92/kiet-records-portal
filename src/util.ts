export function fmtDate(d?: string | null) {
  if (!d) return ''
  const x = new Date(d + 'T00:00:00')
  return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
export function iso(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 864e5)
}
export function statusTone(s?: string | null) {
  const v = (s || '').toLowerCase()
  if (/expired|withdrawn|postponed|deficient/.test(v)) return 'red'
  if (/accredited|in force|issued|held|active|received|approved$|minutes issued/.test(v)) return 'green'
  if (/draft|interim|provisional|pending|awaited|check|renewal|adoption|proposed/.test(v)) return 'amber'
  if (/scheduled|approved/.test(v)) return 'blue'
  return 'grey'
}
