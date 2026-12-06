import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Client = SupabaseClient<Database>;
export type StoredFile = {
  storage_path: string;
  storage_provider?: string | null;
  external_id?: string | null;
  name: string;
};

// Callers must authorize the row first (owner/RLS or a validated share).
export async function fileDownloadUrl(client: Client, file: StoredFile, seconds: number, download = true) {
  if (file.storage_provider === "s3") {
    const s3 = await import("./object-storage.server");
    return s3.s3DownloadUrl(file.external_id || file.storage_path, file.name, seconds, download);
  }
  if (file.storage_provider === "streamtape") throw new Error("Use the video link endpoint for this file");
  const { data, error } = await client.storage.from("user-files").createSignedUrl(
    file.storage_path, seconds, download ? { download: file.name } : {},
  );
  if (error || !data) throw new Error("Could not create download link");
  return data.signedUrl;
}

export async function uploadStoredFile(client: Client, path: string, bytes: Uint8Array, mime: string) {
  const s3 = await import("./object-storage.server");
  if (await s3.s3Enabled()) {
    await s3.s3Put(path, bytes, mime);
    return { storage_provider: "s3", external_id: path };
  }
  const { error } = await client.storage.from("user-files").upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw new Error("Upload failed");
  return { storage_provider: "supabase", external_id: null };
}

export async function removeStoredFile(client: Client, file: Omit<StoredFile, "name">) {
  if (file.storage_provider === "s3") {
    const s3 = await import("./object-storage.server");
    await s3.s3Delete(file.external_id || file.storage_path);
    return;
  }
  if (file.storage_provider === "streamtape") throw new Error("Video deletion must use the video provider");
  const { error } = await client.storage.from("user-files").remove([file.storage_path]);
  if (error) throw new Error("Storage deletion failed");
}