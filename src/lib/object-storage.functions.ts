import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Admins only");
}

export const getObjectStorageMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const s = await import("@/lib/object-storage.server");
    return { enabled: await s.s3Enabled() };
  });

export const getObjectStorageAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const s = await import("@/lib/object-storage.server");
    const missing = s.s3Missing();
    const { data } = await context.supabase.from("app_settings").select("value").eq("key", "object_storage").maybeSingle();
    let check: { ok: boolean; message: string } | null = null;
    if (!missing.length) {
      try { await s.s3Check(); check = { ok: true, message: "Connected to bucket" }; }
      catch (e) { console.error(e); check = { ok: false, message: "Could not reach the bucket — check the keys and bucket name" }; }
    }
    return { configured: !missing.length, missing, enabled: !!(data?.value as any)?.enabled, check };
  });

export const setObjectStorageEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("app_settings")
      .upsert({ key: "object_storage", value: { enabled: data.enabled }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Step 1: get a short-lived direct upload URL for a key inside the caller's own prefix.
export const startObjectUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().min(1).max(255) }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("@/lib/object-storage.server");
    if (!(await s.s3Enabled())) throw new Error("Object storage is off");
    const rand = crypto.randomUUID().replace(/-/g, "");
    const key = `${context.userId}/${rand}-${data.name.replace(/[^\w.\-]+/g, "_")}`;
    return { key, url: await s.s3UploadUrl(key) };
  });

// Step 2: after the browser PUT succeeds, verify the object and record it.
export const finishObjectUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    key: z.string().min(1).max(600), name: z.string().min(1).max(255),
    mime: z.string().max(200), folderId: z.string().uuid().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    if (!data.key.startsWith(`${context.userId}/`)) throw new Error("Invalid upload");
    const s = await import("@/lib/object-storage.server");
    const size = await s.s3Head(data.key);
    if (size === null) throw new Error("Upload not found in storage");
    const { error } = await context.supabase.from("files").insert({
      user_id: context.userId, folder_id: data.folderId, name: data.name, size,
      mime_type: data.mime || "application/octet-stream",
      storage_path: data.key, storage_provider: "s3", external_id: data.key,
    });
    if (error) throw new Error(error.message);
    const { data: prof } = await context.supabase.from("profiles").select("storage_used").eq("id", context.userId).maybeSingle();
    await context.supabase.from("profiles").update({ storage_used: Number(prof?.storage_used ?? 0) + size }).eq("id", context.userId);
    return { ok: true, size };
  });

// Owner (via RLS) gets a 60-second download link.
export const getObjectDownloadLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: f } = await context.supabase.from("files")
      .select("id, name, storage_provider, external_id").eq("id", data.fileId).maybeSingle();
    if (!f || f.storage_provider !== "s3" || !f.external_id) throw new Error("File not found");
    const s = await import("@/lib/object-storage.server");
    return { url: await s.s3DownloadUrl(f.external_id, f.name) };
  });

// Owner (via RLS) removes the bucket object for an S3-stored file.
export const deleteObjectFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: f } = await context.supabase.from("files")
      .select("id, storage_provider, external_id").eq("id", data.fileId).maybeSingle();
    if (!f || f.storage_provider !== "s3" || !f.external_id) return { ok: false };
    if (!f.external_id.startsWith(`${context.userId}/`)) throw new Error("Not allowed");
    const s = await import("@/lib/object-storage.server");
    await s.s3Delete(f.external_id);
    return { ok: true };
  });
