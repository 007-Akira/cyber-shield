import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DisabledInference,
  HttpInference,
  validPrediction,
} from "../server/inference";
import { emptyState, execute } from "../server/domain";
const key = "test-inference-service-secret-".repeat(2);
const prediction = {
  message_id: "m-1",
  predicted_label: "Offensive" as const,
  confidence: 0.08,
  model_version: "CyberShield-v0.1",
};
afterEach(() => vi.unstubAllGlobals());
describe("binary model integration", () => {
  it("validates binary labels, scores, versions and message identity", () => {
    expect(validPrediction(prediction, "m-1")).toBe(true);
    for (const invalid of [
      { ...prediction, message_id: "m-2" },
      { ...prediction, predicted_label: "Offensive_Untargetede" },
      { ...prediction, confidence: NaN },
      { ...prediction, confidence: 2 },
      { ...prediction, model_version: "" },
    ])
      expect(validPrediction(invalid, "m-1")).toBe(false);
  });
  it("uses authenticated server-to-server requests and checks health", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(prediction)))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ready: true,
            model_version: "CyberShield-v0.1",
            threshold: 0.06,
          }),
        ),
      );
    vi.stubGlobal("fetch", mocked);
    const service = new HttpInference("http://127.0.0.1:8004", key);
    expect(await service.predict({ id: "m-1", text: "മലയാളം" })).toEqual(
      prediction,
    );
    expect(mocked.mock.calls[0][1].headers.Authorization).toBe("Bearer " + key);
    expect(await service.status()).toMatchObject({
      available: true,
      threshold: 0.06,
    });
  });
  it("falls back to genuine not-analysed status on failure or malformed responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    const service = new HttpInference("http://localhost:8004", key);
    expect(await service.predict({ id: "m-1", text: "example" })).toBeNull();
    expect(await service.status()).toEqual({
      configured: true,
      available: false,
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ...prediction, message_id: "m-2" })),
        ),
    );
    expect(await service.predict({ id: "m-1", text: "example" })).toBeNull();
    expect(await new DisabledInference().status()).toEqual({
      configured: false,
      available: false,
    });
  });
  it("requires secure external URLs and a private API key", () => {
    expect(() => new HttpInference("http://public.example", key)).toThrow(
      "HTTPS",
    );
    expect(() => new HttpInference("https://example.com", "short")).toThrow(
      "AI_API_KEY",
    );
  });
  it("stores binary predictions independently and enables contests without awarding XP", () => {
    const state = emptyState();
    execute(state, { action: "join", token_hash: "p", ip: "one" });
    execute(state, { action: "send", token: "p", text: "Fictional example" });
    const result = execute(state, {
      action: "prediction",
      token: "p",
      message_id: "m-1",
      prediction,
    });
    expect(result).toMatchObject({
      ai_label: "Offensive",
      ai_confidence: 0.08,
      human_label: null,
      moderation_status: "Unreviewed",
      revision: 0,
    });
    expect(state.XPTransactions).toHaveLength(0);
    expect(state.Dataset).toHaveLength(0);
    execute(state, {
      action: "report",
      token: "p",
      message_id: "m-1",
      report_type: "incorrect",
    });
    expect(state.Reports[0].report_type).toBe("incorrect");
    execute(state, { action: "adminSession", token_hash: "a" });
    expect(execute(state, { action: "stats", adminToken: "a" })).toMatchObject({
      ai: 1,
    });
    expect(() =>
      execute(state, {
        action: "moderate",
        adminToken: "a",
        message_id: "m-1",
        revision: 1,
        decision: "classify",
        label: "Offensive" as never,
      }),
    ).toThrow("dataset classification");
  });
  it("rejects unauthorized and invalid prediction writes", () => {
    const state = emptyState();
    execute(state, { action: "join", token_hash: "p", ip: "one" });
    execute(state, { action: "send", token: "p", text: "Fictional example" });
    execute(state, { action: "join", token_hash: "other", ip: "two" });
    expect(() =>
      execute(state, {
        action: "prediction",
        token: "other",
        message_id: "m-1",
        prediction,
      }),
    ).toThrow("Message not found");
    expect(() =>
      execute(state, {
        action: "prediction",
        token: "p",
        message_id: "m-1",
        prediction: { ...prediction, confidence: -1 },
      }),
    ).toThrow("Invalid AI prediction");
  });
});
