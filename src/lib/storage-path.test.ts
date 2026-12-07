import { describe, expect, it } from "vitest";
import { ownsStoragePath } from "./storage-path";

describe("storage key ownership", () => {
  it("accepts only the caller's prefix", () => {
    expect(ownsStoragePath("alice/s3/file.zip", "alice")).toBe(true);
    expect(ownsStoragePath("bob/s3/file.zip", "alice")).toBe(false);
    expect(ownsStoragePath("alice-other/file.zip", "alice")).toBe(false);
  });
  it("rejects URL-normalizing path escapes", () => {
    expect(ownsStoragePath("alice/../bob/file", "alice")).toBe(false);
    expect(ownsStoragePath("alice/./file", "alice")).toBe(false);
    expect(ownsStoragePath("alice/..\\bob/file", "alice")).toBe(false);
    expect(ownsStoragePath("alice//file", "alice")).toBe(false);
  });
});