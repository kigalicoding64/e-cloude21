import { describe, it, expect } from "vitest";
import { keroCandidates, shouldFallback, prepareKeroBody, rebrandText, isKeroModel } from "@/lib/kero";

describe("kero", () => {
  it("recognizes aliases only", () => {
    expect(isKeroModel("kero-chat")).toBe(true);
    expect(isKeroModel("openai/gpt-4o")).toBe(false);
  });
  it("drops models discovery says are unavailable", () => {
    expect(keroCandidates("kero-coder", ["z-ai/glm-5.3-flash"])).toEqual(["z-ai/glm-5.3-flash"]);
  });
  it("falls back on rate limit and outage, not on bad requests", () => {
    expect(shouldFallback(429)).toBe(true);
    expect(shouldFallback(503)).toBe(true);
    expect(shouldFallback(401)).toBe(false);
  });
  it("strips caller identity and brands the reply", () => {
    const b = prepareKeroBody({ model: "kero-chat", user: "u1", messages: [{ role: "user", content: "hi" }] }, "meta/x");
    expect(b.user).toBeUndefined();
    expect(b.model).toBe("meta/x");
    expect((b.messages as unknown[]).length).toBe(2);
    expect(rebrandText('{"model":"meta/x"}', "kero-chat", "meta/x")).toBe('{"model":"kero-chat"}');
  });
});

import { routeKero, resolveKero } from "@/lib/kero";
describe("kero auto router", () => {
  it("routes code to kero-coder", () => expect(routeKero([{ role: "user", content: "Fix this python function please" }])).toBe("kero-coder"));
  it("routes reasoning to kero-reason", () => expect(routeKero([{ role: "user", content: "Solve this equation step by step: 3x + 7 = 22, and show the logic carefully." }])).toBe("kero-reason"));
  it("routes short chat to kero-fast", () => expect(routeKero([{ role: "user", content: "Hello!" }])).toBe("kero-fast"));
  it("resolves kero and tiers, rejects others", () => {
    expect(resolveKero("kero-coder", [])).toBe("kero-coder");
    expect(resolveKero("kero", [{ role: "user", content: "hi" }])).toBe("kero-fast");
    expect(resolveKero("openai/gpt-4o", [])).toBeNull();
  });
});

import { modelCapability, keroBranding } from "@/lib/kero";
describe("kero inventory", () => {
  it("classifies capability", () => {
    expect(modelCapability("nvidia/nv-embedqa-mistral-7b-v2")).toBe("Embedding");
    expect(modelCapability("poolside/laguna-xs-2.1")).toBe("Coding");
    expect(modelCapability("fastino/gliner2-pii")).toBe("Safety");
  });
  it("finds branding rank", () => {
    expect(keroBranding("poolside/laguna-xs-2.1")).toContainEqual({ alias: "kero-coder", rank: 1 });
    expect(keroBranding("x/none")).toEqual([]);
  });
});

import { fillEmptyContent } from "@/lib/kero";
import { hasScope, normalizeScopes } from "@/lib/api-errors";
describe("kero reply + ai scope", () => {
  it("fills null content from reasoning", () => {
    const out = JSON.parse(fillEmptyContent(JSON.stringify({ choices: [{ message: { content: null, reasoning_content: "hi" } }] })));
    expect(out.choices[0].message.content).toBe("hi");
  });
  it("ai scope is kept and required separately", () => {
    expect(normalizeScopes(["read", "ai"])).toEqual(["read", "ai"]);
    expect(hasScope(["read"], "ai")).toBe(false);
  });
});
