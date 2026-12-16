// Files every uploaded record into the Records Shared Drive, by section and year:
//   <DRIVE_ROOT_ID> / <Section> / <Year> / "<date> – <ref> – <subject>.<ext>"
// then stores the Drive link on the register entry and frees the portal's own storage copy.
// Secrets: GOOGLE_SERVICE_ACCOUNT (the service account's JSON key, whole) and DRIVE_ROOT_ID
// (the Shared Drive or folder the service account was added to as Content manager).
// Optional: KEEP_PORTAL_COPY=true keeps the portal copy as well.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SA_RAW = Deno.env.get("GOOGLE_SERVICE_ACCOUNT") ?? "";
const ROOT = (Deno.env.get("DRIVE_ROOT_ID") ?? "").trim();
const KEEP = /^true$/i.test(Deno.env.get("KEEP_PORTAL_COPY") ?? "");
const DRIVE = "https://www.googleapis.com/drive/v3";
const SECTIONS: Record<string, string> = {
  governance: "Governance (Meetings & Committees)", appointments: "Appointments", policies: "Policies & Manuals", forms: "Forms",
  accreditation: "Accreditation", linkages: "Linkages & MoUs", events: "Events & Conferences", convocation: "Convocation",
  calendars: "Calendars", navttc: "NAVTTC", records: "Correspondence",
};

let SA: any = null;
try { SA = SA_RAW ? JSON.parse(SA_RAW) : null; } catch { SA = null; }
let TOKEN: { v: string; exp: number } | null = null;

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const u = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ""; for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function token(): Promise<string> {
  if (TOKEN && TOKEN.exp > Date.now() + 60000) return TOKEN.v;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: SA.client_email, scope: "https://www.googleapis.com/auth/drive", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = String(SA.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: head + "." + claim + "." + b64url(sig) }) });
  const j = await r.json();
  if (!r.ok) throw new Error("Google sign-in for the service account failed: " + (j.error_description ?? j.error ?? r.status));
  TOKEN = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return TOKEN.v;
}

async function g(path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith("http") ? path : DRIVE + path, { ...init, headers: { Authorization: "Bearer " + await token(), ...(init.headers ?? {}) } });
  if (!r.ok) { const t = await r.text(); throw new Error(`Google Drive ${r.status}: ${t.slice(0, 300)}`); }
  return r;
}

const folderCache = new Map<string, string>();
async function folder(parent: string, name: string): Promise<string> {
  const k = parent + "/" + name;
  if (folderCache.has(k)) return folderCache.get(k)!;
  const q = `name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and '${parent}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const f = await (await g(`/files?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives`)).json();
  let id = f.files?.[0]?.id;
  if (!id) id = (await (await g(`/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parent] }) })).json()).id;
  folderCache.set(k, id);
  return id;
}

const clean = (s: string) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, "-").replace(/\s+/g, " ").trim();

async function sync(db: any, doc: any) {
  if (!doc.file_path) return { id: doc.id, skipped: "no file in the portal" };
  if (doc.drive_file_id) return { id: doc.id, skipped: "already on Drive" };
  const dl = await db.storage.from("records").download(doc.file_path);
  if (dl.error) throw new Error("Could not read the portal copy: " + dl.error.message);
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  const date = doc.doc_date || doc.received_on || String(doc.created_at ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10);
  const section = SECTIONS[doc.link_module ?? ""] ?? SECTIONS.records;
  const year = date.slice(0, 4);
  const ext = (doc.file_name ?? doc.file_path).match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? "";
  const name = clean([date, doc.ref_no, doc.title].filter(Boolean).join(" – ")).slice(0, 160) + ext;
  const parent = await folder(await folder(ROOT, section), year);
  const start = await g(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink`, {
    method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": doc.file_type || "application/octet-stream", "X-Upload-Content-Length": String(bytes.length) },
    body: JSON.stringify({ name, parents: [parent], description: [doc.ref_no, doc.title, "KIET Records Portal entry " + doc.id].filter(Boolean).join(" | "), appProperties: { kiet_record_id: String(doc.id) } }),
  });
  const loc = start.headers.get("Location");
  if (!loc) throw new Error("Google Drive did not start the upload.");
  const up = await (await g(loc, { method: "PUT", headers: { "Content-Type": doc.file_type || "application/octet-stream" }, body: bytes })).json();
  const path = `${section} / ${year} / ${name}`;
  const upd: Record<string, unknown> = { drive_file_id: up.id, drive_url: up.webViewLink ?? `https://drive.google.com/file/d/${up.id}/view`, drive_path: path };
  if (!KEEP) upd.file_path = null;
  const u = await db.from("documents").update(upd).eq("id", doc.id);
  if (u.error) throw new Error(u.error.message);
  if (!KEEP) await db.storage.from("records").remove([doc.file_path]);
  return { id: doc.id, drive_url: upd.drive_url, path };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const connected = !!(SA?.client_email && SA?.private_key && ROOT);
  if (req.method === "GET") return json({ connected, account: SA?.client_email ?? null });
  try {
    if (!connected) return json({ error: "Google Drive is not connected yet (GOOGLE_SERVICE_ACCOUNT and DRIVE_ROOT_ID secrets)." }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const ok = await user.rpc("can_upload");
    if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { document_id, pending } = await req.json();
    if (pending) {
      // Files already in the portal but not yet on Drive, a few per call.
      const { data } = await db.from("documents").select("*").not("file_path", "is", null).is("drive_file_id", null).order("id").limit(5);
      const done: unknown[] = [];
      for (const d of data ?? []) { try { done.push(await sync(db, d)); } catch (e) { done.push({ id: d.id, error: String((e as Error).message ?? e) }); } }
      const left = await db.from("documents").select("id", { count: "exact", head: true }).not("file_path", "is", null).is("drive_file_id", null);
      return json({ ok: true, done, remaining: left.count ?? 0 });
    }
    const d = await db.from("documents").select("*").eq("id", document_id).single();
    if (d.error) return json({ error: "Entry not found" }, 404);
    return json({ ok: true, ...(await sync(db, d.data)) });
  } catch (e) {
    console.log("drive-sync error: " + String((e as Error)?.message ?? e));
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
