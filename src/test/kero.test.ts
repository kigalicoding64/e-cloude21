import { describe, it, expect } from "vitest";
import { keroCandidates, shouldFallback, prepareKeroBody, rebrandText, isKeroModel } from "@/lib/kero";

describe("kero", () => {
  it("recognizes aliases only", () => {
    expect(isKeroModel("kero-chat")).toBe(true);
    expect(isKeroModel("openai/gpt-4o")).toBe(false);
  });
  it("drops models discovery says are unavailable", () => {
    expect(keroCandidates("kero-coder", ["meta/llama-3.3-70b-instruct"])).toEqual(["meta/llama-3.3-70b-instruct"]);
  });
  it("falls back on rate limit and outage, not on bad requests", () => {
    expect(shouldFallback(429)).toBe(true);
    expect(shouldFallback(503)).toBe(true);
    expect(shouldFallback(400)).toBe(false);
  });
  it("strips caller identity and brands the reply", () => {
    const b = prepareKeroBody({ model: "kero-chat", user: "u1", messages: [{ role: "user", content: "hi" }] }, "meta/x");
    expect(b.user).toBeUndefined();
    expect(b.model).toBe("meta/x");
    expect((b.messages as unknown[]).length).toBe(2);
    expect(rebrandText('{"model":"meta/x"}', "kero-chat", "meta/x")).toBe('{"model":"kero-chat"}');
  });
});
