// Works out what a document on the register means for the rest of the portal:
// proposed actions (calendar, events, meetings, policies, MoUs, accreditation, notices),
// related documents and clashes. Nothing is changed here: proposals go to doc_actions
// and a portal user applies or dismisses each one.
// Secret: GEMINI_API_KEY. Optional: GEMINI_MODEL.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const API = "https://generativelanguage.googleapis.com/v1beta";
const KINDS = ["calendar", "deadline", "event", "meeting", "policy_new", "policy_version", "mou", "accreditation", "notice", "committee_note", "supersede", "link", "appointment"];

function b64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf); let s = ""; const C = 0x8000;
  for (let i = 0; i < u.length; i += C) s += String.fromCharCode(...u.subarray(i, i + C));
  return btoa(s);
}

// --- Gemini model choice (shared by intake-ai and doc-impact) ---
// Google retires model names for new keys, so the list is read from the API once per start
// and the newest Flash-Lite, then Flash, is used. GEMINI_MODEL, if set, always goes first.
let MODEL_CACHE: string[] | null = null;
async function pickModels(): Promise<string[]> {
  if (MODEL_CACHE) return MODEL_CACHE;
  const want = Deno.env.get("GEMINI_MODEL");
  let names: string[] = [];
  try {
    const r = await fetch(`${API}/models?pageSize=1000`, { headers: { "x-goog-api-key": KEY } });
    const j = await r.json();
    names = (j.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m: any) => String(m.name).replace("models/", ""));
  } catch (_) { /* fall through to defaults */ }
  const ver = (n: string) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? "0");
  const plain = (n: string) => !/preview|exp|image|tts|live|audio|thinking|embedding|native|computer/.test(n);
  const lite = names.filter(n => /^gemini-[\d.]+-flash-lite$/.test(n)).sort((a, b) => ver(b) - ver(a));
  const flash = names.filter(n => /^gemini-[\d.]+-flash$/.test(n) && plain(n)).sort((a, b) => ver(b) - ver(a));
  // Several candidates: when one is busy (503) the next answers; busy replies come back in 1-3 s.
  const aliases = ["gemini-flash-lite-latest", "gemini-flash-latest"].filter(n => names.includes(n));
  const list = [want, ...lite.slice(0, 3), ...flash.slice(0, 3), ...aliases].filter(Boolean) as string[];
  MODEL_CACHE = [...new Set(list.length ? list : ["gemini-flash-lite-latest", "gemini-flash-latest"])].slice(0, 8);
  console.log("models available: " + names.filter(n => /flash/.test(n)).join(", ") + " | using: " + MODEL_CACHE.join(", "));
  return MODEL_CACHE;
}
const thinkingFor = (model: string, level: "none" | "low") =>
  /2\.5/.test(model) ? { thinkingBudget: level === "none" ? 0 : 1024 } : { thinkingLevel: "low" };
