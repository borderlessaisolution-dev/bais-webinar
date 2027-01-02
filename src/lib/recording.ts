import "server-only";
import { createHmac } from "node:crypto";
import { mkdir, appendFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./store";

/**
 * 直播录影 → Google Drive
 *
 * 老师的浏览器一边录、一边每几秒把一段影片送到这里（每段 ≤ 4MB），
 * 这里再接力送进 Google Drive（resumable upload）。录完就是一个完整的影片档。
 * Drive 用 Joe 一次性授权的帐号（refresh token 存在 app_settings），
 * 所以任何一台老师电脑都不用登入 Google。
 */

export const CHUNK = 256 * 1024; // Drive 规定：除了最后一段，每段都要是 256KB 的倍数
export const MAX_CHUNK = 16 * CHUNK; // 4MB（Vercel 一个请求最多 4.5MB）
export const DEFAULT_PARENT = "1u_WwT-_iLhsM9_iph34AF40nvpb9U9b5"; // Drive「webina record」

const mock = () => process.env.GOOGLE_DRIVE_MOCK === "1";
const MOCK_DIR = () => process.env.GOOGLE_DRIVE_MOCK_DIR || "/tmp/bais-drive-mock";
export const parentFolder = () => process.env.GOOGLE_DRIVE_PARENT_ID || DEFAULT_PARENT;

/* ---------------- 设定（refresh token 等） ---------------- */
type Settings = Record<string, unknown>;
const mem = globalThis as unknown as { __baisSettings?: Settings; __baisRecs?: Record<string, Recording> };

async function getSetting<T>(key: string): Promise<T | null> {
  const d = db();
  if (!d) return ((mem.__baisSettings ??= {})[key] as T) ?? null;
  const { data, error } = await d.from("app_settings").select("value").eq("key", key).maybeSingle();
  if (error) throw error;
  return (data?.value as T) ?? null;
}
async function setSetting(key: string, value: unknown) {
  const d = db();
  if (!d) {
    (mem.__baisSettings ??= {})[key] = value;
    return;
  }
  const { error } = await d.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}
async function delSetting(key: string) {
  const d = db();
  if (!d) {
    delete (mem.__baisSettings ??= {})[key];
    return;
  }
  await d.from("app_settings").delete().eq("key", key);
}

/* ---------------- Google 授权 ---------------- */
type DriveAuth = { refresh_token: string; email: string | null; connected_at: string };
const SCOPE = "https://www.googleapis.com/auth/drive openid email";

function secret() {
  return process.env.APP_SECRET || "dev-secret-change-me";
}
export function googleConfigured() {
  return mock() || (!!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET);
}
export function redirectUri(origin: string) {
  return `${process.env.NEXT_PUBLIC_SITE_URL || origin}/api/google/callback`;
}
/** state = slug.过期时间.签名，防止别人伪造授权回跳 */
export function signState(slug: string) {
  const exp = Date.now() + 10 * 60 * 1000;
  const body = `${slug}.${exp}`;
  return `${body}.${createHmac("sha256", secret()).update("gstate:" + body).digest("base64url").slice(0, 16)}`;
}
export function verifyState(state: string): string | null {
  const [slug, exp, sig] = state.split(".");
  if (!slug || !exp || !sig || Number(exp) < Date.now()) return null;
  const want = createHmac("sha256", secret()).update(`gstate:${slug}.${exp}`).digest("base64url").slice(0, 16);
  return want === sig ? slug : null;
}
export function authUrl(origin: string, slug: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: signState(slug),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}
export async function finishAuth(origin: string, code: string) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || "Google 没有给 refresh token");
  let email: string | null = null;
  try {
    const u = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${j.access_token}` } });
    email = (await u.json()).email ?? null;
  } catch {}
  await setSetting("google_drive", { refresh_token: j.refresh_token, email, connected_at: new Date().toISOString() } satisfies DriveAuth);
  tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 };
  return email;
}
export async function driveStatus() {
  if (mock()) return { configured: true, connected: true, email: "mock@drive.test" };
  const a = await getSetting<DriveAuth>("google_drive").catch(() => null);
  return { configured: googleConfigured(), connected: !!a?.refresh_token, email: a?.email ?? null };
}
export async function disconnectDrive() {
  tokenCache = null;
  await delSetting("google_drive");
}

let tokenCache: { token: string; exp: number } | null = null;
async function accessToken() {
  if (tokenCache && tokenCache.exp > Date.now()) return tokenCache.token;
  const a = await getSetting<DriveAuth>("google_drive");
  if (!a?.refresh_token) throw new Error("还没连接 Google Drive");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: a.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Google 授权过期，请重新连接 Google Drive（" + (j.error || r.status) + "）");
  tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 };
  return tokenCache.token;
}

/* ---------------- Drive：文件夹 + 上传 ---------------- */
async function gfetch(url: string, init: RequestInit = {}) {
  const t = await accessToken();
  return fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${t}` } });
}
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** 找（或建）一个子文件夹 */
export async function ensureFolder(parentId: string, name: string): Promise<string> {
  if (mock()) {
    const dir = path.join(MOCK_DIR(), name.replace(/[\\/]/g, "_"));
    await mkdir(dir, { recursive: true });
    return "mock:" + dir;
  }
  const query = `name = '${q(name)}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const r = await gfetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`);
  const j = await r.json();
  if (!r.ok) throw new Error("找不到 Drive 文件夹：" + (j.error?.message || r.status));
  if (j.files?.[0]?.id) return j.files[0].id as string;
  const c = await gfetch("https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
  });
  const cj = await c.json();
  if (!c.ok) throw new Error("建不了 Drive 文件夹：" + (cj.error?.message || c.status));
  return cj.id as string;
}

