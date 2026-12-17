// Files every uploaded record on Google Drive, by section and year:
//   KIET Records – Registrar Secretariat / <Section> / <Year> / "<date> – <ref> – <subject>.<ext>"
// then stores the Drive link on the register entry and frees the portal's own storage copy.
//
// Two ways to connect (the first that is set up is used):
//  1) An office account (e.g. asst.registrar@kiet.edu.pk) connected once from Users & Roles → Google Drive.
//     Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (OAuth client, Web application, redirect URI = this function's URL).
//     The refresh token is kept in the private table drive_connection (no client access).
//     Scope drive.file: the portal sees only the files and folders it created itself.
//  2) A service account on a Shared Drive. Secrets: GOOGLE_SERVICE_ACCOUNT (JSON) and DRIVE_ROOT_ID.
// Optional: KEEP_PORTAL_COPY=true keeps the portal copy as well.
//
// Actions: GET → status; GET ?code&state → Google's return after "Allow";
// POST {action:'connect', return_to} / {action:'disconnect'} (admins);
// POST {action:'view', document_id | file_id} → the file's bytes (anyone who can read the register);
// POST {document_id} or {pending:true} → file on Drive, main file and supporting files (anyone who can upload).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "content-type, content-disposition" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SELF = SB_URL + "/functions/v1/drive-sync";
const CID = (Deno.env.get("GOOGLE_CLIENT_ID") ?? "").trim();
const CSECRET = (Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "").trim();
const SA_RAW = Deno.env.get("GOOGLE_SERVICE_ACCOUNT") ?? "";
const SA_ROOT = (Deno.env.get("DRIVE_ROOT_ID") ?? "").trim();
const KEEP = /^true$/i.test(Deno.env.get("KEEP_PORTAL_COPY") ?? "");
const DRIVE = "https://www.googleapis.com/drive/v3";
const ROOT_NAME = "KIET Records – Registrar Secretariat";
const RETURN_OK = /^(https:\/\/(reg\.kiet\.edu\.pk|nasirhussain92\.github\.io)\/|http:\/\/localhost(:\d+)?\/)/;
const SECTIONS: Record<string, string> = {
  governance: "Governance (Meetings & Committees)", appointments: "Appointments", policies: "Policies & Manuals", forms: "Forms",
  accreditation: "Accreditation", linkages: "Linkages & MoUs", events: "Events & Conferences", convocation: "Convocation",
  calendars: "Calendars", navttc: "NAVTTC", records: "Correspondence",
};

let SA: any = null;
try { SA = SA_RAW ? JSON.parse(SA_RAW) : null; } catch { SA = null; }
const admin = () => createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Conn = { mode: "oauth" | "sa"; account: string; root: string | null; refresh?: string };
async function connection(db: any): Promise<Conn | null> {
  if (CID && CSECRET) {
    const { data } = await db.from("drive_connection").select("*").eq("id", 1).maybeSingle();
    if (data?.refresh_token) return { mode: "oauth", account: data.account, root: data.root_folder_id, refresh: data.refresh_token };
  }
  if (SA?.client_email && SA?.private_key && SA_ROOT) return { mode: "sa", account: SA.client_email, root: SA_ROOT };
  return null;
}

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const u = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ""; for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

let TOKEN: { v: string; exp: number; key: string } | null = null;
async function token(c: Conn): Promise<string> {
  const key = c.mode + c.account;
  if (TOKEN && TOKEN.key === key && TOKEN.exp > Date.now() + 60000) return TOKEN.v;
  let r: Response;
  if (c.mode === "oauth") {
    r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh!, client_id: CID, client_secret: CSECRET }) });
  } else {
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({ iss: SA.client_email, scope: "https://www.googleapis.com/auth/drive", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
    const pem = String(SA.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const der = Uint8Array.from(atob(pem), ch => ch.charCodeAt(0));
    const k = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(head + "." + claim));
    r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: head + "." + claim + "." + b64url(sig) }) });
  }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error === "invalid_grant"
    ? `Google no longer accepts the connection for ${c.account}. An administrator should connect Google Drive again (Users & Roles).`
    : "Google sign-in failed: " + (j.error_description ?? j.error ?? r.status));
  TOKEN = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000, key };
  return TOKEN.v;
}

