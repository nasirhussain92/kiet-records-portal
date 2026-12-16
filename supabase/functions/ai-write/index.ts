// Turns rough notes into formal KIET minutes English. Nothing is saved here: the portal shows
// the result and the user decides whether to use it. Secret: GEMINI_API_KEY.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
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

const STYLE: Record<string, string> = {
  introduction: `the INTRODUCTION of the minutes: the opening paragraphs before the agenda items, in formal past-tense minutes English (for example: when and where the meeting was held, that it commenced with the recitation from the Holy Quran and by whom if the notes say so, who chaired it and why if the usual Chair was absent, the welcome remarks, who presented the agenda). One paragraph per line, not numbered, no heading. Use the context only for names, designations, date, time and venue that the notes refer to.`,
  discussion: `the "discussion" part of one agenda item in the minutes. Write formal, past-tense minutes English in the third person ("The Committee was informed that…", "The Registrar apprised the members…", "It was observed that…"). Return one paragraph per point; put each paragraph on its own line. Do not number them (the portal numbers them "1).", "2)." when printing). Do not add a heading.`,
  decision: `the "decision" of one agenda item. Write it as a formal resolution beginning "Resolved that" (several decisions may be separate sentences, each beginning "Further resolved that"). Do not add a heading or the word "Decision".`,
  agenda: `one agenda item title for a meeting notice: a short noun phrase in formal English, no full stop at the end, no numbering.`,
  notice: `an additional paragraph for a meeting notice (for example a postponement or change of venue), one or two formal sentences.`,
  letter: `the body of a short official KIET letter or circular. Use numbered paragraphs written as "1).", "2)." at the start of each paragraph, one paragraph per line. No salutation, subject or signature.`,
  general: `a note in an official register. Keep it short and formal.`,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (!KEY) return json({ error: "GEMINI_API_KEY is not set." }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const ok = await userClient.rpc("can_upload");
    if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
    const { text, kind, context } = await req.json();
    if (!text || typeof text !== "string" || !text.trim()) return json({ error: "Write something first." }, 400);
    if (text.length > 20000) return json({ error: "The text is too long." }, 413);
    const prompt = `You write for the Registrar Secretariat of the Karachi Institute of Economics and Technology (KIET), Karachi, Pakistan.
Rewrite the user's rough notes as ${STYLE[kind] ?? STYLE.general}
The notes may be in English, Urdu or Roman Urdu, and may be incomplete. Write British English.
Rules: keep every fact, name, number, date and decision exactly as given; add nothing that is not in the notes (no new dates, names, amounts, reasons or decisions); do not drop anything; keep people's titles as written (Prof. Dr., Mr., Ms.); if something is unclear, keep it as close to the notes as you can rather than guessing.
${context ? "Context (for reference only, do not repeat it unless the notes need it): " + JSON.stringify(context) : ""}
Return ONLY JSON: {"text": "<the rewritten text>", "unclear": "<short note of anything in the notes you could not make sense of, or empty>"}
NOTES:
${text}`;
    const { model, out } = await generate([{ text: prompt }], "none", "write");
    return json({ ok: true, model, text: String(out.text ?? "").trim(), unclear: out.unclear || "" });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
