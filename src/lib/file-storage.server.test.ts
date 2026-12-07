import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { fileDownloadUrl, removeStoredFile, uploadStoredFile } from "./file-storage.server";

const s3 = vi.hoisted(() => ({ s3Enabled: vi.fn(), s3Put: vi.fn(), s3Delete: vi.fn(), s3DownloadUrl: vi.fn() }));
vi.mock("./object-storage.server", () => s3);
const bucket = { createSignedUrl: vi.fn(), upload: vi.fn(), remove: vi.fn() };
const from = vi.fn(() => bucket);
const client = { storage: { from } } as unknown as SupabaseClient<Database>;

describe("provider-aware file storage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    from.mockReturnValue(bucket);
    s3.s3Enabled.mockResolvedValue(false);
    s3.s3DownloadUrl.mockResolvedValue("https://bucket.example/signed");
    bucket.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://primary.example/signed" }, error: null });
    bucket.upload.mockResolvedValue({ error: null });
    bucket.remove.mockResolvedValue({ error: null });
  });
  it("routes arbitrary file bytes to S3 when enabled", async () => {
    s3.s3Enabled.mockResolvedValue(true);
    const bytes = new Uint8Array([0, 255, 42]);
    expect(await uploadStoredFile(client, "owner/file.zip", bytes, "application/zip"))
      .toEqual({ storage_provider: "s3", external_id: "owner/file.zip" });
    expect(s3.s3Put).toHaveBeenCalledWith("owner/file.zip", bytes, "application/zip");
    expect(from).not.toHaveBeenCalled();
  });
  it("keeps primary uploads working with S3 disabled", async () => {
    await uploadStoredFile(client, "owner/file.txt", new Uint8Array([65]), "text/plain");
    expect(from).toHaveBeenCalledWith("user-files");
    expect(bucket.upload).toHaveBeenCalledWith("owner/file.txt", new Uint8Array([65]), { contentType: "text/plain", upsert: false });
  });
  it("gives MCP a five-minute S3 download regardless of the current toggle", async () => {
    const url = await fileDownloadUrl(client, { name: "audio.mp3", storage_path: "owner/audio", external_id: "owner/audio", storage_provider: "s3" }, 300);
    expect(url).toBe("https://bucket.example/signed");
    expect(s3.s3DownloadUrl).toHaveBeenCalledWith("owner/audio", "audio.mp3", 300, true);
    expect(s3.s3Enabled).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
  it("uses inline previews with the share's remaining lifetime", async () => {
    await fileDownloadUrl(client, { name: "image.png", storage_path: "owner/image", storage_provider: "s3" }, 17, false);
    expect(s3.s3DownloadUrl).toHaveBeenCalledWith("owner/image", "image.png", 17, false);
  });
  it("downloads existing primary files even after S3 is enabled", async () => {
    s3.s3Enabled.mockResolvedValue(true);
    expect(await fileDownloadUrl(client, { name: "old.pdf", storage_path: "owner/old.pdf" }, 60)).toBe("https://primary.example/signed");
    expect(bucket.createSignedUrl).toHaveBeenCalledWith("owner/old.pdf", 60, { download: "old.pdf" });
    expect(s3.s3DownloadUrl).not.toHaveBeenCalled();
  });
  it("propagates deletion failure so callers retain the file for retry", async () => {
    s3.s3Delete.mockRejectedValue(new Error("Storage deletion failed"));
    await expect(removeStoredFile(client, { storage_path: "owner/file", storage_provider: "s3" })).rejects.toThrow("Storage deletion failed");
    expect(bucket.remove).not.toHaveBeenCalled();
  });
  it("does not disguise failed S3 uploads as successful primary uploads", async () => {
    s3.s3Enabled.mockResolvedValue(true);
    s3.s3Put.mockRejectedValue(new Error("Unavailable"));
    await expect(uploadStoredFile(client, "owner/file", new Uint8Array([1]), "text/plain")).rejects.toThrow("Unavailable");
    expect(bucket.upload).not.toHaveBeenCalled();
  });
});