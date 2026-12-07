import { createFileRoute } from "@tanstack/react-router";
import { corsPreflight } from "@/lib/cors";
import { ownsStoragePath } from "@/lib/storage-path";

// POST /api/public/v1/files/commit
// Body: { storage_path, name?, folder_id?, mime_type? }
// Registers a file uploaded directly via a signed upload URL. Idempotent when
// an Idempotency-Key header is supplied (and inherently safe to retry).
export const Route = createFileRoute("/api/public/v1/files/commit")({
  server: {
    handlers: {
      OPTIONS: async () => corsPreflight(),
      POST: async ({ request }) => {
        const { authorize, apiError, json, beginIdempotency, finishIdempotency } =
          await import("@/lib/api-auth.server");
        const { caller, error } = await authorize(request, "upload");
        if (error) return error;

        const body = (await request.json().catch(() => null)) as {
          storage_path?: unknown; name?: unknown; folder_id?: unknown; mime_type?: unknown; storage_provider?: unknown;
        } | null;
        const storagePath = String(body?.storage_path ?? "");
        if (!ownsStoragePath(storagePath, caller.userId)) {
          return apiError("validation_failed", "Invalid 'storage_path'");
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (body?.folder_id) {
          const { data: folder } = await supabaseAdmin.from("folders").select("id").eq("id", String(body?.folder_id)).eq("user_id", caller.userId).maybeSingle();
          if (!folder) return apiError("not_found", "Folder not found");
        }

        // Already committed? Return the existing row (natural idempotency).
        const { data: existing } = await supabaseAdmin
          .from("files")
          .select("id,name,size,mime_type,folder_id,created_at")
          .eq("user_id", caller.userId)
          .eq("storage_path", storagePath)
          .maybeSingle();
        if (existing) return json(existing, 200, { "Idempotent-Replayed": "true" });

        const { replay, handle } = await beginIdempotency(
          request, caller, "POST /files/commit", storagePath,
        );
        if (replay) return replay;

        const dir = storagePath.slice(0, storagePath.lastIndexOf("/")) || caller.userId;
        const base = storagePath.slice(storagePath.lastIndexOf("/") + 1);
        const external = body?.storage_provider === "s3" || storagePath.startsWith(`${caller.userId}/s3/`);
        const s3 = await import("@/lib/object-storage.server");
        let size: number | null;
        let storedMime = "application/octet-stream";
        try {
          if (external) size = await s3.s3Head(storagePath);
          else {
            const { data: listed, error: listError } = await supabaseAdmin.storage.from("user-files").list(dir, { search: base });
            if (listError) throw listError;
            const obj = listed?.find((o) => o.name === base);
            size = obj ? Number((obj.metadata as { size?: number } | null)?.size ?? 0) : null;
            storedMime = (obj?.metadata as { mimetype?: string } | null)?.mimetype ?? storedMime;
          }
        } catch {
          await finishIdempotency(handle, 500, null);
          return apiError("storage_error", "Could not verify upload");
        }
        if (size === null) {
          await finishIdempotency(handle, 409, null);
          return apiError("upload_incomplete", "Upload not found in storage — PUT the bytes before committing");
        }
        const { data: prof } = await supabaseAdmin.from("profiles").select("storage_used,storage_quota").eq("id", caller.userId).maybeSingle();
        if (prof && Number(prof.storage_used) + size > Number(prof.storage_quota)) {
          await finishIdempotency(handle, 413, null);
          return apiError("quota_exceeded", "Storage quota exceeded");
        }
        const mime =
          (body?.mime_type ? String(body.mime_type) : null) ??
          storedMime;
        const name = String(body?.name ?? base.replace(/^[0-9a-f]{32}-/, "")).slice(0, 200);

        const { data: row, error: dbErr } = await supabaseAdmin.from("files").insert({
          user_id: caller.userId,
          folder_id: body?.folder_id ? String(body.folder_id) : null,
          name,
          size,
          mime_type: mime,
          storage_path: storagePath,
          storage_provider: external ? "s3" : "supabase",
          external_id: external ? storagePath : null,
        }).select("id,name,size,mime_type,folder_id,created_at").single();
        if (dbErr) {
          await finishIdempotency(handle, 500, null);
          return apiError("internal_error", dbErr.message);
        }

        await supabaseAdmin.from("profiles")
          .update({ storage_used: Number(prof?.storage_used ?? 0) + size })
          .eq("id", caller.userId);

        await finishIdempotency(handle, 201, row);
        return json(row, 201);
      },
    },
  },
});
