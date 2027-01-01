// Reads an uploaded document with Gemini and suggests register fields, the related module and follow-up actions.
// Secret needed in this project: GEMINI_API_KEY (Edge Functions > Secrets). Optional: GEMINI_MODEL.
// Auth: caller must be a portal user who may upload (can_upload). GET ?status=1 only reports whether the key is set.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const API = "https://generativelanguage.googleapis.com/v1beta";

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
  for (const model of await pickModels()) {
    if (Date.now() - start > 80000) break;
    let thinking: Record<string, unknown> | null = thinkingFor(model, level);
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now(); const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 65000);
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
        if (/Abort/.test(m)) throw new Error("Gemini took too long to answer. Please try again in a minute.");
        if (m.startsWith("Gemini:")) throw e;
        last = m; break;
      } finally { clearTimeout(tm); }
    }
  }
  throw new Error("Gemini: " + (last || "no model answered"));
}
// --- end Gemini ---

function b64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf); let s = ""; const C = 0x8000;
  for (let i = 0; i < u.length; i += C) s += String.fromCharCode(...u.subarray(i, i + C));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ key_set: KEY.length > 10 });
  try {
    if (!KEY) return json({ error: "GEMINI_API_KEY is not set in this project's Edge Function secrets." }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const ok = await userClient.rpc("can_upload");
    if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { path, mime } = await req.json();
    if (!path || typeof path !== "string") return json({ error: "path required" }, 400);
    const dl = await admin.storage.from("records").download(path);
    if (dl.error) return json({ error: "Could not read the file: " + dl.error.message }, 400);
    const buf = await dl.data.arrayBuffer();
    if (buf.byteLength > 19 * 1024 * 1024) return json({ error: "File too large to read automatically (over 19 MB)." }, 413);
    const type = mime || dl.data.type || "application/pdf";
    if (!/pdf|image\//.test(type)) return json({ error: "Automatic reading works for PDF and image files." }, 415);

    const [mods, coms, conv] = await Promise.all([
      admin.from("portal_modules").select("key,label,covers"),
      admin.from("committees").select("code,name"),
      admin.from("convocations").select("edition,title,committee_code"),
    ]);
    const context = {
      modules: mods.data ?? [], committees: coms.data ?? [], convocations: conv.data ?? [],
      categories: ["Letter", "Notification", "Circular", "Office order", "Meeting notice", "Minutes", "Policy", "Agreement / MoU", "Incoming letter", "Report", "Other"],
    };
    const prompt = `You are the records clerk of the Registrar Secretariat, Karachi Institute of Economics and Technology (KIET), Karachi.
Read the attached document and return ONLY JSON with these keys:
category: one of ${JSON.stringify(context.categories)} ("Incoming letter" for anything received from outside KIET; KIET's own letters, notifications, minutes etc. by their type),
title: the subject line as written (or a short accurate subject if none),
ref_no: the reference/letter number exactly as printed, or null,
doc_date: date on the document as YYYY-MM-DD, or null,
received_on: date of any "received" stamp or handwritten receiving note as YYYY-MM-DD, or null,
issued_by: sender office/person (e.g. "Higher Education Commission (Prof. Dr. Zia Ul Haq, Executive Director)"),
addressed_to: addressee,
status: "Received" for incoming, otherwise "Issued" if signed or "Draft" if unsigned,
summary: 2-3 sentences, plain English, what it says and what it asks KIET to do,
action_required: short phrase or null,
deadline: YYYY-MM-DD or null,
tags: 3-6 short tags separated by "; ",
handwritten_notes: any handwritten marking/minute (e.g. marked to whom, by whom, date) or null,
link_module: the best matching module key from ${JSON.stringify(context.modules.map((m: any) => m.key))} or null,
link_ref: the specific item in that module (a committee code from the list, e.g. "AC", a convocation committee code, partner name for an MoU), or null,
suggestions: array (max 4) of {module, action, detail} describing concrete updates the portal user might make in that module because of this document (e.g. {"module":"governance","action":"Update committee member","detail":"AC clause (i): Additional Secretary U&B, two years from 8 Dec 2026"}),
documents_in_file: how many separate documents this file holds (1 normally; more if, for example, several unrelated letters were scanned into one PDF; a letter with its own annexures counts as 1),
documents_note: when documents_in_file is more than 1, a short list of them with their page numbers, else null,
confidence: number 0-1,
full_text: the full readable text of the document (typed and printed text; keep line breaks).
Context (KIET portal): ${JSON.stringify(context)}
Use only what the document shows. Do not guess reference numbers or dates. The institute was earlier called PAF-KIET; old documents from 2000 onwards may carry that name and PAF-KIET reference numbers. When a file holds several documents, describe the first one in the fields above.`;

    let model = "", out: any;
    try { ({ model, out } = await generate([{ inline_data: { mime_type: type, data: b64(buf) } }, { text: prompt }], "none", "read")); }
    catch (e) { return json({ error: String((e as Error).message ?? e) }, 502); }
    return json({ ok: true, model, result: out });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
