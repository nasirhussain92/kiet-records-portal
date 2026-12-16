import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabase'
import type { Perms, Row } from '../useRegister'
import { Card, CardHead, Btn, Pill, Mono, KV, Empty, Chip } from '../ui'
import { Icon } from '../icons'
import { fmtDate } from '../util'
import { WriteUp } from '../WriteUp'
import { NoticeSheet, MinutesSheet, PrintBar, ordinal, dayDate } from '../print'

type Tab = 'notice' | 'minutes'
const STATUSES = ['Present', 'Leave', 'Absent', 'In attendance']

export default function Meeting({ perms }: { perms: Perms }) {
  const id = Number(useParams().id)
  const nav = useNavigate()
  const [m, setM] = useState<Row | null>(null)
  const [c, setC] = useState<Row | null>(null)
  const [tab, setTab] = useState<Tab>('notice')
  const [print, setPrint] = useState<Tab | null>(null)
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null)
  const [dirty, setDirty] = useState(false)
  const [series, setSeries] = useState<Row | null>(null)
  const [editAtt, setEditAtt] = useState(false)
  const [issue, setIssue] = useState({ url: '', date: new Date().toISOString().slice(0, 10) })
  const ro = !perms.canWrite

  async function load() {
    const { data } = await supabase.from('meetings').select('*').eq('id', id).maybeSingle()
    if (!data) { setM(null); return }
    setM(data); setDirty(false)
    const { data: com } = await supabase.from('committees').select('*').eq('code', data.committee_code).maybeSingle()
    setC(com)
    const { data: s } = await supabase.from('ref_series').select('*').eq('code', data.committee_code).maybeSingle()
    setSeries(s)
  }
  useEffect(() => { load() }, [id])
  if (!m || !c) return <Card><p style={{ margin: 0 }}>Loading the meeting…</p></Card>

  const set = (patch: Row) => { setM({ ...m, ...patch }); setDirty(true) }
  const agenda: Row[] = m.agenda ?? []
  const setAgenda = (a: Row[]) => set({ agenda: a })

  async function save(extra: Row = {}) {
    const body = { agenda: m!.agenda, attendance: m!.attendance, minutes: m!.minutes, notice_date: m!.notice_date || null, notice_ref: m!.notice_ref || null, notice_note: m!.notice_note || null, meeting_date: m!.meeting_date || null, meeting_time: m!.meeting_time || null, venue: m!.venue || null, notes: m!.notes || null, chaired_by: m!.chaired_by || null, presented_by: m!.presented_by || null, introduction: m!.introduction || null, ...extra }
    const { error } = await supabase.from('meetings').update(body).eq('id', m!.id)
    if (error) { setMsg({ t: error.message, err: true }); return false }
    setMsg({ t: 'Saved.' }); await load(); return true
  }
  async function issueNoticeRef() {
    if (!series) return
    if (dirty && !(await save())) return
    const { data, error } = await supabase.rpc('issue_reference', { p_series: series.code, p_title: `Notice: ${ordinal(m!.meeting_no)} meeting of the ${c!.name}, ${fmtDate(m!.meeting_date)}`, p_category: 'Meeting notice', p_doc_date: m!.notice_date || null, p_issued_by: 'Registrar, KIET', p_addressed_to: `${c!.code} members`, p_status: 'Draft' })
    if (error) { setMsg({ t: error.message, err: true }); return }
    const ref = (data as Row[])[0].ref_no
    await supabase.from('meetings').update({ notice_ref: ref }).eq('id', m!.id)
    setMsg({ t: `Reference ${ref} issued and entered on the file register.` }); load()
  }
  function startMinutes() {
    const att = (c!.members_list ?? []).map((x: Row) => ({ ...x, status: 'Present' }))
    const mins = agenda.map(a => ({ item: a.title, discussion: '', decision: '' }))
    set({ attendance: att, minutes: mins })
    setTab('minutes')
  }
  function draftIntro() {
    const cw = /president/i.test(c!.chair ?? '') ? 'Chair' : 'Convener'
    const who = (n?: string | null) => { const a = (m!.attendance ?? []).find((x: Row) => x.name === n); return a?.role ? `${n}, ${a.role}` : n }
    const lines = [
      `The ${ordinal(m!.meeting_no)} meeting of the ${c!.name} was held on ${dayDate(m!.meeting_date)}${m!.meeting_time ? ' at ' + m!.meeting_time : ''}${m!.venue ? ' in the ' + m!.venue : ''}.`,
      'The meeting commenced with the recitation from the Holy Quran.',
      m!.chaired_by && m!.chaired_by !== c!.chair
        ? `In the absence of the ${cw}, the meeting was chaired by ${who(m!.chaired_by)}. The Chair of the meeting welcomed the members.`
        : `The ${cw} welcomed the members.`,
      m!.presented_by ? `The agenda was presented by ${m!.presented_by}.` : '',
    ].filter(Boolean)
    set({ introduction: lines.join('\n') })
  }
  async function markHeld() { await save({ status: 'Held' }) }
  async function issueMinutes() {
    if (!issue.url) { setMsg({ t: 'Paste the Drive link of the signed minutes first.', err: true }); return }
    await save({ minutes_url: issue.url, minutes_issued_on: issue.date, minutes_status: 'Issued', status: 'Minutes issued' })
  }

  if (print) return <>
    <PrintBar onBack={() => setPrint(null)} label={print === 'notice' ? 'Print notice' : 'Print minutes'} />
    {print === 'notice' ? <NoticeSheet m={m} c={c} /> : <MinutesSheet m={m} c={c} />}
  </>

  const att: Row[] = m.attendance ?? []
  const setAtt = (i: number, patch: Row) => set({ attendance: att.map((y, j) => j === i ? { ...y, ...patch } : y) })
  const chairWord = /president/i.test(c.chair ?? '') ? 'Chair' : 'Convener'
  const mins: Row[] = m.minutes ?? []
  const doneAt = [!!(m.notice_ref || m.notice_date), ['Held', 'Minutes issued'].includes(m.status), ['Draft', 'Issued'].includes(m.minutes_status), m.minutes_status === 'Issued']
  const nowAt = doneAt.findIndex(x => !x)

  return <>
    <div className="crumb"><Link to="/committees">Committees</Link><span>/</span><Link to={'/committees/' + encodeURIComponent(c.code)}>{c.code}</Link><span>/</span><b>{m.meeting_no}</b></div>
    <div className="hero">
      <div className="hero-n"><b style={{ fontSize: 20 }}>{ordinal(m.meeting_no)}</b><span>meeting</span></div>
      <div className="hero-t"><small>{c.name}</small><b>{m.meeting_no} · {m.meeting_date ? fmtDate(m.meeting_date) : 'Date to be fixed'}{m.meeting_time ? ', ' + m.meeting_time : ''}</b><span>{m.venue || 'Venue to be notified'}{m.notes ? ' · ' + m.notes : ''}</span></div>
      <Pill tone={m.status === 'Minutes issued' ? 'green' : m.status === 'Held' ? 'blue' : 'amber'}>{m.status}</Pill>
    </div>
    <div className="steps">
      {['Notice', 'Meeting held', 'Minutes drafted', 'Minutes issued'].map((s, i) => <div key={s} className={'step' + (doneAt[i] ? ' done' : i === nowAt ? ' now' : '')}><i>{doneAt[i] ? <Icon n="check" s={14} /> : i + 1}</i><span>{s}</span></div>)}
    </div>
    <div className="toolbar">
      <Chip on={tab === 'notice'} onClick={() => setTab('notice')}>Notice and agenda</Chip>
      <Chip on={tab === 'minutes'} onClick={() => setTab('minutes')}>Attendance and minutes</Chip>
      <div className="grow">{perms.canWrite && dirty && <Btn icon="check" primary onClick={() => save()}>Save changes</Btn>}</div>
    </div>
    {msg && <div className={'msg' + (msg.err ? ' err' : '')}>{msg.t}</div>}

    {tab === 'notice' && <div className="row">
      <div className="col-main">
        <Card><CardHead title="Agenda" />
          {agenda.length === 0 && <Empty>No agenda items yet.</Empty>}
          {agenda.map((a, i) => <div key={i} className="ag">
            <span className="ag-n">{i + 1}</span>
            <div style={{ flex: 1 }}><textarea aria-label={'Agenda item ' + (i + 1)} disabled={ro} value={a.title} rows={2} onChange={e => setAgenda(agenda.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} />
              <WriteUp disabled={ro} kind="agenda" value={a.title} context={{ committee: c.name }} onUse={t => setAgenda(agenda.map((x, j) => j === i ? { ...x, title: t } : x))} /></div>
            {!ro && <div className="ag-b">
              <button type="button" className="iconbtn sm" title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => { const a2 = [...agenda];[a2[i - 1], a2[i]] = [a2[i], a2[i - 1]]; setAgenda(a2) }}>↑</button>
              <button type="button" className="iconbtn sm" title="Remove" aria-label="Remove item" onClick={() => setAgenda(agenda.filter((_, j) => j !== i))}>×</button>
            </div>}
          </div>)}
          {!ro && <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <Btn icon="plus" onClick={() => setAgenda([...agenda.filter(a => !/^any other matter/i.test(a.title)), { title: '' }, ...agenda.filter(a => /^any other matter/i.test(a.title))])}>Add item</Btn>
            {!agenda.some(a => /^any other matter/i.test(a.title)) && <Btn onClick={() => setAgenda([...agenda, { title: `Any other matter, with the permission of the ${/president/i.test(c.chair ?? '') ? 'Chair' : 'Convener'}` }])}>Add "Any other matter"</Btn>}
          </div>}
        </Card>
      </div>
      <aside className="col-side">
        <Card><CardHead title="Notice" />
          <label className="fl">Date of the meeting<input type="date" disabled={ro} value={m.meeting_date ?? ''} onChange={e => set({ meeting_date: e.target.value })} /></label>
          <label className="fl">Time<input disabled={ro} value={m.meeting_time ?? ''} placeholder="11:00 am" onChange={e => set({ meeting_time: e.target.value })} /></label>
          <label className="fl">Venue<input disabled={ro} value={m.venue ?? ''} onChange={e => set({ venue: e.target.value })} /></label>
          <label className="fl">Note shown with the meeting (optional)<input disabled={ro} value={m.notes ?? ''} placeholder="e.g. 1st preparatory meeting" onChange={e => set({ notes: e.target.value })} /></label>
          <label className="fl">Date of the notice<input type="date" disabled={ro} value={m.notice_date ?? ''} onChange={e => set({ notice_date: e.target.value })} /></label>
          <label className="fl">Additional paragraph (optional, e.g. postponement)<textarea disabled={ro} rows={3} value={m.notice_note ?? ''} onChange={e => set({ notice_note: e.target.value })} /></label>
          <WriteUp disabled={ro} kind="notice" value={m.notice_note ?? ''} context={{ committee: c.name, meeting: m.meeting_no, date: m.meeting_date, time: m.meeting_time, venue: m.venue }} onUse={t => set({ notice_note: t })} />
          <label className="fl">Reference No.<input disabled={ro} value={m.notice_ref ?? ''} placeholder={series ? series.prefix + '…' : 'Type the reference'} onChange={e => set({ notice_ref: e.target.value })} /></label>
          {series && !m.notice_ref && perms.canWrite && <Btn icon="hash" onClick={issueNoticeRef}>Issue next number: {series.prefix}{String(series.next_no).padStart(series.pad, '0')}</Btn>}
          {m.notice_ref && <p className="muted" style={{ margin: '4px 0 0' }}>On the register as <Mono>{m.notice_ref}</Mono></p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            <Btn icon="file" primary onClick={async () => { if (dirty && perms.canWrite) await save(); setPrint('notice') }}>Print notice</Btn>
          </div>
        </Card>
        <Card><CardHead title="Addressed to" />
          {(c.members_list ?? []).length ? (c.members_list as Row[]).map((x, i) => <KV key={i} k={x.capacity}>{x.name}<span className="subline">{x.role}</span></KV>) : <Empty>Add the members on the committee page.</Empty>}
        </Card>
      </aside>
    </div>}

    {tab === 'minutes' && <div className="row">
      <div className="col-main">
        {mins.length === 0 ? <Card><CardHead title="Minutes sheet" />
          <p style={{ marginTop: 0 }}>The sheet is filled from the notice: members as attendance and the agenda items as headings.</p>
          {perms.canWrite ? <Btn icon="docs" primary onClick={startMinutes}>Start the minutes sheet</Btn> : <Empty>Not started yet.</Empty>}
        </Card> : <>
          <Card><CardHead title="Introduction" action={!ro ? (m.introduction ? 'Fill again from meeting details' : 'Fill from meeting details') : undefined} onAction={draftIntro} />
            <label className="fl" style={{ marginTop: 0 }}>Opening paragraphs: when the meeting began, recitation, who chaired, welcome, who presented (one paragraph per line; numbered when printed)
              <textarea disabled={ro} rows={5} value={m.introduction ?? ''} placeholder="Press “Fill from meeting details” for a first draft" onChange={e => set({ introduction: e.target.value })} /></label>
            <WriteUp disabled={ro} kind="introduction" value={m.introduction ?? ''} context={{ committee: c.name, meeting: m.meeting_no, date: m.meeting_date, time: m.meeting_time, venue: m.venue, chair_of_committee: c.chair, chaired_by: m.chaired_by || c.chair, presented_by: m.presented_by, present: att.filter(a => ['Present', 'In attendance'].includes(a.status)).map(a => a.name + (a.role ? ', ' + a.role : '')) }} onUse={t => set({ introduction: t })} />
          </Card>
          {mins.map((x, i) => <Card key={i}><CardHead title={`Agenda Item No. ${i + 1}`} />
            <p style={{ marginTop: 0, fontWeight: 600 }}>{x.item}</p>
            <label className="fl">Discussion (one paragraph per line; numbered when printed)<textarea disabled={ro} rows={4} value={x.discussion} onChange={e => set({ minutes: mins.map((y, j) => j === i ? { ...y, discussion: e.target.value } : y) })} /></label>
            <WriteUp disabled={ro} kind="discussion" value={x.discussion ?? ''} context={{ committee: c.name, meeting: m.meeting_no, agenda_item: x.item, chaired_by: m.chaired_by || c.chair, members_present: att.filter(a => ['Present', 'In attendance'].includes(a.status)).map(a => a.name + (a.role ? ', ' + a.role : '')) }} onUse={t => set({ minutes: mins.map((y, j) => j === i ? { ...y, discussion: t } : y) })} />
            <label className="fl">Decision<textarea disabled={ro} rows={2} value={x.decision} placeholder="Resolved that …" onChange={e => set({ minutes: mins.map((y, j) => j === i ? { ...y, decision: e.target.value } : y) })} /></label>
            <WriteUp disabled={ro} kind="decision" value={x.decision ?? ''} context={{ committee: c.name, agenda_item: x.item, discussion: x.discussion }} onUse={t => set({ minutes: mins.map((y, j) => j === i ? { ...y, decision: t } : y) })} />
          </Card>)}
        </>}
      </div>
      <aside className="col-side">
        <Card><CardHead title="Attendance" action={!ro && att.length ? (editAtt ? 'Done' : 'Edit list') : undefined} onAction={() => setEditAtt(!editAtt)} />
          {att.length === 0 && <Empty>Starts with the minutes sheet.</Empty>}
          {att.map((a, i) => editAtt && !ro
            ? <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--line2)' }}>
                <label className="fl" style={{ marginTop: 0 }}>Name<input value={a.name ?? ''} onChange={e => setAtt(i, { name: e.target.value })} /></label>
                <label className="fl">Designation<input value={a.role ?? ''} onChange={e => setAtt(i, { role: e.target.value })} /></label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
                  <label className="fl" style={{ flex: 1 }}>Capacity<input value={a.capacity ?? ''} placeholder="Member, Secretary, Special invitee" onChange={e => setAtt(i, { capacity: e.target.value })} /></label>
                  <button type="button" className="iconbtn sm" title="Remove" aria-label={'Remove ' + a.name} onClick={() => set({ attendance: att.filter((_, j) => j !== i) })}>×</button>
                </div>
              </div>
            : <div key={i} className="att"><div><b>{a.name}</b><span className="subline">{a.capacity}{m.chaired_by && m.chaired_by === a.name ? ' · Chaired the meeting' : ''}</span></div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><select aria-label={'Attendance of ' + a.name} disabled={ro} value={a.status} onChange={e => setAtt(i, { status: e.target.value })}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select>
                {!ro && <button type="button" className="iconbtn sm" title={'Remove ' + a.name + ' from this meeting'} aria-label={'Remove ' + a.name} onClick={() => set({ attendance: att.filter((_, j) => j !== i) })}>×</button>}</div></div>)}
          {!ro && att.length > 0 && <div style={{ marginTop: 10 }}><Btn icon="plus" onClick={() => { set({ attendance: [...att, { name: '', role: '', capacity: 'In attendance', status: 'In attendance' }] }); setEditAtt(true) }}>Add a person</Btn></div>}
          {att.length > 0 && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <label className="fl" style={{ marginTop: 0 }}>Meeting chaired by
              <select disabled={ro} value={m.chaired_by ?? ''} onChange={e => set({ chaired_by: e.target.value })}>
                <option value="">{c.chair ? `${c.chair} (the ${chairWord})` : `The ${chairWord}`}</option>
                {att.filter(a => a.name && ['Present', 'In attendance'].includes(a.status) && a.name !== c.chair).map(a => <option key={a.name} value={a.name}>{a.name}</option>)}
              </select></label>
            <label className="fl">Agenda presented by (optional)<input disabled={ro} value={m.presented_by ?? ''} placeholder="e.g. Mr. Nasir Hussain, Assistant Registrar" onChange={e => set({ presented_by: e.target.value })} /></label>
          </div>}
        </Card>
        <Card><CardHead title="Next steps" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {perms.canWrite && m.status !== 'Held' && m.status !== 'Minutes issued' && <Btn icon="check" onClick={markHeld}>Mark the meeting as held</Btn>}
            {perms.canWrite && mins.length > 0 && m.minutes_status !== 'Issued' && <Btn icon="docs" onClick={() => save({ minutes_status: 'Draft' })}>Save as draft minutes</Btn>}
            {mins.length > 0 && <Btn icon="file" primary onClick={async () => { if (dirty && perms.canWrite) await save({ minutes_status: 'Draft' }); setPrint('minutes') }}>Print minutes</Btn>}
          </div>
          {perms.canWrite && mins.length > 0 && m.minutes_status !== 'Issued' && <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <b style={{ fontSize: 14 }}>Minutes signed?</b>
            <label className="fl">Drive link of the signed minutes<input value={issue.url} onChange={e => setIssue({ ...issue, url: e.target.value })} placeholder="https://drive.google.com/…" /></label>
            <label className="fl">Date issued<input type="date" value={issue.date} onChange={e => setIssue({ ...issue, date: e.target.value })} /></label>
            <Btn icon="check" primary onClick={issueMinutes}>Mark minutes issued</Btn>
          </div>}
          {m.minutes_status === 'Issued' && <p style={{ marginBottom: 0 }}>Minutes issued {fmtDate(m.minutes_issued_on)}. {m.minutes_url && <a href={m.minutes_url} target="_blank" rel="noreferrer">Open signed copy</a>}</p>}
        </Card>
        <p className="muted" style={{ margin: 0 }}><button type="button" className="linkbtn card-act" onClick={() => nav('/meetings')}>All meetings</button></p>
      </aside>
    </div>}
  </>
}