/** 开一个 resumable upload，回传 session 网址（只留在服务器） */
export async function startUpload(folderId: string, name: string, mime: string): Promise<string> {
  if (mock()) {
    const file = path.join(folderId.slice(5), name.replace(/[\\/]/g, "_"));
    await writeFile(file, new Uint8Array());
    return "mock:" + file;
  }
  const r = await gfetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink,size", {
    method: "POST",
    headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": mime },
    body: JSON.stringify({ name, parents: [folderId], mimeType: mime }),
  });
  if (!r.ok) throw new Error("Drive 开不了上传：" + (await r.text()).slice(0, 200));
  const loc = r.headers.get("location");
  if (!loc) throw new Error("Drive 没回传上传网址");
  return loc;
}

export type ChunkResult = { received: number; done: boolean; fileId?: string; link?: string };

/** 把一段资料送进 Drive；回传 Drive 已经收到几个 byte（下一段从这里开始） */
export async function putChunk(session: string, offset: number, data: Uint8Array, total: number | null): Promise<ChunkResult> {
  if (mock()) {
    const file = session.slice(5);
    const size = (await stat(file)).size;
    if (offset !== size) return { received: size, done: false };
    if (data.length) await appendFile(file, data);
    const received = size + data.length;
    const done = total !== null && received === total;
    return { received, done, fileId: done ? "mock-" + path.basename(file) : undefined, link: done ? "file://" + file : undefined };
  }
  const end = offset + data.length - 1;
  const range = data.length ? `bytes ${offset}-${end}/${total ?? "*"}` : `bytes */${total ?? "*"}`;
  const r = await gfetch(session, { method: "PUT", headers: { "content-range": range }, body: data.length ? Buffer.from(data) : undefined });
  if (r.status === 308) {
    const rg = r.headers.get("range"); // bytes=0-12345
    const received = rg ? Number(rg.split("-")[1]) + 1 : 0;
    return { received, done: false };
  }
  if (r.ok) {
    const j = await r.json().catch(() => ({}));
    return { received: total ?? offset + data.length, done: true, fileId: j.id, link: j.webViewLink || (j.id ? `https://drive.google.com/file/d/${j.id}/view` : undefined) };
  }
  // 网络问题：问 Drive 现在收到多少
  if (r.status >= 500 || r.status === 429) {
    const s = await gfetch(session, { method: "PUT", headers: { "content-range": `bytes */${total ?? "*"}` } });
    if (s.status === 308) {
      const rg = s.headers.get("range");
      return { received: rg ? Number(rg.split("-")[1]) + 1 : 0, done: false };
    }
  }
  throw new Error(`Drive 上传失败（${r.status}）：` + (await r.text()).slice(0, 200));
}

/* ---------------- 录影记录 ---------------- */
export type Recording = {
  id: string;
  webinar_slug: string;
  day: string | null;
  name: string;
  folder_id: string;
  session_uri: string;
  mime: string;
  bytes: number;
  status: "recording" | "done" | "failed";
  drive_file_id: string | null;
  link: string | null;
  started_at: string;
  ended_at: string | null;
};
export type PublicRecording = Omit<Recording, "session_uri" | "folder_id">;
export const toPublicRec = (rec: Recording): PublicRecording => {
  const r: Partial<Recording> = { ...rec };
  delete r.session_uri;
  delete r.folder_id;
  return r as PublicRecording;
};

export async function createRec(r: Omit<Recording, "id" | "bytes" | "status" | "drive_file_id" | "link" | "ended_at">): Promise<Recording> {
  const row: Recording = { ...r, id: crypto.randomUUID(), bytes: 0, status: "recording", drive_file_id: null, link: null, ended_at: null };
  const d = db();
  if (!d) {
    (mem.__baisRecs ??= {})[row.id] = row;
    return row;
  }
  const { data, error } = await d.from("recordings").insert(row).select("*").single();
  if (error) throw error;
  return data as Recording;
}
export async function getRec(id: string): Promise<Recording | null> {
  const d = db();
  if (!d) return mem.__baisRecs?.[id] ?? null;
  const { data } = await d.from("recordings").select("*").eq("id", id).maybeSingle();
  return (data as Recording) ?? null;
}
export async function updateRec(id: string, patch: Partial<Recording>) {
  const d = db();
  if (!d) {
    const cur = mem.__baisRecs?.[id];
    if (cur) Object.assign(cur, patch);
    return;
  }
  const { error } = await d.from("recordings").update(patch).eq("id", id);
  if (error) throw error;
}
export async function listRecs(slug: string): Promise<PublicRecording[]> {
  const d = db();
  if (!d) return Object.values(mem.__baisRecs ?? {}).filter((r) => r.webinar_slug === slug).sort((a, b) => b.started_at.localeCompare(a.started_at)).map(toPublicRec);
  const { data } = await d.from("recordings").select("*").eq("webinar_slug", slug).order("started_at", { ascending: false }).limit(50);
  return ((data as Recording[]) ?? []).map(toPublicRec);
}
