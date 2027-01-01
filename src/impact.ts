// Applying a proposed action from a document's impact review.
// Each apply runs as the signed-in user, so module rights (RLS) decide what they may change.
import { supabase } from './supabase'
import type { Row } from './useRegister'
import { attachDraft, sourceLine } from './draftLetter'

export const KIND_LABEL: Record<string, [string, string]> = {
  calendar: ['Calendar entry', 'calendars'], deadline: ['Deadline', 'calendars'], event: ['Event', 'events'],
  meeting: ['Meeting', 'governance'], policy_new: ['New policy', 'policies'], policy_version: ['Policy version', 'policies'],
  mou: ['MoU', 'linkages'], accreditation: ['Accreditation', 'accreditation'], notice: ['Notice / circular (draft)', 'records'],
  committee_note: ['Committee record', 'governance'], appointment: ['Appointment & term', 'appointments'], supersede: ['Mark superseded', 'records'], link: ['Link to document', 'records'],
  clash: ['Clash', ''],
}

const clean = (p: Row) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null && v !== undefined && v !== ''))

export function whereTo(a: Row): string | null {
  const id = a.result_id ?? a.target_id
  switch (a.kind) {
    case 'appointment': return '/appointments'
    case 'calendar': case 'deadline': return '/calendars'
    case 'event': return '/events'
    case 'meeting': return id ? '/meetings/' + id : '/meetings'
    case 'policy_new': case 'policy_version': return '/policies'
    case 'mou': return '/mous'
    case 'accreditation': return '/accreditation'
    case 'notice': return id ? '/register?open=' + id : '/register'
    case 'committee_note': return a.payload?.committee_code ? '/committees/' + a.payload.committee_code : '/committees'
    case 'link': return a.target_id ? '/doc/' + a.target_id : null
    case 'supersede': return a.payload?.target_table === 'policies' ? '/policies' : a.target_id ? '/doc/' + a.target_id : null
    case 'clash': {
      const t = a.target_table
      if (t === 'documents') return a.target_id ? '/doc/' + a.target_id : '/register'
      if (t === 'meetings') return a.target_id ? '/meetings/' + a.target_id : '/meetings'
      const m: Record<string, string> = { appointments: '/appointments', policies: '/policies', key_dates: '/calendars', events: '/events', mous: '/mous', accreditation: '/accreditation', committees: '/committees', convocations: '/convocation' }
      return t ? m[t] ?? null : null
    }
  }
  return null
}

async function one(q: any): Promise<number | null> {
  const { data, error } = await q
  if (error) throw error
  return data?.id ?? null
}

