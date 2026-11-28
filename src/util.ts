export function fmtDate(d?: string | null) {
  if (!d) return ''
  const x = new Date(d + 'T00:00:00')
  return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
export function statusTone(s?: string | null) {
  const v = (s || '').toLowerCase()
  if (/expired|withdrawn|postponed|deficient/.test(v)) return 'red'
  if (/accredited|in force|issued|held|active|received|approved$|minutes issued/.test(v)) return 'green'
  if (/draft|interim|provisional|pending|awaited|check|renewal|adoption|proposed/.test(v)) return 'amber'
  if (/scheduled|approved/.test(v)) return 'blue'
  return ''
}
