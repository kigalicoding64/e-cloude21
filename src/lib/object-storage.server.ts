// Cloudflare R2 / S3-compatible storage helpers (server only).
// Credentials: S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET (+ optional S3_REGION).
import { AwsClient } from "aws4fetch";

export const S3_SECRET_NAMES = ["S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_BUCKET"] as const;

export function s3Missing(): string[] {
  return S3_SECRET_NAMES.filter((n) => !process.env[n]);
}

function cfg() {
  if (s3Missing().length) throw new Error("Object storage is not configured");
  const endpoint = process.env["S3_ENDPOINT"]!.replace(/\/+$/, "");
  const client = new AwsClient({
    accessKeyId: process.env["S3_ACCESS_KEY_ID"]!,
    secretAccessKey: process.env["S3_SECRET_ACCESS_KEY"]!,
    service: "s3",
    region: process.env["S3_REGION"] || "auto",
  });
  return { client, base: `${endpoint}/${encodeURIComponent(process.env["S3_BUCKET"]!)}` };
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

export const s3UploadUrl = (key: string) => presign("PUT", key, 900);
export const s3DownloadUrl = (key: string, name: string, seconds = 60) =>
  presign("GET", key, seconds, { "response-content-disposition": `attachment; filename="${name.replace(/["\\\r\n]/g, "_")}"` });

export async function s3Head(key: string) {
  const { client, base } = cfg();
  const r = await client.fetch(objUrl(base, key), { method: "HEAD" });
  return r.ok ? Number(r.headers.get("content-length") ?? 0) : null;
}

export async function s3Delete(key: string) {
  const { client, base } = cfg();
  await client.fetch(objUrl(base, key), { method: "DELETE" });
}

export async function s3Check() {
  const { client, base } = cfg();
  const r = await client.fetch(`${base}?list-type=2&max-keys=1`);
  if (!r.ok) throw new Error(`Storage replied ${r.status}: ${(await r.text()).slice(0, 160)}`);
}