async function g(c: Conn, path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith("http") ? path : DRIVE + path, { ...init, headers: { Authorization: "Bearer " + await token(c), ...(init.headers ?? {}) } });
  if (!r.ok) { const t = await r.text(); throw new Error(`Google Drive ${r.status}: ${t.slice(0, 300)}`); }
  return r;
}

const ALL = "supportsAllDrives=true&includeItemsFromAllDrives=true";
const folderCache = new Map<string, string>();
async function folder(c: Conn, parent: string, name: string): Promise<string> {
  const k = parent + "/" + name;
  if (folderCache.has(k)) return folderCache.get(k)!;
  const q = `name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and '${parent}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const f = await (await g(c, `/files?q=${encodeURIComponent(q)}&fields=files(id)&${ALL}${c.mode === "sa" ? "&corpora=allDrives" : ""}`)).json();
  let id = f.files?.[0]?.id;
  if (!id) id = (await (await g(c, `/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parent] }) })).json()).id;
  folderCache.set(k, id);
  return id;
}

// The office account's top folder: made once by the portal in that account's My Drive, then remembered.
async function root(db: any, c: Conn): Promise<string> {
  if (c.root) {
    try {
      const f = await (await g(c, `/files/${c.root}?fields=id,trashed&supportsAllDrives=true`)).json();
      if (!f.trashed) return c.root;
    } catch { /* gone: make a new one */ }
    if (c.mode === "sa") throw new Error("The Shared Drive folder (DRIVE_ROOT_ID) cannot be reached.");
  }
  const id = await folder(c, "root", ROOT_NAME);
  await db.from("drive_connection").update({ root_folder_id: id }).eq("id", 1);
  c.root = id;
  return id;
}

const clean = (s: string) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, "-").replace(/\s+/g, " ").trim();

async function put(c: Conn, parent: string, name: string, bytes: Uint8Array, type: string, description: string, props: Record<string, string>) {
  const start = await g(c, `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink`, {
    method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": type, "X-Upload-Content-Length": String(bytes.length) },
    body: JSON.stringify({ name, parents: [parent], description, appProperties: props }),
  });
  const loc = start.headers.get("Location");
  if (!loc) throw new Error("Google Drive did not start the upload.");
  const up = await (await g(c, loc, { method: "PUT", headers: { "Content-Type": type }, body: bytes })).json();
  return { id: up.id as string, url: (up.webViewLink ?? `https://drive.google.com/file/d/${up.id}/view`) as string };
}

