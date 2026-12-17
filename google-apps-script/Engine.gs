"use strict";
var ArenaEngine = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // server/domain.ts
  var domain_exports = {};
  __export(domain_exports, {
    AppError: () => AppError,
    emptyState: () => emptyState,
    execute: () => execute,
    fail: () => fail,
    normalize: () => normalize
  });

  // src/shared.ts
  var LABELS = {
    Not_offensive: "Non-offensive",
    Offensive_Targeted_Insult_Individual: "Targeted individual insult",
    Offensive_Targeted_Insult_Group: "Targeted group insult",
    Offensive_Untargetede: "Untargeted offensive language",
    "not-malayalam": "Unsupported language"
  };
  var AI_LABELS = {
    ...LABELS,
    Offensive: "Offensive (binary)"
  };
  var RANKS = [
    { name: "Rookie", xp: 0, color: "#A1A1AA" },
    { name: "Challenger", xp: 100, color: "#D98A4E" },
    { name: "Contender", xp: 250, color: "#CBD5E1" },
    { name: "Veteran", xp: 500, color: "#FBBF24" },
    { name: "Elite", xp: 1e3, color: "#FCA5A5" },
    { name: "Arena Legend", xp: 2500, color: "#D8B4FE" }
  ];
  var rankFor = (xp) => [...RANKS].reverse().find((r) => xp >= r.xp) || RANKS[0];
  var isOffensive = (label) => label === "Offensive" || !!label?.startsWith("Offensive_");

  // server/domain.ts
  var AppError = class extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }
  };
  function fail(status, code, message) {
    throw new AppError(status, code, message);
  }
  var emptyState = () => ({
    Users: [],
    Messages: [],
    Reports: [],
    Dataset: [],
    XPTransactions: [],
    Sessions: [],
    RateLimits: []
  });
  function normalize(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[\u200B\u200C\u200D\uFEFF]/g, "").replace(/\s+/gu, " ").trim();
  }
  function page(items, n = 1) {
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 1e5)
      fail(400, "INVALID", "Invalid page number.");
    const p = n;
    return {
      items: items.slice((p - 1) * 25, p * 25),
      total: items.length,
      page: p,
      pages: Math.max(1, Math.ceil(items.length / 25))
    };
  }
  function execute(s, c, now = (/* @__PURE__ */ new Date()).toISOString()) {
    const time = Date.parse(now), id = (prefix) => prefix + "-" + String(
      ({
        u: s.Users,
        m: s.Messages,
        r: s.Reports,
        d: s.Dataset,
        x: s.XPTransactions
      }[prefix] || []).length + 1
    );
    const profile = (u) => {
      const xp = s.XPTransactions.filter((t) => t.user_id === u.id).reduce(
        (n, t) => n + t.xp_delta,
        0
      );
      return {
        id: u.id,
        pseudonym: u.pseudonym,
        xp,
        rank: rankFor(xp).name,
        approved: s.Dataset.filter(
          (d) => d.approval_status === "approved" && isOffensive(d.label) && s.Messages.some((m) => m.id === d.message_id && m.user_id === u.id)
        ).length
      };
    };
    const getSession = (token, type) => s.Sessions.find(
      (x) => x.token_hash === token && x.session_type === type && Date.parse(x.expires_at) > time
    );
    const participant = () => {
      const sess = getSession(c.token, "participant");
      const u = s.Users.find(
        (u2) => u2.id === sess?.user_id && u2.status === "active"
      );
      if (!u) fail(401, "UNAUTHORIZED", "Enter the Arena to start a session.");
      u.last_active_at = now;
      return u;
    };
    const admin = () => {
      if (!getSession(c.adminToken, "admin"))
        fail(401, "UNAUTHORIZED", "Moderator authentication required.");
    };
    const rate = (key, limit, seconds) => {
      s.RateLimits = s.RateLimits.filter((r2) => Date.parse(r2.expires_at) > time);
      let r = s.RateLimits.find((r2) => r2.key === key);
      if (!r) {
        r = {
          key,
          count: 0,
          expires_at: new Date(time + seconds * 1e3).toISOString()
        };
        s.RateLimits.push(r);
      }
      r.count++;
      if (r.count > limit)
        fail(429, "RATE_LIMIT", "Too many requests. Please try again later.");
    };
    const active = () => s.Users.filter(
      (u) => u.status === "active" && Date.parse(u.last_active_at) > time - 6e4
    ).length;
    const present = (m) => ({
      ...m,
      pseudonym: s.Users.find((u) => u.id === m.user_id)?.pseudonym || "Deleted participant",
      approved: s.Dataset.some(
        (d) => d.message_id === m.id && d.approval_status === "approved"
      ),
      report_count: s.Reports.filter(
        (r) => r.message_id === m.id && r.status === "open"
      ).length
    });
    if (c.action === "loginAttempt") {
      rate("login:" + c.ip, 5, 900);
      rate("login:global", 100, 900);
      return { ok: true };
    }
    if (c.action === "adminSession") {
      if (!c.token_hash) fail(400, "INVALID", "Missing session token.");
      s.Sessions.push({
        token_hash: c.token_hash,
        user_id: "moderator",
        session_type: "admin",
        created_at: now,
        expires_at: new Date(time + 8 * 36e5).toISOString()
      });
      return { ok: true };
    }
    if (c.action === "me") {
      const sess = getSession(c.token, "participant");
      const u = s.Users.find(
        (u2) => u2.id === sess?.user_id && u2.status === "active"
      );
      return {
        participant: u ? profile(u) : null,
        admin: !!getSession(c.adminToken, "admin")
      };
    }
    if (c.action === "join") {
      const old = getSession(c.token, "participant");
      const existing = s.Users.find(
        (u2) => u2.id === old?.user_id && u2.status === "active"
      );
      if (existing) {
        existing.last_active_at = now;
        return profile(existing);
      }
      rate("join:" + c.ip, 20, 3600);
      if (!c.token_hash) fail(400, "INVALID", "Missing session token.");
      const number = s.Users.length + 1;
      const u = {
        id: id("u"),
        pseudonym: "test-user-" + String(number).padStart(3, "0"),
        created_at: now,
        last_active_at: now,
        status: "active"
      };
      s.Users.push(u);
      s.Sessions.push({
        token_hash: c.token_hash,
        user_id: u.id,
        session_type: "participant",
        created_at: now,
        expires_at: new Date(time + 365 * 864e5).toISOString()
      });
      return profile(u);
    }
    if (c.action === "messages") {
      const u = participant();
      if (c.before && !/^m-[1-9]\d*$/.test(c.before))
        fail(400, "INVALID", "Invalid message cursor.");
      let msgs = s.Messages;
      if (c.before)
        msgs = msgs.filter(
          (m) => Number(m.id.slice(2)) < Number(c.before.slice(2))
        );
      return {
        messages: msgs.slice(-50).map(present),
        active: active(),
        participant: profile(u),
        hasMore: msgs.length > 50
      };
    }
    if (c.action === "send") {
      const u = participant();
      rate("message:" + u.id, 15, 60);
      if (typeof c.text !== "string" || !c.text.trim() || c.text.length > 2e3)
        fail(400, "INVALID", "Messages must contain 1\u20132000 characters.");
      const m = {
        id: id("m"),
        user_id: u.id,
        pseudonym: u.pseudonym,
        text: c.text,
        created_at: now,
        ai_label: null,
        ai_confidence: null,
        model_version: null,
        human_label: null,
        moderation_status: "Unreviewed",
        reviewed_at: null,
        approved: false,
        report_count: 0,
        revision: 0
      };
      s.Messages.push(m);
      return present(m);
    }
    if (c.action === "prediction") {
      const user = participant();
      const p = c.prediction;
      const message = s.Messages.find(
        (m) => m.id === c.message_id && m.user_id === user.id
      );
      if (!message) fail(404, "NOT_FOUND", "Message not found.");
      if (!p || p.message_id !== message.id || !["Offensive", "Not_offensive"].includes(p.predicted_label) || typeof p.confidence !== "number" || !Number.isFinite(p.confidence) || p.confidence < 0 || p.confidence > 1 || typeof p.model_version !== "string" || !p.model_version.length || p.model_version.length > 120)
        fail(400, "INVALID", "Invalid AI prediction.");
      message.ai_label = p.predicted_label;
      message.ai_confidence = p.confidence;
      message.model_version = p.model_version;
      return present(message);
    }
    if (c.action === "report") {
      const u = participant();
      const m = s.Messages.find((m2) => m2.id === c.message_id);
      if (!m) fail(404, "NOT_FOUND", "Message not found.");
      if (!["missed", "incorrect"].includes(c.report_type || ""))
        fail(400, "INVALID", "Choose a valid report type.");
      if (c.report_type === "incorrect" && !isOffensive(m.ai_label))
        fail(400, "INVALID", "This message has no offensive AI flag to contest.");
      if (s.Reports.some(
        (r) => r.message_id === m.id && r.reporter_id === u.id && r.status === "open"
      ))
        return { ok: true };
      rate("report:" + u.id, 10, 60);
      s.Reports.push({
        id: id("r"),
        message_id: m.id,
        reporter_id: u.id,
        report_type: c.report_type,
        status: "open",
        created_at: now,
        resolved_at: null
      });
      if (m.moderation_status === "Unreviewed")
        m.moderation_status = "Pending review";
      m.revision++;
      return { ok: true };
    }
    if (c.action === "leaderboard") {
      const u = participant();
      if (c.period && !["weekly", "alltime"].includes(c.period))
        fail(400, "INVALID", "Invalid ranking period.");
      const week = new Date(now);
      week.setUTCHours(0, 0, 0, 0);
      week.setUTCDate(week.getUTCDate() - (week.getUTCDay() + 6) % 7);
      const rows = s.Users.filter((u2) => u2.status === "active").map((u2) => {
        const p = profile(u2);
        if (c.period === "weekly") {
          const xp = s.XPTransactions.filter(
            (t) => t.user_id === u2.id && t.created_at >= week.toISOString()
          ).reduce((n, t) => n + t.xp_delta, 0);
          return { ...p, xp, approved: Math.max(0, xp / 5) };
        }
        return p;
      }).sort(
        (a, b) => b.xp - a.xp || a.id.localeCompare(b.id, void 0, { numeric: true })
      ).map((r, i) => ({ ...r, position: i + 1 }));
      return { ...page(rows, c.page), current: rows.find((r) => r.id === u.id) };
    }
    admin();
    if (c.action === "logout") {
      s.Sessions = s.Sessions.filter((x) => x.token_hash !== c.adminToken);
      return { ok: true };
    }
    if (c.action === "stats") {
      const stats = {
        total: s.Messages.length,
        active: active(),
        manual: new Set(
          s.Reports.filter((r) => r.status === "open").map((r) => r.message_id)
        ).size,
        ai: s.Messages.filter((m) => isOffensive(m.ai_label)).length,
        pending: s.Messages.filter(
          (m) => ["Unreviewed", "Pending review"].includes(m.moderation_status)
        ).length,
        approved: s.Dataset.filter((d) => d.approval_status === "approved").length
      };
      return stats;
    }
    if (c.action === "adminMessages") {
      if (c.filter && !["all", "manual", "ai", "pending"].includes(c.filter))
        fail(400, "INVALID", "Invalid message filter.");
      let list = s.Messages.map(present).reverse();
      if (c.filter === "manual") list = list.filter((m) => m.report_count > 0);
      if (c.filter === "ai") list = list.filter((m) => isOffensive(m.ai_label));
      if (c.filter === "pending")
        list = list.filter(
          (m) => ["Unreviewed", "Pending review"].includes(m.moderation_status)
        );
      return page(list, c.page);
    }
    if (c.action === "dataset")
      return page(
        s.Dataset.filter((d) => d.approval_status === "approved").slice().reverse(),
        c.page
      );
    if (c.action === "export")
      return s.Dataset.filter((d) => d.approval_status === "approved").map(
        (d) => ({ text: d.text, label: d.label })
      );
    if (c.action === "moderate") {
      const m = s.Messages.find((m2) => m2.id === c.message_id);
      if (!m) fail(404, "NOT_FOUND", "Message not found.");
      let d = s.Dataset.find((d2) => d2.message_id === m.id);
      if (c.decision === "approve" && d?.approval_status === "approved" && d.label === c.label)
        return present(m);
      if (c.revision !== m.revision)
        fail(409, "CONFLICT", "This message changed. Refresh before reviewing.");
      if (!["classify", "approve", "reject", "dismiss"].includes(c.decision || ""))
        fail(400, "INVALID", "Invalid moderation decision.");
      if (["classify", "approve"].includes(c.decision) && (typeof c.label !== "string" || !Object.prototype.hasOwnProperty.call(LABELS, c.label)))
        fail(400, "INVALID", "Select a dataset classification.");
      if (c.decision === "approve") {
        if (!c.hash) fail(400, "INVALID", "Missing normalization hash.");
        if (s.Dataset.some(
          (x) => x.message_id !== m.id && x.normalization_hash === c.hash && x.approval_status === "approved"
        ))
          fail(
            409,
            "DUPLICATE",
            "An identical normalized sample is already approved. Reject this duplicate."
          );
        if (!d) {
          d = {
            id: id("d"),
            message_id: m.id,
            text: m.text,
            label: c.label,
            approval_status: "approved",
            approved_at: now,
            normalization_hash: c.hash
          };
          s.Dataset.push(d);
        } else
          Object.assign(d, {
            label: c.label,
            approval_status: "approved",
            approved_at: now,
            normalization_hash: c.hash
          });
      }
      if (c.decision === "reject" && d) d.approval_status = "rejected";
      if (c.decision === "classify" && d) {
        d.label = c.label;
      }
      if (c.decision !== "dismiss") {
        m.human_label = c.decision === "reject" ? m.human_label : c.label;
        m.moderation_status = c.decision === "reject" ? "Rejected" : isOffensive(m.human_label) ? "Confirmed offensive" : "Confirmed non-offensive";
        m.reviewed_at = now;
      }
      for (const r of s.Reports.filter(
        (r2) => r2.message_id === m.id && r2.status === "open"
      )) {
        r.status = c.decision === "dismiss" ? "dismissed" : "resolved";
        r.resolved_at = now;
      }
      if (c.decision === "dismiss" && m.moderation_status === "Pending review")
        m.moderation_status = m.human_label ? isOffensive(m.human_label) ? "Confirmed offensive" : "Confirmed non-offensive" : "Unreviewed";
      const target = d?.approval_status === "approved" && isOffensive(d.label) && m.moderation_status === "Confirmed offensive" ? 5 : 0;
      const awarded = s.XPTransactions.filter(
        (x) => x.message_id === m.id
      ).reduce((n, x) => n + x.xp_delta, 0);
      if (target !== awarded)
        s.XPTransactions.push({
          id: id("x"),
          user_id: m.user_id,
          message_id: m.id,
          xp_delta: target - awarded,
          reason: target ? "Unique offensive training sample approved" : "Sample rejected or reclassified",
          created_at: now
        });
      m.revision++;
      return present(m);
    }
    fail(404, "NOT_FOUND", "Unknown operation.");
  }
  return __toCommonJS(domain_exports);
})();
