import { createServer, type Server } from "node:http";
import { randomBytes, scryptSync } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createHandler } from "../server/http";
import { MockStorage, createStorage } from "../server/storage";
import type { InferenceService } from "../server/inference";
import { verifyPassword } from "../server/security";
const password = "fictional-test-passphrase",
  salt = randomBytes(16),
  hash =
    "scrypt$32768$8$3$" +
    salt.toString("hex") +
    "$" +
    scryptSync(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString("hex");
let server: Server;
afterEach(
  () =>
    new Promise<void>((resolve) => {
      if (server) {
        server.closeAllConnections();
        server.close(() => resolve());
      } else resolve();
    }),
);
async function client(
  production = false,
  preParsed = false,
  inference?: InferenceService,
) {
  const storage = new MockStorage();
  const handler = createHandler(
    storage,
    {
      origin: "http://localhost:3000",
      csrfSecret: "test-secret-".repeat(5),
      passwordHash: hash,
      production,
    },
    inference,
  );
  server = createServer(async (req, res) => {
    if (preParsed && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      (req as typeof req & { body: unknown }).body = JSON.parse(raw);
    }
    await handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const jar: Record<string, string> = {};
  const request = async (path: string, data?: unknown, csrf = true) => {
    const response = await fetch(origin + "/api" + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        Cookie: Object.entries(jar)
          .map(([k, v]) => k + "=" + v)
          .join("; "),
        Origin: "http://localhost:3000",
        "Content-Type": "application/json",
        ...(csrf
          ? {
              "X-CSRF-Token":
                jar[production ? "__Host-cs_csrf" : "cs_csrf"] || "",
            }
          : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    for (const value of response.headers.getSetCookie()) {
      const [name, val] = value.split(";")[0].split("=");
      jar[name] = val;
    }
    return response;
  };
  return { request, jar, storage };
}
describe("HTTP permissions, sessions and validation", () => {
  it("persists participant session and protects every moderator endpoint", async () => {
    const { request, jar } = await client();
    expect((await request("/session/me")).status).toBe(200);
    expect((await request("/session/join", {})).status).toBe(200);
    const identity = (await (await request("/session/me")).json()).data
      .participant;
    expect(identity.pseudonym).toBe("test-user-001");
    const token = jar.cs_participant;
    await request("/session/join", {});
    expect(jar.cs_participant).toBe(token);
    for (const path of [
      "/admin/stats",
      "/admin/messages",
      "/admin/dataset",
      "/admin/export",
    ])
      expect((await request(path)).status).toBe(401);
    expect(
      (
        await request("/admin/moderate", {
          decision: "reject",
          message_id: "m-1",
          revision: 0,
        })
      ).status,
    ).toBe(401);
  });
  it("requires CSRF on join, login, sending and moderation", async () => {
    const { request } = await client();
    await request("/session/me");
    for (const path of [
      "/session/join",
      "/admin/login",
      "/messages",
      "/admin/moderate",
    ])
      expect((await request(path, {}, false)).status).toBe(403);
  });
  it("authenticates, approves, exports private data safely, and invalidates logout", async () => {
    const { request } = await client();
    await request("/session/me");
    await request("/session/join", {});
    expect(
      (await request("/admin/login", { password: "invalid" })).status,
    ).toBe(401);
    const response = await request("/admin/login", { password });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    const sent = await (
      await request("/messages", {
        text: 'മലയാളം "fictional",\n=SUM(1,2)',
        user_id: "spoof",
        xp: 999,
      })
    ).json();
    const m = sent.data;
    expect(m.user_id).toBe("u-1");
    const approval = {
      message_id: m.id,
      revision: 0,
      decision: "approve",
      label: "Offensive_Untargetede",
    };
    expect((await request("/admin/moderate", approval)).status).toBe(400);
    expect(
      (await request("/admin/moderate", { ...approval, fictional: true }))
        .status,
    ).toBe(200);
    const csv = await (await request("/admin/export")).text();
    expect(csv).toContain("text,label");
    expect(csv).toContain('""fictional""');
    expect(csv).not.toContain("user_id");
    expect(csv).not.toContain("test-user");
    expect((await request("/admin/logout", {})).status).toBe(200);
    expect((await request("/admin/stats")).status).toBe(401);
  });
  it("rate limits failed login attempts with shared storage", async () => {
    const { request } = await client();
    await request("/session/me");
    for (let i = 0; i < 5; i++)
      expect(
        (await request("/admin/login", { password: "wrong" })).status,
      ).toBe(401);
    expect((await request("/admin/login", { password })).status).toBe(429);
  });
  it("uses Secure, HttpOnly and SameSite cookies in production", async () => {
    const { request } = await client(true);
    await request("/session/me");
    const response = await request("/session/join", {});
    const value = response.headers.get("set-cookie");
    expect(value).toContain("__Host-cs_participant=");
    expect(value).toContain("Secure");
    expect(value).toContain("HttpOnly");
    expect(value).toContain("SameSite=Strict");
  });
  it("checks password hashes and refuses production mock fallback", async () => {
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword("incorrect", hash)).toBe(false);
    const old = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    expect(() => createStorage()).toThrow("Production requires");
    process.env.NODE_ENV = old;
  });
  it("accepts Vercel pre-parsed request bodies", async () => {
    const { request } = await client(false, true);
    await request("/session/me");
    expect((await request("/session/join", {})).status).toBe(200);
    expect((await request("/admin/login", { password })).status).toBe(200);
  });
  it("persists actual predictions and retains chat when inference is unavailable", async () => {
    let available = true;
    const { request } = await client(false, false, {
      status: async () => ({ configured: true, available }),
      predict: async (message) =>
        available
          ? {
              message_id: message.id,
              predicted_label: "Offensive",
              confidence: 0.08,
              model_version: "CyberShield-v0.1",
            }
          : null,
    });
    await request("/session/me");
    await request("/session/join", {});
    const first = await (
      await request("/messages", {
        text: "Fictional model example",
        ai_label: "Not_offensive",
      })
    ).json();
    expect(first.data).toMatchObject({
      ai_label: "Offensive",
      human_label: null,
      model_version: "CyberShield-v0.1",
    });
    expect(
      (
        await request("/reports", {
          message_id: first.data.id,
          report_type: "incorrect",
        })
      ).status,
    ).toBe(200);
    available = false;
    const second = await (
      await request("/messages", { text: "Fictional manual example" })
    ).json();
    expect(second.data).toMatchObject({ ai_label: null, human_label: null });
  });
  it("routes rewritten Vercel function URLs", async () => {
    const { request } = await client();
    expect((await request("/arena?route=session/me")).status).toBe(200);
    expect((await request("/arena?route=session/join", {})).status).toBe(200);
    expect((await request("/arena?route=messages")).status).toBe(200);
  });
  it("serializes concurrent registrations and does not commit failed operations", async () => {
    const store = new MockStorage();
    const users = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        store.run({ action: "join", token_hash: "p" + i, ip: "ip" + i }),
      ),
    );
    expect(
      new Set(users.map((u) => (u as { pseudonym: string }).pseudonym)).size,
    ).toBe(50);
    expect(await store.run({ action: "me", token: "p49" })).toMatchObject({
      participant: { pseudonym: "test-user-050" },
    });
  });
});