async function sync(db: any, c: Conn, doc: any) {
  const date = doc.doc_date || doc.received_on || String(doc.created_at ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10);
  const section = SECTIONS[doc.link_module ?? ""] ?? SECTIONS.records;
  const year = date.slice(0, 4);
  const base = clean([date, doc.ref_no, doc.title].filter(Boolean).join(" – ")).slice(0, 150);
  const where = async () => folder(c, await folder(c, await root(db, c), section), year);
  const desc = [doc.ref_no, doc.title, "KIET Records Portal entry " + doc.id].filter(Boolean).join(" | ");
  const out: Record<string, unknown> = { id: doc.id };
  let parent: string | null = null;

  if (doc.file_path && !doc.drive_file_id) {
    const dl = await db.storage.from("records").download(doc.file_path);
    if (dl.error) throw new Error("Could not read the portal copy: " + dl.error.message);
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    const ext = (doc.file_name ?? doc.file_path).match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? "";
    parent = await where();
    const up = await put(c, parent, base + ext, bytes, doc.file_type || "application/octet-stream", desc, { kiet_record_id: String(doc.id) });
    const path = `${ROOT_NAME} / ${section} / ${year} / ${base}${ext}`;
    const upd: Record<string, unknown> = { drive_file_id: up.id, drive_url: up.url, drive_path: path };
    if (!KEEP) upd.file_path = null;
    const u = await db.from("documents").update(upd).eq("id", doc.id);
    if (u.error) throw new Error(u.error.message);
    if (!KEEP) await db.storage.from("records").remove([doc.file_path]);
    out.drive_url = up.url; out.path = path;
  }

  // Supporting files of the same entry, in the same folder, named after the entry.
  const { data: extra } = await db.from("document_files").select("*").eq("document_id", doc.id).not("file_path", "is", null).is("drive_file_id", null).order("sort").order("id");
  let n = 0;
  for (const x of extra ?? []) {
    const dl = await db.storage.from("records").download(x.file_path);
    if (dl.error) throw new Error(`Could not read ${x.file_name}: ` + dl.error.message);
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    parent ??= await where();
    const name = clean(`${base} – ${x.label || "supporting"} – ${x.file_name ?? "file"}`).slice(0, 200);
    const up = await put(c, parent, name, bytes, x.file_type || "application/octet-stream", desc + " | supporting file", { kiet_record_id: String(doc.id), kiet_file_id: String(x.id) });
    const upd: Record<string, unknown> = { drive_file_id: up.id, drive_url: up.url, drive_path: `${ROOT_NAME} / ${section} / ${year} / ${name}` };
    if (!KEEP) upd.file_path = null;
    const u = await db.from("document_files").update(upd).eq("id", x.id);
    if (u.error) throw new Error(u.error.message);
    if (!KEEP) await db.storage.from("records").remove([x.file_path]);
    n++;
  }
  if (n) out.supporting = n;
  if (!out.path && !n) out.skipped = doc.drive_file_id ? "already on Drive" : "no file in the portal";
  return out;
}