export async function applyAction(a: Row, doc: Row, p: Row, email: string): Promise<number | null> {
  const src = doc.ref_no || `Register entry ${doc.id}`
  const today = new Date().toISOString().slice(0, 10)
  let result: number | null = null
  switch (a.kind) {
    case 'calendar':
      result = await one(supabase.from('key_dates').insert(clean({ date_from: p.date_from, date_to: p.date_to, title: p.title, kind: p.kind || 'Event', calendar: p.calendar || 'Registrar Secretariat', source: src })).select('id').single()); break
    case 'deadline':
      result = await one(supabase.from('key_dates').insert({ date_from: p.date_from, title: p.title, kind: 'Deadline', calendar: 'Registrar Secretariat', source: src }).select('id').single()); break
    case 'event':
      result = await one(supabase.from('events').insert(clean({ title: p.title, kind: p.kind, start_date: p.start_date, end_date: p.end_date, venue: p.venue, organiser: p.organiser, partner: p.partner, notes: [p.notes, 'Source: ' + src].filter(Boolean).join('\n') })).select('id').single()); break
    case 'meeting':
      result = await one(supabase.from('meetings').insert(clean({ committee_code: p.committee_code, meeting_no: p.meeting_no, meeting_date: p.meeting_date, meeting_time: p.meeting_time, venue: p.venue, status: 'Proposed', notes: [p.notes, 'Source: ' + src].filter(Boolean).join('\n') })).select('id').single()); break
    case 'policy_new':
      result = await one(supabase.from('policies').insert(clean({ title: p.title, category: p.category, section: p.section, status: p.status || 'Draft', approved_by: p.approved_by, ref_no: p.ref_no, notes: [p.notes, 'Source: ' + src].filter(Boolean).join('\n') })).select('id').single()); break
    case 'policy_version': {
      const pid = Number(p.policy_id ?? a.target_id)
      result = await one(supabase.from('policy_versions').insert(clean({ policy_id: pid, version: p.version, change_note: [p.change_note, 'Source: ' + src].filter(Boolean).join('\n'), effective_from: p.effective_from, recorded_by: email })).select('id').single())
      if (p.version) { const u = await supabase.from('policies').update({ version: p.version }).eq('id', pid); if (u.error) throw u.error }
      break
    }
    case 'mou': {
      const f = clean({ partner: p.partner, kind: p.kind, scope: p.scope, signed_on: p.signed_on, valid_until: p.valid_until, status: p.status, notes: p.notes ? p.notes + '\nSource: ' + src : undefined })
      if (a.target_id) { const u = await supabase.from('mous').update(f).eq('id', a.target_id); if (u.error) throw u.error; result = a.target_id }
      else result = await one(supabase.from('mous').insert(f).select('id').single())
      break
    }
    case 'accreditation':
      result = await one(supabase.from('accreditation').insert(clean({ body: p.body, program: p.program, decision: p.decision, status: p.status, letter_ref: p.letter_ref || doc.ref_no, letter_date: p.letter_date || doc.doc_date, visit_date: p.visit_date, conditions: p.conditions })).select('id').single()); break
    case 'notice':
      result = await one(supabase.from('documents').insert({ category: 'Notification', title: p.title, addressed_to: p.addressed_to || null, status: 'Draft', issued_by: 'Registrar Secretariat, KIET', notes: p.body || null, link_module: doc.link_module || null, link_ref: doc.link_ref || null, tags: 'Draft from ' + src }).select('id').single())
      if (result) {
        await supabase.from('document_links').insert({ from_id: result, to_id: doc.id, relation: 'follow-up of' })
        // A Word draft in the office letter format, kept on the new entry and downloaded for editing.
        await attachDraft(result, p, sourceLine(doc))
      }
      break
    case 'appointment': {
      result = await one(supabase.from('appointments').insert(clean({ office: p.office, holder: p.holder, appointed_by: p.appointed_by, authority: p.authority, term: p.term, start_date: p.start_date, end_date: p.end_date, end_basis: p.end_basis || (p.end_date ? 'stated' : 'open'), status: p.status || 'Current', document_id: doc.id, notes: [p.notes, 'Source: ' + src].filter(Boolean).join('\n') })).select('id').single())
      const prev = Number(p.ends_previous_id ?? a.target_id)
      if (prev) { const u = await supabase.from('appointments').update({ status: 'Ended', end_date: p.start_date || null }).eq('id', prev).neq('id', result ?? 0); if (u.error) throw u.error }
      break
    }
    case 'committee_note': {
      const c = await supabase.from('committees').select('id, notes').eq('code', p.committee_code).single()
      if (c.error) throw new Error('Committee ' + p.committee_code + ' not found')
      const notes = [c.data.notes, `[${today}] ${p.note} (Source: ${src})`].filter(Boolean).join('\n')
      const u = await supabase.from('committees').update({ notes }).eq('id', c.data.id); if (u.error) throw u.error
      result = c.data.id; break
    }
    case 'supersede': {
      const t = p.target_table === 'policies' ? 'policies' : 'documents'
      const u = await supabase.from(t).update({ status: 'Superseded' }).eq('id', a.target_id ?? p.target_id); if (u.error) throw u.error
      if (t === 'documents') await supabase.from('document_links').upsert({ from_id: doc.id, to_id: a.target_id ?? p.target_id, relation: 'supersedes' }, { onConflict: 'from_id,to_id' })
      result = a.target_id ?? p.target_id; break
    }
    case 'link': {
      const to = Number(p.document_id ?? a.target_id)
      // Links are stored one way: from the later document to the earlier one it acts on.
      const rev = /followed up by/i.test(p.relation ?? '')
      const u = await supabase.from('document_links').upsert(rev ? { from_id: to, to_id: doc.id, relation: 'follow-up of', note: p.note || null } : { from_id: doc.id, to_id: to, relation: p.relation || 'related', note: p.note || null }, { onConflict: 'from_id,to_id' })
      if (u.error) throw u.error
      result = to; break
    }
    default: throw new Error('This item cannot be applied automatically.')
  }
  const s = await supabase.from('doc_actions').update({ status: 'applied', payload: p, result_id: result, decided_by: email, decided_at: new Date().toISOString() }).eq('id', a.id)
  if (s.error) throw s.error
  return result
}

export async function dismissAction(a: Row, email: string) {
  const s = await supabase.from('doc_actions').update({ status: 'dismissed', decided_by: email, decided_at: new Date().toISOString() }).eq('id', a.id)
  if (s.error) throw s.error
}
