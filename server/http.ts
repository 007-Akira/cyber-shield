import type { IncomingMessage, ServerResponse } from "node:http";
import { AppError, type Command, normalize } from "./domain";
import { createStorage, type Storage } from "./storage";
import {
  hashToken,
  newToken,
  parseCookies,
  cookie,
  csrfValue,
  verifyCsrf,
  verifyPassword,
} from "./security";
import {
  createInference,
  type InferenceService,
  DisabledInference,
} from "./inference";
import type { Message, SessionInfo } from "../src/shared";
export interface Config {
  origin: string;
  csrfSecret: string;
  passwordHash: string;
  production: boolean;
}
export function config(): Config {
  const production =
    process.env.NODE_ENV === "production" || !!process.env.VERCEL;
  if (
    !process.env.APP_ORIGIN ||
    !process.env.CSRF_SECRET ||
    process.env.CSRF_SECRET.length < 32
  )
    throw new Error(
      "APP_ORIGIN and a random CSRF_SECRET of at least 32 characters are required.",
    );
  if (
    !/^scrypt\$32768\$8\$3\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(
      process.env.ADMIN_PASSWORD_HASH || "",
    )
  )
    throw new Error("Generate and configure ADMIN_PASSWORD_HASH.");
  if (production && !process.env.APP_ORIGIN.startsWith("https://"))
    throw new Error("Production APP_ORIGIN must use HTTPS.");
  return {
    origin: new URL(process.env.APP_ORIGIN).origin,
    csrfSecret: process.env.CSRF_SECRET,
    passwordHash: process.env.ADMIN_PASSWORD_HASH!,
    production,
  };
}
function csv(rows: { text: string; label: string }[]) {
  const quote = (v: string) => '"' + v.replace(/"/g, '""') + '"';
  return (
    "\ufefftext,label\r\n" +
    rows.map((r) => quote(r.text) + "," + quote(r.label)).join("\r\n")
  );
}
async function body(req: IncomingMessage) {
  let parsed: unknown;
  try {
    parsed = (req as IncomingMessage & { body?: unknown }).body;
  } catch {
    throw new AppError(400, "INVALID_JSON", "Invalid JSON body.");
  }
  let data = "";
  if (parsed !== undefined)
    data =
      typeof parsed === "string"
        ? parsed
        : Buffer.isBuffer(parsed)
          ? parsed.toString("utf8")
          : JSON.stringify(parsed);
  else
    for await (const chunk of req) {
      data += chunk;
      if (Buffer.byteLength(data) > 12000)
        throw new AppError(413, "TOO_LARGE", "Request is too large.");
    }
  if (Buffer.byteLength(data) > 12000)
    throw new AppError(413, "TOO_LARGE", "Request is too large.");
  try {
    const value = JSON.parse(data || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value;
  } catch {
    throw new AppError(400, "INVALID_JSON", "Invalid JSON body.");
  }
}
export function createHandler(
  storage: Storage,
  cfg: Config,
  inference: InferenceService = new DisabledInference(),
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    try {
      const url = new URL(req.url || "/", cfg.origin),
        path =
          url.pathname === "/api/arena" && url.searchParams.has("route")
            ? "/api/" + url.searchParams.get("route")
            : url.pathname,
        method = req.method || "GET";
      const cookies = parseCookies(req.headers.cookie),
        prefix = cfg.production ? "__Host-" : "";
      const raw = cookies[prefix + "cs_participant"],
        rawAdmin = cookies[prefix + "cs_admin"];
      const c: Command = {
        action: "",
        token: raw ? hashToken(raw) : undefined,
        adminToken: rawAdmin ? hashToken(rawAdmin) : undefined,
      };
      const setCookies: string[] = [];
      if (method !== "GET") {
        if (req.headers.origin !== cfg.origin)
          throw new AppError(403, "CSRF", "Request origin rejected.");
        const csrf = req.headers["x-csrf-token"];
        if (
          typeof csrf !== "string" ||
          csrf !== cookies[prefix + "cs_csrf"] ||
          !verifyCsrf(csrf, cfg.csrfSecret)
        )
          throw new AppError(
            403,
            "CSRF",
            "Security token expired. Reload the page.",
          );
        if (!req.headers["content-type"]?.startsWith("application/json"))
          throw new AppError(415, "CONTENT_TYPE", "Use application/json.");
      }
      const input = method === "POST" ? await body(req) : {};
      // IP is supplied only by Vercel's trusted ingress; local development uses socket address.
      c.ip = hashToken(
        cfg.production
          ? String(req.headers["x-vercel-forwarded-for"] || "unknown")
              .split(",")[0]
              .trim()
          : req.socket.remoteAddress || "local",
      );
      const run = (action: string, extra: Partial<Command> = {}) =>
        storage.run({ ...c, action, ...extra });
      let data: unknown;
      if (path === "/api/session/me" && method === "GET") {
        data = {
          ...((await run("me")) as object),
          storage: storage.mode,
          inference: await inference.status(),
        };
        let csrf = cookies[prefix + "cs_csrf"];
        if (!csrf || !verifyCsrf(csrf, cfg.csrfSecret))
          csrf = csrfValue(cfg.csrfSecret);
        setCookies.push(cookie("cs_csrf", csrf, 86400, cfg.production, false));
      } else if (path === "/api/session/join" && method === "POST") {
        const current = (await run("me")) as SessionInfo;
        const token = current.participant && raw ? raw : newToken();
        data = await run("join", { token_hash: hashToken(token) });
        setCookies.push(
          cookie("cs_participant", token, 365 * 86400, cfg.production),
        );
      } else if (path === "/api/messages" && method === "GET")
        data = await run("messages", {
          before: url.searchParams.get("before") || undefined,
        });
      else if (path === "/api/messages" && method === "POST") {
        const message = (await run("send", { text: input.text })) as Message;
        data = message;
        try {
          const prediction = await inference.predict(message);
          if (prediction)
            data = await run("prediction", {
              message_id: message.id,
              prediction,
            });
        } catch {
          // A stored message remains usable when inference or its persistence fails.
          console.warn(
            "AI prediction unavailable; message retained for human review.",
          );
        }
      } else if (path === "/api/reports" && method === "POST")
        data = await run("report", {
          message_id: input.message_id,
          report_type: input.report_type,
        });
      else if (path === "/api/leaderboard" && method === "GET")
        data = await run("leaderboard", {
          period: url.searchParams.get("period") || "weekly",
          page: Number(url.searchParams.get("page") || 1),
        });
      else if (path === "/api/admin/login" && method === "POST") {
        await run("loginAttempt");
        if (
          typeof input.password !== "string" ||
          input.password.length > 512 ||
          !(await verifyPassword(input.password, cfg.passwordHash))
        )
          throw new AppError(
            401,
            "INVALID_PASSWORD",
            "Access denied: invalid moderator passkey.",
          );
        const token = newToken();
        await run("adminSession", { token_hash: hashToken(token) });
        if (rawAdmin && ((await run("me")) as SessionInfo).admin)
          await run("logout");
        setCookies.push(cookie("cs_admin", token, 8 * 3600, cfg.production));
        data = { ok: true };
      } else if (path === "/api/admin/logout" && method === "POST") {
        data = await run("logout");
        setCookies.push(cookie("cs_admin", "", 0, cfg.production));
      } else if (path === "/api/admin/stats" && method === "GET")
        data = await run("stats");
      else if (path === "/api/admin/messages" && method === "GET")
        data = await run("adminMessages", {
          page: Number(url.searchParams.get("page") || 1),
          filter: url.searchParams.get("filter") || "all",
        });
      else if (path === "/api/admin/moderate" && method === "POST") {
        // Read through the same authenticated storage before hashing authoritative message text.
        if (input.decision === "approve" && input.fictional !== true)
          throw new AppError(
            400,
            "INTEGRITY",
            "Confirm this is fictional research content and does not target a real participant.",
          );
        let hash: string | undefined;
        if (input.decision === "approve") {
          let p = 1;
          let found: Message | undefined;
          do {
            const page = (await run("adminMessages", { page: p })) as {
              items: Message[];
              pages: number;
            };
            found = page.items.find((m) => m.id === input.message_id);
            if (found || p >= page.pages) break;
            p++;
          } while (p < 10000);
          if (!found)
            throw new AppError(404, "NOT_FOUND", "Message not found.");
          hash = hashToken(normalize(found.text));
        }
        data = await run("moderate", {
          message_id: input.message_id,
          decision: input.decision,
          label: input.label,
          revision: input.revision,
          hash,
        });
      } else if (path === "/api/admin/dataset" && method === "GET")
        data = await run("dataset", {
          page: Number(url.searchParams.get("page") || 1),
        });
      else if (path === "/api/admin/export" && method === "GET") {
        const rows = (await run("export")) as { text: string; label: string }[];
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="cybershield-training.csv"',
        );
        res.end(csv(rows));
        return;
      } else throw new AppError(404, "NOT_FOUND", "Endpoint not found.");
      if (setCookies.length) res.setHeader("Set-Cookie", setCookies);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ data }));
    } catch (e) {
      const error =
        e instanceof AppError
          ? e
          : new AppError(
              503,
              "UNAVAILABLE",
              "The service is temporarily unavailable. Please try again.",
            );
      if (!(e instanceof AppError))
        console.error(
          "API failure",
          e instanceof Error ? e.message : "Unknown error",
        );
      res.statusCode = error.status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      if (error.status === 429) res.setHeader("Retry-After", "900");
      res.end(
        JSON.stringify({ error: { code: error.code, message: error.message } }),
      );
    }
  };
}
let handler: ReturnType<typeof createHandler>;
export default async function api(req: IncomingMessage, res: ServerResponse) {
  try {
    handler ??= createHandler(createStorage(), config(), createInference());
    return await handler(req, res);
  } catch {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: {
          code: "CONFIGURATION",
          message:
            "Server configuration is incomplete. Contact the project owner.",
        },
      }),
    );
  }
}