const back = (to: string, q: string) => Response.redirect(to + (to.includes("?") ? "&" : "?") + q, 302);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  const u = new URL(req.url);

  if (req.method === "GET") {
    const state = u.searchParams.get("state");
    if (state) {
      // Google's return after "Allow".
      const st = await db.from("drive_oauth_state").select("*").eq("state", state).maybeSingle();
      await db.from("drive_oauth_state").delete().eq("state", state);
      const to = st.data?.return_to && RETURN_OK.test(st.data.return_to) ? st.data.return_to : "https://reg.kiet.edu.pk/#/users";
      if (!st.data || Date.now() - new Date(st.data.created_at).getTime() > 15 * 60000) return back(to, "drive=expired");
      const code = u.searchParams.get("code");
      if (!code) return back(to, "drive=" + encodeURIComponent(u.searchParams.get("error") ?? "cancelled"));
      const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: CID, client_secret: CSECRET, redirect_uri: SELF }) });
      const j = await r.json();
      if (!r.ok || !j.refresh_token) { console.log("drive-sync connect error: " + JSON.stringify(j).slice(0, 300)); return back(to, "drive=failed"); }
      let email = "";
      try { email = JSON.parse(atob(String(j.id_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email ?? ""; } catch { /* below */ }
      if (!/@kiet\.edu\.pk$/i.test(email)) return back(to, "drive=notkiet");
      const prev = await db.from("drive_connection").select("account, root_folder_id").eq("id", 1).maybeSingle();
      const keepRoot = prev.data?.account?.toLowerCase() === email.toLowerCase() ? prev.data.root_folder_id : null;
      await db.from("drive_connection").upsert({ id: 1, account: email, refresh_token: j.refresh_token, root_folder_id: keepRoot, connected_by: st.data.email, connected_at: new Date().toISOString() });
      TOKEN = null;
      try { const c = await connection(db); if (c) await root(db, c); } catch (e) { console.log("drive-sync root error: " + (e as Error).message); }
      return back(to, "drive=connected");
    }
    const c = await connection(db);
    return json({ connected: !!c, account: c?.account ?? null, mode: c?.mode ?? null, can_connect: !!(CID && CSECRET), folder: c?.root ? `https://drive.google.com/drive/folders/${c.root}` : null });
  }

  try {
    const auth = req.headers.get("Authorization") ?? "";
    const user = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const body = await req.json().catch(() => ({}));

    if (body.action === "connect" || body.action === "disconnect") {
      const role = await user.rpc("current_role_in_app");
      if (role.data !== "admin") return json({ error: "Only an administrator can connect Google Drive." }, 403);
      if (body.action === "disconnect") { await db.from("drive_connection").delete().eq("id", 1); TOKEN = null; return json({ ok: true }); }
      if (!CID || !CSECRET) return json({ error: "The Google sign-in client is not set up yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets)." }, 503);
      const me = await user.auth.getUser();
      const state = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
      const to = typeof body.return_to === "string" && RETURN_OK.test(body.return_to) ? body.return_to : "https://reg.kiet.edu.pk/#/users";
      await db.from("drive_oauth_state").insert({ state, email: me.data.user?.email ?? null, return_to: to });
      const p = new URLSearchParams({ client_id: CID, redirect_uri: SELF, response_type: "code", access_type: "offline", prompt: "consent select_account",
        scope: "openid email https://www.googleapis.com/auth/drive.file", hd: "kiet.edu.pk", login_hint: body.login_hint || "asst.registrar@kiet.edu.pk", state });
      return json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + p });
    }

    if (body.action === "view") {
      const ok = await user.rpc("can_read");
      if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
      const d = body.file_id
        ? await db.from("document_files").select("drive_file_id, file_name, file_type").eq("id", body.file_id).single()
        : await db.from("documents").select("drive_file_id, file_name, file_type").eq("id", body.document_id).single();
      if (d.error || !d.data?.drive_file_id) return json({ error: "This entry has no file on Drive." }, 404);
      const c = await connection(db);
      if (!c) return json({ error: "Google Drive is not connected." }, 503);
      const f = await fetch(`${DRIVE}/files/${d.data.drive_file_id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: "Bearer " + await token(c) } });
      if (!f.ok) return json({ error: f.status === 404 ? "The portal cannot reach this file on Drive (it was filed from another account, or was moved or deleted). Use “Open on Drive”." : "Google Drive " + f.status }, f.status === 404 ? 404 : 502);
      return new Response(f.body, { headers: { ...cors, "Content-Type": d.data.file_type || f.headers.get("content-type") || "application/octet-stream", "Content-Disposition": `inline; filename="${String(d.data.file_name ?? "file").replace(/[^\w.\- ]/g, "_")}"` } });
    }

    const ok = await user.rpc("can_upload");
    if (ok.error || ok.data !== true) return json({ error: "Not allowed" }, 403);
    const c = await connection(db);
    if (!c) return json({ error: "Google Drive is not connected yet. An administrator can connect it from Users & Roles." }, 503);
    if (body.pending) {
      const sf = await db.from("document_files").select("document_id").not("file_path", "is", null).is("drive_file_id", null).limit(200);
      const sIds = [...new Set((sf.data ?? []).map((r: any) => r.document_id))];
      const orQ = `and(file_path.not.is.null,drive_file_id.is.null)` + (sIds.length ? `,id.in.(${sIds.join(",")})` : "");
      const { data } = await db.from("documents").select("*").or(orQ).order("id").limit(5);
      const done: unknown[] = [];
      for (const d of data ?? []) { try { done.push(await sync(db, c, d)); } catch (e) { done.push({ id: d.id, error: String((e as Error).message ?? e) }); } }
      const left = await db.from("documents").select("id", { count: "exact", head: true }).not("file_path", "is", null).is("drive_file_id", null);
      const leftS = await db.from("document_files").select("id", { count: "exact", head: true }).not("file_path", "is", null).is("drive_file_id", null);
      return json({ ok: true, done, remaining: (left.count ?? 0) + (leftS.count ?? 0) });
    }
    const d = await db.from("documents").select("*").eq("id", body.document_id).single();
    if (d.error) return json({ error: "Entry not found" }, 404);
    return json({ ok: true, ...(await sync(db, c, d.data)) });
  } catch (e) {
    console.log("drive-sync error: " + String((e as Error)?.message ?? e));
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
