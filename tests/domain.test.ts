import { describe, it, expect } from "vitest";
import {
  execute,
  emptyState,
  normalize,
  type Command,
  type State,
} from "../server/domain";
import { rankFor } from "../src/shared";
const offensive = "Offensive_Untargetede" as const;
function setup() {
  const s = emptyState();
  execute(s, { action: "join", token_hash: "p", ip: "one" });
  execute(s, { action: "adminSession", token_hash: "a" });
  return s;
}
function run(s: State, action: string, extra: Partial<Command> = {}) {
  return execute(s, { action, token: "p", adminToken: "a", ...extra });
}
function sample(s: State, text = "ഒരു സാങ്കൽപ്പിക ഉദാഹരണം") {
  return run(s, "send", { text }) as { id: string; revision: number };
}
function moderate(s: State, id: string, decision: string, label = offensive) {
  return run(s, "moderate", {
    message_id: id,
    decision,
    label,
    revision: s.Messages.find((m) => m.id === id)!.revision,
    hash: normalize(s.Messages.find((m) => m.id === id)!.text),
  });
}
describe("participant identity and messages", () => {
  it("allocates sequential unique pseudonyms and restores sessions", () => {
    const s = setup();
    for (let i = 0; i < 30; i++)
      execute(s, { action: "join", token_hash: "token" + i, ip: "ip" + i });
    expect(new Set(s.Users.map((u) => u.pseudonym)).size).toBe(31);
    expect(s.Users.at(-1)?.pseudonym).toBe("test-user-031");
    run(s, "join", { token_hash: "unused" });
    expect(s.Users).toHaveLength(31);
    expect(run(s, "me")).toMatchObject({
      participant: { pseudonym: "test-user-001", xp: 0 },
    });
  });
  it("ignores submitted identity and XP, stores untrusted Unicode literally", () => {
    const s = setup();
    const text = "മലയാളം <img src=x onerror=alert(1)> =SUM(1,2)";
    sample(s, text);
    expect(run(s, "messages")).toMatchObject({
      messages: [
        {
          text,
          user_id: "u-1",
          ai_label: null,
          ai_confidence: null,
          moderation_status: "Unreviewed",
        },
      ],
    });
    expect(s.XPTransactions).toEqual([]);
  });
  it("requires sessions, rejects expired sessions and oversized messages", () => {
    const s = setup();
    expect(() => execute(s, { action: "send", text: "hi" })).toThrow(
      "Enter the Arena",
    );
    s.Sessions[0].expires_at = "2000-01-01T00:00:00.000Z";
    expect(() => run(s, "messages")).toThrow("Enter the Arena");
    expect(() => run(setup(), "send", { text: "x".repeat(2001) })).toThrow(
      "1–2000",
    );
  });
  it("deduplicates reports and only moderators classify", () => {
    const s = setup(),
      m = sample(s);
    run(s, "report", { message_id: m.id, report_type: "missed" });
    run(s, "report", { message_id: m.id, report_type: "missed" });
    expect(s.Reports).toHaveLength(1);
    expect(s.Messages[0].moderation_status).toBe("Pending review");
    expect(s.Messages[0].human_label).toBeNull();
    expect(() =>
      execute(s, {
        action: "moderate",
        token: "p",
        message_id: m.id,
        decision: "approve",
      }),
    ).toThrow("Moderator authentication");
    expect(() =>
      run(s, "report", { message_id: m.id, report_type: "incorrect" }),
    ).toThrow("no offensive AI flag");
  });
  it("tracks recent activity and paginates chat history", () => {
    const s = setup();
    for (let i = 0; i < 55; i++) {
      s.RateLimits = [];
      sample(s, "fictional " + i);
    }
    const feed = run(s, "messages") as {
      messages: { id: string }[];
      hasMore: boolean;
      active: number;
    };
    expect(feed.messages).toHaveLength(50);
    expect(feed.hasMore).toBe(true);
    expect(feed.active).toBe(1);
    expect(run(s, "messages", { before: feed.messages[0].id })).toMatchObject({
      hasMore: false,
      messages: Array.from({ length: 5 }, (_, i) =>
        expect.objectContaining({ id: "m-" + (i + 1) }),
      ),
    });
  });
});
describe("moderation, dataset and XP ledger", () => {
  it("awards only on approval, is idempotent, reverses, and reapproves without inflation", () => {
    const s = setup(),
      m = sample(s);
    moderate(s, m.id, "classify");
    expect(s.XPTransactions).toHaveLength(0);
    moderate(s, m.id, "approve");
    moderate(s, m.id, "approve");
    expect(s.XPTransactions.map((t) => t.xp_delta)).toEqual([5]);
    moderate(s, m.id, "reject");
    expect(s.XPTransactions.map((t) => t.xp_delta)).toEqual([5, -5]);
    moderate(s, m.id, "approve");
    expect(run(s, "me")).toMatchObject({ participant: { xp: 5, approved: 1 } });
    expect(s.XPTransactions.map((t) => t.xp_delta)).toEqual([5, -5, 5]);
  });
  it("reverses when reclassified as non-offensive and preserves text in export", () => {
    const s = setup(),
      m = sample(s, "\t=SUM(1,2) മലയാളം");
    moderate(s, m.id, "approve");
    run(s, "moderate", {
      message_id: m.id,
      decision: "classify",
      label: "Not_offensive",
      revision: 1,
    });
    expect(run(s, "me")).toMatchObject({ participant: { xp: 0 } });
    expect(run(s, "export")).toEqual([
      { text: "\t=SUM(1,2) മലയാളം", label: "Not_offensive" },
    ]);
  });
  it("rejects normalized duplicate approvals", () => {
    const s = setup(),
      a = sample(s, "  Example   മലയാളം  "),
      b = sample(s, "example മലയാളം");
    moderate(s, a.id, "approve");
    expect(() => moderate(s, b.id, "approve")).toThrow(
      "identical normalized sample",
    );
    expect(s.XPTransactions).toHaveLength(1);
    expect(s.Dataset).toHaveLength(1);
  });
  it("approves non-offensive samples with zero XP and rejects stale moderation writes", () => {
    const s = setup(),
      m = sample(s);
    run(s, "moderate", {
      message_id: m.id,
      decision: "approve",
      label: "Not_offensive",
      revision: 0,
      hash: "hash",
    });
    expect(s.XPTransactions).toHaveLength(0);
    expect(() =>
      run(s, "moderate", { message_id: m.id, decision: "reject", revision: 0 }),
    ).toThrow("changed");
    expect(run(s, "stats")).toMatchObject({ approved: 1, pending: 0, ai: 0 });
  });
  it("dismisses reports without changing an existing classification or XP", () => {
    const s = setup(),
      m = sample(s);
    moderate(s, m.id, "approve");
    run(s, "report", { message_id: m.id, report_type: "missed" });
    moderate(s, m.id, "dismiss");
    expect(s.Reports[0].status).toBe("dismissed");
    expect(run(s, "me")).toMatchObject({ participant: { xp: 5 } });
    expect(s.Messages[0].moderation_status).toBe("Confirmed offensive");
  });
  it("calculates all-time and weekly net leaderboard totals and server ranks", () => {
    const s = setup(),
      m = sample(s);
    moderate(s, m.id, "approve");
    s.XPTransactions[0].created_at = "2000-01-01T00:00:00.000Z";
    expect(run(s, "leaderboard", { period: "weekly" })).toMatchObject({
      items: [{ xp: 0, position: 1, rank: "Rookie" }],
    });
    expect(run(s, "leaderboard", { period: "alltime" })).toMatchObject({
      items: [{ xp: 5, approved: 1 }],
    });
  });
  it("rejects inherited object properties as dataset labels", () => {
    const s = setup(),
      m = sample(s);
    expect(() =>
      run(s, "moderate", {
        message_id: m.id,
        decision: "classify",
        label: "__proto__" as never,
        revision: 0,
      }),
    ).toThrow("Select a dataset classification");
  });
  it("implements all rank thresholds", () => {
    for (const [xp, name] of [
      [0, "Rookie"],
      [99, "Rookie"],
      [100, "Challenger"],
      [250, "Contender"],
      [500, "Veteran"],
      [1000, "Elite"],
      [2500, "Arena Legend"],
    ] as const)
      expect(rankFor(xp).name).toBe(name);
  });
});
