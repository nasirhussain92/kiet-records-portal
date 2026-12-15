// Reads an uploaded document with Gemini and suggests register fields, the related module and follow-up actions.
// Secret needed in this project: GEMINI_API_KEY (Edge Functions > Secrets). Optional: GEMINI_MODEL.
// Auth: caller must be a portal user who may upload (can_upload). GET ?status=1 only reports whether the key is set.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const API = "https://generativelanguage.googleapis.com/v1beta";

const MODELS = [...new Set([Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash", "gemini-flash-latest"])];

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
      categories: ["Letter", "Notification", "Meeting notice", "Minutes", "Office order", "Policy", "Incoming letter", "Report", "Other"],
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
confidence: number 0-1,
full_text: the full readable text of the document (typed and printed text; keep line breaks).
Context (KIET portal): ${JSON.stringify(context)}
Use only what the document shows. Do not guess reference numbers or dates.`;

    const data64 = b64(buf);
    const call = async (model: string) => {
      const t0 = Date.now(); const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 70000);
      const thinking = /2\.5/.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "low" };
      try {
        const r = await fetch(`${API}/models/${model}:generateContent`, {
          method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ inline_data: { mime_type: type, data: data64 } }, { text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.1, thinkingConfig: thinking },
          }),
        });
        const body = await r.json();
        console.log(`gemini ${model} -> ${r.status} in ${Date.now() - t0} ms ${r.ok ? "" : JSON.stringify(body.error?.message ?? "")}`);
        return { r, body };
      } finally { clearTimeout(tm); }
    };
    // Fast model first; if it is busy or unavailable, try the next one.
    let res: any = null, model = MODELS[0], lastErr = "";
    for (const m of MODELS) {
      model = m;
      try { res = await call(m); } catch (e) { lastErr = String(e); console.log("gemini call failed " + m + ": " + lastErr); res = null; if (/Abort/.test(lastErr)) break; continue; }
      if (res.r.ok || ![429, 500, 503, 404].includes(res.r.status)) break;
    }
    if (!res) return json({ error: /Abort/.test(lastErr) ? "Gemini took too long to answer. Please try again in a minute." : "Gemini: " + lastErr, model }, 504);
    const g = res.r;
    const gj = res.body;
    if (!g.ok) return json({ error: "Gemini: " + (gj.error?.message ?? g.statusText), model }, 502);
    const text = gj.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
    let out: any; try { out = JSON.parse(text); } catch { out = JSON.parse(text.replace(/^```json|```$/g, "")); }
    return json({ ok: true, model, result: out });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
