// Cloudflare R2 / S3-compatible storage helpers (server only).
// Credentials: S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET (+ optional S3_REGION).
import { AwsClient } from "aws4fetch";

export const S3_SECRET_NAMES = ["S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_BUCKET"] as const;

export function s3Missing(): string[] {
  return S3_SECRET_NAMES.filter((n) => !process.env[n]);
}

function cfg() {
  if (s3Missing().length) throw new Error("Object storage is not configured");
  const endpointValue = process.env["S3_ENDPOINT"];
  const accessKeyId = process.env["S3_ACCESS_KEY_ID"];
  const secretAccessKey = process.env["S3_SECRET_ACCESS_KEY"];
  const bucket = process.env["S3_BUCKET"];
  if (!endpointValue || !accessKeyId || !secretAccessKey || !bucket) throw new Error("Object storage is not configured");
  const endpoint = endpointValue.replace(/\/+$/, "");
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: process.env["S3_REGION"] || "auto",
  });
  return { client, base: `${endpoint}/${encodeURIComponent(bucket)}` };
}

const objUrl = (base: string, key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

export async function s3Enabled(): Promise<boolean> {
  if (s3Missing().length) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_settings").select("value").eq("key", "object_storage").maybeSingle();
  return !!(data?.value as any)?.enabled;
}

async function presign(method: "GET" | "PUT", key: string, expires: number, extra: Record<string, string> = {}) {
  const { client, base } = cfg();
  const u = new URL(objUrl(base, key));
  u.searchParams.set("X-Amz-Expires", String(expires));
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  const signed = await client.sign(new Request(u, { method }), { aws: { signQuery: true } });
  return signed.url;
}

export const s3UploadUrl = (key: string, seconds = 900) => presign("PUT", key, seconds);
export const s3DownloadUrl = (key: string, name: string, seconds = 60, download = true) =>
  presign("GET", key, seconds, { "response-content-disposition": `${download ? "attachment" : "inline"}; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` });

export async function s3Put(key: string, bytes: Uint8Array, mime: string) {
  const { client, base } = cfg();
  const body = new Blob([new Uint8Array(bytes)], { type: mime });
  const r = await client.fetch(objUrl(base, key), { method: "PUT", body, headers: { "Content-Type": mime } });
  if (!r.ok) throw new Error(`Storage upload failed (${r.status})`);
}

export async function s3Head(key: string) {
  const { client, base } = cfg();
  const r = await client.fetch(objUrl(base, key), { method: "HEAD" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Storage verification failed (${r.status})`);
  const size = Number(r.headers.get("content-length"));
  if (!r.headers.has("content-length") || !Number.isSafeInteger(size) || size < 0) throw new Error("Invalid storage size");
  return size;
}

export async function s3Delete(key: string) {
  const { client, base } = cfg();
  const r = await client.fetch(objUrl(base, key), { method: "DELETE" });
  if (!r.ok && r.status !== 404) throw new Error(`Storage deletion failed (${r.status})`);
}

export async function s3Check() {
  const { client, base } = cfg();
  const r = await client.fetch(`${base}?list-type=2&max-keys=1`);
  if (!r.ok) throw new Error(`Storage replied ${r.status}: ${(await r.text()).slice(0, 160)}`);
}