// One request with a time limit; on "busy"/"not found" the next model is tried, but never after a timeout
// (Supabase stops a function after about 150 s).
async function generate(parts: unknown[], level: "none" | "low", tag: string): Promise<{ model: string; out: any }> {
  let last = ""; const start = Date.now();
  const all = await pickModels();
  const order = level === "low" ? [...all.filter(m => !/lite/.test(m)), ...all.filter(m => /lite/.test(m))] : all;
  for (const model of order) {
    if (Date.now() - start > 80000) break;
    let thinking: Record<string, unknown> | null = thinkingFor(model, level);
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now(); const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 50000);
      try {
        const r = await fetch(`${API}/models/${model}:generateContent`, {
          method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", temperature: 0.1, ...(thinking ? { thinkingConfig: thinking } : {}) } }),
        });
        const body = await r.json();
        console.log(`${tag} ${model} ${JSON.stringify(thinking ?? {})} -> ${r.status} in ${Date.now() - t0} ms ${r.ok ? "" : JSON.stringify(body.error?.message ?? "")}`);
        if (r.ok) {
          const text = body.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
          try { return { model, out: JSON.parse(text) }; } catch { return { model, out: JSON.parse(text.replace(/^\s*```json|```\s*$/g, "")) }; }
        }
        last = body.error?.message ?? r.statusText;
        if (r.status === 400 && thinking && /think/i.test(last)) { thinking = null; continue; }
        if (r.status === 404) MODEL_CACHE = null;
        if ([401, 403].includes(r.status) || /API key|billing|quota exceeded/i.test(last)) throw new Error("Gemini: " + last);
        break;
      } catch (e) {
        const m = String((e as Error)?.message ?? e);
        if (/Abort/.test(m)) { if (Date.now() - start < 60000) { last = "timeout on " + model; console.log(tag + " " + model + " timed out, trying next"); break; } throw new Error("Gemini took too long to answer. Please try again in a minute."); }
        if (m.startsWith("Gemini:")) throw e;
        last = m; break;
      } finally { clearTimeout(tm); }
    }
  }
  throw new Error("Gemini: " + (last || "no model answered"));
}
// --- end Gemini ---

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (!KEY) return json({ error: "GEMINI_API_KEY is not set." }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const ok = await userClient.rpc("can_upload");
    if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { document_id } = await req.json();
    const d = await db.from("documents").select("*").eq("id", document_id).single();
    if (d.error) return json({ error: "Document not found" }, 404);
    const doc = d.data;

    const today = new Date().toISOString().slice(0, 10);
    const back = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    const [docs, kd, ev, mt, com, pol, mou, acc, conv, links, apps, dl1, dl2] = await Promise.all([
      db.from("documents").select("id,ref_no,title,category,doc_date,issued_by,status,tags,link_module,link_ref").neq("id", doc.id).order("doc_date", { ascending: false, nullsFirst: false }).limit(150),
      db.from("key_dates").select("id,date_from,date_to,title,kind,calendar").gte("date_from", back).order("date_from").limit(200),
      db.from("events").select("id,title,kind,start_date,end_date,venue,partner").gte("start_date", back).limit(100),
      db.from("meetings").select("id,committee_code,meeting_no,meeting_date,status").order("meeting_date", { ascending: false }).limit(60),
      db.from("committees").select("code,name,status,chair,secretary,notification_ref"),
      db.from("policies").select("id,title,ref_no,category,section,status,version,approved_by"),
      db.from("mous").select("id,partner,kind,signed_on,valid_until,status"),
      db.from("accreditation").select("id,body,program,decision,status,visit_date,letter_ref"),
      db.from("convocations").select("id,edition,title,status,event_date,venue"),
      db.from("doc_actions").select("kind,title,status,result_id").eq("document_id", doc.id).neq("status", "proposed"),
      db.from("appointments").select("id,office,holder,appointed_by,start_date,end_date,end_basis,status,document_id"),
      db.from("document_links").select("to_id,relation").eq("from_id", doc.id),
      db.from("document_links").select("from_id,relation").eq("to_id", doc.id),
    ]);
    // With decades of records the newest entries are not enough: add the entries closest in subject,
    // from any year, found by full-text search on this document's title and reference.
    const words = [...new Set(String(doc.title ?? "").toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? [])].filter(w => !["with", "from", "that", "this", "regarding", "notification", "letter", "karachi", "institute", "economics", "technology"].includes(w)).slice(0, 8);
    const near = words.length ? await db.rpc("search_documents", { q: words.join(" or "), lim: 120, off: 0 }) : { data: [] as any[] };
    const seen = new Set((docs.data ?? []).map((x: any) => x.id));
    const nearDocs = ((near.data ?? []) as any[]).filter(x => x.id !== doc.id && !seen.has(x.id)).map(x => ({ id: x.id, ref_no: x.ref_no, title: x.title, category: x.category, doc_date: x.doc_date, issued_by: x.issued_by, status: x.status }));
    const portal = {
      today, documents: [...(docs.data ?? []), ...nearDocs], key_dates: kd.data ?? [], events: ev.data ?? [], meetings: mt.data ?? [], committees: com.data ?? [],
      policies: pol.data ?? [], mous: mou.data ?? [], accreditation: acc.data ?? [], convocations: conv.data ?? [],
      appointments: apps.data ?? [],
      links_already_recorded: { from_this_document: dl1.data ?? [], to_this_document: dl2.data ?? [] },
      already_decided_for_this_document: links.data ?? [],
      facts: ["Under the KIET Ordinance 2000 the Chancellor is the Chairman of the Board of Governors (committee code BOG).", "KIET's own reference numbers now begin with KIET/ (for example KIET/REG/...). Older documents of the institute (PAF-KIET) may carry PAF-KIET/ or other earlier prefixes; those are not mistakes."],
    };
    const me = { id: doc.id, ref_no: doc.ref_no, title: doc.title, category: doc.category, doc_date: doc.doc_date, received_on: doc.received_on, issued_by: doc.issued_by, addressed_to: doc.addressed_to, status: doc.status, tags: doc.tags, notes: doc.notes, summary: doc.ai_summary };

    const prompt = `You are the records officer of the Registrar Secretariat, Karachi Institute of Economics and Technology (KIET), Karachi. A document has just been entered on the KIET Records Portal. Work out what it means for the rest of the portal.

THE DOCUMENT (register entry): ${JSON.stringify(me)}
${doc.content_text ? "FULL TEXT:\n" + String(doc.content_text).slice(0, 30000) : "The full text is in the attached file."}

THE PORTAL AS IT STANDS NOW: ${JSON.stringify(portal)}

Return ONLY JSON:
{
 "understanding": "3-5 plain sentences: what the document decides or asks, who must act, by when, and what in the portal it touches",
 "actions": [ {"kind": one of ${JSON.stringify(KINDS)}, "title": short label, "reason": one sentence quoting or pointing to the part of the document that supports it, "target_id": id of an existing row when the action changes one (else null), "payload": {...} } ],
 "clashes": [ {"title": short label, "detail": what conflicts and why, "target_table": "documents|policies|key_dates|events|meetings|mous|accreditation|committees|convocations", "target_id": id or null} ]
}
Payload per kind (use these exact keys; dates YYYY-MM-DD):
- calendar: {date_from, date_to|null, title, kind: Holiday|Academic|Meeting|Examination|Registration|Religious|Deadline|Event, calendar: an existing calendar name or "Registrar Secretariat"}
- deadline: {date_from, title}  (a date by which KIET must reply or act)
- event: {title, kind: Seminar|Workshop|Conference|Guest session|Sports|Ceremony|Other, start_date, end_date|null, venue|null, organiser|null, partner|null, notes|null}
- meeting: {committee_code (from committees), meeting_no|null, meeting_date, meeting_time|null, venue|null, notes|null}
- policy_new: {title, category, section|null, status: "In force"|"Interim"|"Draft", approved_by|null, ref_no|null, notes|null}
- policy_version: {policy_id, version, change_note, effective_from|null}
- mou: {partner, kind|null, scope|null, signed_on|null, valid_until|null, status|null, notes|null}  (target_id set when updating an existing MoU)
- accreditation: {body, program, decision|null, status|null, letter_ref|null, letter_date|null, visit_date|null, conditions|null}
- notice: {title, addressed_to, body}  (an internal circular, notice or reply KIET should issue because of this document; body is a short draft in formal English, numbered paragraphs "1)." style)
- committee_note: {committee_code, note}  (a change the committee record needs, e.g. a new member or term)
- supersede: {target_table: "documents"|"policies", target_id}  (an existing item this document replaces or cancels)
- appointment: {office, holder, appointed_by, authority (the legal provision cited, e.g. "Section 10(2), KIET Ordinance 2000"), term (as written, e.g. "three (03) years, with immediate effect"), start_date, end_date|null, end_basis: "stated"|"calculated"|"open", status: "Current"|"Acting", ends_previous_id: id of the current holder of the same office in appointments, or null, notes|null}  (whenever the document appoints, nominates or extends a person in an office or seat)
- link: {document_id, relation, note|null}  (an existing register entry this document is connected to). relation says what THIS document is to that one: "reply to" | "refers to" | "follow-up of" (this one came after and acts on that one) | "followed up by" (that one came after and acts on this one, e.g. a KIET circular issued because of this letter) | "same subject" | "supersedes"
Rules:
- Use only what the document says. Never invent names, numbers or dates. You MAY calculate a date that follows directly from the document (for example a term of "two (02) years" starting on 1 March 2025 ends on 28 February 2027). Mark such a date as calculated (end_basis "calculated", or say "calculated" in the title) and say in the reason how you calculated it.
- ${(() => { const d = doc.doc_date || doc.received_on; const age = d ? (Date.parse(today) - Date.parse(d)) / 864e5 : 0; return age > 548 ? `THIS IS AN ARCHIVE DOCUMENT (dated ${d}, more than 18 months before today). Treat it as history: record what it decided (links, supersede, policy_new/policy_version with status "In force" or "Superseded" as the portal shows, appointment with status "Ended" when its term is over, accreditation, mou with its status then). Do NOT propose calendar, deadline, event, meeting or notice actions for dates that have already passed, and do not ask KIET to act on it now, unless the portal shows the matter is still open today (for example a term or validity that runs beyond today). Before proposing a policy or appointment, check it is not already in the portal (it may have been entered from a later document).` : "This is a current document."; })()}
- Compare every date that matters with today (${today}). If a term, deadline or validity ends within 90 days of today or has already passed, say so plainly in "understanding", and propose a deadline action for it (for an archive document, only when the term or validity is still running today or ended within the last 90 days). If the step that follows (renewal, nomination, reply) belongs to KIET, also propose a notice: a short draft letter to start it, addressed to the authority the documents show.
- If the document appoints a person to an office, always propose an appointment action. If that office has a different current holder in appointments, set ends_previous_id.
- If the document's own reference number looks mistyped (for example a current KIET reference that does not begin with KIET/), report it as a clash. Do not report older PAF-KIET style references.
- Link related documents both ways: a notification that announces or implements another document on the register is its follow-up. Skip links already recorded.
- Do not propose something the portal already has (check key_dates, events, meetings, policies, mous, documents). If it exists but differs, report it under clashes instead.
- Do not repeat anything in already_decided_for_this_document.
- Prefer few strong actions (at most 10). An empty list is fine.
- A clash is a real conflict: same date already taken by another event, a policy that says otherwise, an older document this one contradicts, a committee record that disagrees.`;

    const parts: unknown[] = [{ text: prompt }];
    if (!doc.content_text && doc.file_path && /pdf|image\//.test(doc.file_type ?? "")) {
      const dl = await db.storage.from("records").download(doc.file_path);
      if (!dl.error) parts.unshift({ inline_data: { mime_type: doc.file_type, data: b64(await dl.data.arrayBuffer()) } });
    }
    const { model, out } = await generate(parts, "low", "impact");

    const rows: any[] = [];
    for (const a of (out.actions ?? []).slice(0, 10)) {
      if (!KINDS.includes(a.kind)) continue;
      const p = a.payload ?? {};
      const tt = a.kind === "supersede" ? p.target_table : a.kind === "link" ? "documents" : a.kind === "mou" && a.target_id ? "mous" : a.kind === "policy_version" ? "policies" : null;
      const tid = a.kind === "supersede" ? p.target_id : a.kind === "link" ? p.document_id : a.kind === "policy_version" ? p.policy_id : a.kind === "appointment" ? (p.ends_previous_id ?? null) : a.target_id ?? null;
      rows.push({ document_id: doc.id, kind: a.kind, severity: "action", title: String(a.title ?? a.kind).slice(0, 300), reason: a.reason ?? null, payload: p, target_table: tt, target_id: tid ?? null });
    }
    for (const c of (out.clashes ?? []).slice(0, 6)) {
      rows.push({ document_id: doc.id, kind: "clash", severity: "clash", title: String(c.title ?? "Clash").slice(0, 300), reason: c.detail ?? null, payload: {}, target_table: c.target_table ?? null, target_id: c.target_id ?? null });
    }
    await db.from("doc_actions").delete().eq("document_id", doc.id).eq("status", "proposed");
    if (rows.length) { const ins = await db.from("doc_actions").insert(rows); if (ins.error) return json({ error: ins.error.message }, 500); }
    await db.from("documents").update({ impact_summary: out.understanding ?? null, impact_at: new Date().toISOString() }).eq("id", doc.id);
    return json({ ok: true, model, understanding: out.understanding, count: rows.length });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
