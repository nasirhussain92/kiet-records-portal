import type { ReactNode } from 'react'
import { fmtDate } from './util'
import type { Row } from './useRegister'

const BASE = import.meta.env.BASE_URL
export const longDate = (d?: string | null) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '____________'
export const dayDate = (d?: string | null) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'to be notified'

/** A4 sheet in the KIET letter layout: logo left, Ref and Date right, 1.5 inch top. */
export function Sheet({ refNo, date, children }: { refNo?: string; date?: string; children: ReactNode }) {
  return <div className="sheet">
    <div className="sheet-head">
      <img src={BASE + 'kiet-logo.png'} alt="Karachi Institute of Economics and Technology" />
      {(refNo !== undefined || date !== undefined) && <div className="sheet-ref"><div>No. {refNo || '____________'}</div><div>{date}</div></div>}
    </div>
    {children}
  </div>
}
export function PrintBar({ onBack, label = 'Print' }: { onBack: () => void; label?: string }) {
  return <div className="printbar no-print">
    <button type="button" className="btn" onClick={onBack}>Back</button>
    <span className="muted">Check the text, then print or save as PDF (A4). Sign the printed copy and attach the scan on Drive.</span>
    <button type="button" className="btn primary" onClick={() => window.print()}>{label}</button>
  </div>
}
const NumP = ({ n, children }: { n: number; children: ReactNode }) => <p className="np"><span>{n}).</span>{children}</p>

export function NoticeSheet({ m, c }: { m: Row; c: Row }) {
  const ord = ordinal(m.meeting_no)
  const members: Row[] = c.members_list ?? []
  const chairWord = /president/i.test(c.chair ?? '') ? 'Chair' : 'Convener'
  const notif = c.notification_ref ? `In continuation of Notification No. ${c.notification_ref}${c.constituted_on ? ' dated ' + longDate(c.constituted_on) : ''}, the ` : 'The '
  return <Sheet refNo={m.notice_ref} date={longDate(m.notice_date)}>
    <h3 className="ctr u">NOTICE OF MEETING</h3>
    <p className="subj"><b>Sub: </b><b className="u">{ord} Meeting of the {c.name}</b></p>
    <NumP n={1}>{notif}<b>{ord.toLowerCase()} meeting of the {c.name}</b> will be held under the chairmanship of the {chairWord}, as per the following schedule:</NumP>
    <table className="kv-print"><tbody>
      <tr><th>Date:</th><td>{dayDate(m.meeting_date)}</td></tr>
      <tr><th>Time:</th><td>{m.meeting_time || 'to be notified'}</td></tr>
      <tr><th>Venue:</th><td>{m.venue || 'to be notified'}</td></tr>
    </tbody></table>
    <NumP n={2}>The agenda of the meeting is as follows:</NumP>
    <table className="grid"><thead><tr><th style={{ width: 70 }}>S. No.</th><th>Agenda Item</th></tr></thead>
      <tbody>{(m.agenda ?? []).map((a: Row, i: number) => <tr key={i}><td className="c">{i + 1}</td><td>{a.title}</td></tr>)}</tbody></table>
    {m.notice_note && <NumP n={3}>{m.notice_note}</NumP>}
    <NumP n={m.notice_note ? 4 : 3}>Members are requested to make it convenient to attend the meeting. Any member who wishes to place an additional item on the agenda may send it to the Secretary of the Committee before the meeting.</NumP>
    <div className="sig"><b>Syed Nasir Ali Mirza</b><br /><b>Registrar, KIET</b></div>
    <p className="lst"><b>To:</b></p>
    <ol className="lst">{members.length ? members.map((x, i) => <li key={i}>{x.name}, {x.role}{x.capacity && !/member/i.test(x.capacity) ? ` (${x.capacity})` : ''}</li>) : <li>Members of the Committee</li>}</ol>
    <p className="lst"><b>Copy to:</b></p>
    <ol className="lst"><li>President, KIET</li><li>Office record</li></ol>
  </Sheet>
}

export function MinutesSheet({ m, c }: { m: Row; c: Row }) {
  const att: Row[] = m.attendance ?? []
  const present = att.filter(a => a.status === 'Present'), leave = att.filter(a => a.status === 'Leave'), inAtt = att.filter(a => a.status === 'In attendance'), absent = att.filter(a => a.status === 'Absent')
  const chairWord = /president/i.test(c.chair ?? '') ? 'Chair' : 'Convener'
  const chair = m.chaired_by || c.chair || ''
  const stood = m.chaired_by && m.chaired_by !== c.chair
  const mins: Row[] = m.minutes ?? []
  let n = 0
  return <Sheet>
    <h3 className="ctr" style={{ marginBottom: 2 }}>MINUTES OF THE {ordinal(m.meeting_no)} MEETING</h3>
    <h3 className="ctr" style={{ marginTop: 0 }}>{c.name.toUpperCase()}</h3>
    <p className="ctr">{dayDate(m.meeting_date)}{m.meeting_time ? ', ' + m.meeting_time : ''}{m.venue ? ' · ' + m.venue : ''}</p>
    <p className="lst"><b>Present</b></p>
    <table className="grid"><thead><tr><th style={{ width: 60 }}>S. No.</th><th>Name</th><th>Designation</th><th style={{ width: 120 }}>Capacity</th></tr></thead>
      <tbody>{present.map((a, i) => <tr key={i}><td className="c">{i + 1}</td><td>{a.name}</td><td>{a.role}</td><td>{a.capacity}</td></tr>)}</tbody></table>
    {inAtt.length > 0 && <p><b>In attendance: </b>{inAtt.map(a => a.name + (a.role ? ', ' + a.role : '')).join('; ')}</p>}
    {leave.length > 0 && <p><b>Leave of absence: </b>{leave.map(a => a.name).join('; ')}</p>}
    {absent.length > 0 && <p><b>Absent: </b>{absent.map(a => a.name).join('; ')}</p>}
    {m.introduction ? <div className="item">
      <p className="ih">INTRODUCTION</p>
      {String(m.introduction).split(/\n+/).filter(Boolean).map((d: string, j: number) => <NumP key={'i' + j} n={++n}>{d}</NumP>)}
    </div> : <>
      {stood && <p>In the absence of the {chairWord}, the meeting was chaired by {m.chaired_by}.</p>}
      {m.presented_by && <p>The agenda was presented by {m.presented_by}.</p>}
    </>}
    {mins.map((x, i) => <div key={i} className="item">
      <p className="ih">Agenda Item No. {i + 1}: {x.item}</p>
      {(x.discussion ?? '').split(/\n+/).filter(Boolean).map((d: string, j: number) => <NumP key={j} n={++n}>{d}</NumP>)}
      {x.decision && <p className="res"><b>Decision: </b>{x.decision}</p>}
    </div>)}
    <div className="sig two"><div><b>Secretary</b><br />{c.secretary ?? ''}</div><div><b>{stood ? 'Chair of the meeting' : chairWord}</b><br />{chair}</div></div>
    <p className="muted no-print" style={{ marginTop: 20 }}>Draft of {fmtDate(m.meeting_date)}. Not valid until signed.</p>
  </Sheet>
}
export function ordinal(no?: string | null) {
  const k = Number((no ?? '').match(/(\d+)\s*$/)?.[1] ?? 0)
  if (!k) return ''
  const s = k % 100 >= 11 && k % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[k % 10] ?? 'th'
  return k + s
}
