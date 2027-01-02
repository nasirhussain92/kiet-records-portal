// Looks across the whole File Register and suggests structure: series or subjects that should be a
// group, groups big enough for their own tab, documents that belong together (links), probable
// duplicates and gaps in a series. Nothing changes here: suggestions go to the insights table and a
// portal user accepts or dismisses each one.
// Secret: GEMINI_API_KEY. Optional: GEMINI_MODEL.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const API = "https://generativelanguage.googleapis.com/v1beta";
const KINDS = ["group", "tab", "link", "duplicate", "gap", "other"];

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

    // The register as compact lines (newest 4000), plus what is already grouped or was already suggested.
    const all: any[] = [];
    for (let from = 0; from < 4000; from += 1000) {
      const { data } = await db.from("documents").select("id,doc_date,category,ref_no,title,issued_by,tags,link_module,link_ref,status").order("doc_date", { ascending: false, nullsFirst: false }).range(from, from + 999);
      all.push(...(data ?? [])); if (!data || data.length < 1000) break;
    }
    if (all.length < 5) return json({ ok: true, count: 0, note: "Too few documents on the register to look for patterns." });
    const clip = (s: unknown, n: number) => String(s ?? "").replace(/[\r\n|]+/g, " ").slice(0, n);
    const lines = all.map(d => [d.id, d.doc_date ?? "", clip(d.category, 16), clip(d.ref_no, 40), clip(d.title, 140), clip(d.issued_by, 50), clip(d.tags, 60), d.link_module ?? "", clip(d.link_ref, 20), d.status ?? ""].join("|")).join("\n");
    const [cols, items, prev, links] = await Promise.all([
      db.from("collections").select("id,name,pinned,description"),
      db.from("collection_items").select("collection_id,document_id"),
      db.from("insights").select("kind,title,status,document_ids").order("id", { ascending: false }).limit(200),
      db.from("document_links").select("from_id,to_id,relation").limit(3000),
    ]);
    const counts: Record<number, number> = {}; (items.data ?? []).forEach((x: any) => counts[x.collection_id] = (counts[x.collection_id] ?? 0) + 1);
    const today = new Date().toISOString().slice(0, 10);
    const prompt = `You are the records manager of the Registrar Secretariat, Karachi Institute of Economics and Technology (KIET, formerly PAF-KIET), Karachi. The Secretariat is putting 25 years of records (2000 onwards) on its portal. Look across the File Register below and suggest structure that would make the records easier to find and keep.

Today: ${today}
FILE REGISTER (one document per line: id|date|type|reference|subject|issued by|tags|module|module item|status):
${lines}

PORTAL TABS THAT ALREADY EXIST: Documents, File Register, Notifications & Notices, Policies & Manuals, BoG Policies Compendium, Forms, Meetings, Committees, Accreditation, Appointments & Terms, Calendars, Events & Conferences, Convocation, Linkages & MoUs, NAVTTC.
EXISTING GROUPS: ${JSON.stringify((cols.data ?? []).map((c: any) => ({ name: c.name, pinned: c.pinned, documents: counts[c.id] ?? 0 })))}
ALREADY SUGGESTED (do not repeat, whatever their status): ${JSON.stringify((prev.data ?? []).map((p: any) => p.kind + ": " + p.title))}
LINKS ALREADY RECORDED: ${JSON.stringify((links.data ?? []).map((l: any) => [l.from_id, l.to_id]))}

Return ONLY JSON: {"insights": [ {"kind": one of ${JSON.stringify(KINDS)}, "title": short label, "detail": 1-3 plain sentences saying what you noticed and why it helps, "document_ids": [ids of the documents concerned], "payload": {...}} ]}
Kinds:
- group: 3 or more documents that form a series or subject worth keeping together (e.g. all notifications of one committee, one program's approval trail, one convocation year, one recurring return to HEC). payload {name, description}
- tab: a subject with many documents (about 12 or more, or a series that will keep growing) that no existing tab covers, worth its own tab in the sidebar. payload {name, description}
- link: documents that belong together but are not linked (a letter and its reply, a notification and the letter it implements, a policy and its revision). payload {pairs: [{from, to, relation}]} where relation is what "from" is to "to": "reply to" | "follow-up of" | "refers to" | "same subject" | "supersedes"; "from" is the later document.
- duplicate: entries that look like the same paper entered twice. payload {}
- gap: a series with missing items (e.g. minutes of meetings 3 and 5 present, 4 missing; an annual return missing for some years). payload {series, missing}
- other: anything else a records manager would point out (only if useful).
Rules: use only what the register shows; never invent documents or ids. Prefer a few strong suggestions (at most 12), strongest first. Do not suggest a group that an existing group or tab already covers. An empty list is fine.`;

    // Light models first: the whole run must finish well inside the 100 s a browser request may stay open.
    const { model, out } = await generate([{ text: prompt }], "none", "insights");
    const ids = new Set(all.map(d => d.id));
    const rows = (out.insights ?? []).slice(0, 12).filter((x: any) => KINDS.includes(x.kind) && x.title).map((x: any) => ({
      kind: x.kind, title: String(x.title).slice(0, 300), detail: x.detail ?? null,
      document_ids: (Array.isArray(x.document_ids) ? x.document_ids : []).map(Number).filter((n: number) => ids.has(n)).slice(0, 300),
      payload: x.payload ?? {},
    }));
    if (rows.length) { const ins = await db.from("insights").insert(rows); if (ins.error) return json({ error: ins.error.message }, 500); }
    return json({ ok: true, model, count: rows.length, looked_at: all.length });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
