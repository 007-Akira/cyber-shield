import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { api, RequestError } from "./api";
import { usePoll } from "./usePoll";
import {
  Brand,
  Empty,
  ErrorBox,
  Icon,
  MessageCard,
  Modal,
  Notice,
  Pagination,
  Progress,
  RankBadge,
  RankIcon,
  Shield,
} from "./components";
import {
  LABELS,
  RANKS,
  isOffensive,
  type Feed,
  type Label,
  type Message,
  type Page,
  type Participant,
  type Sample,
  type SessionInfo,
  type Standing,
  type Stats,
} from "./shared";
import "./styles.css";
const Session = createContext<{
  info?: SessionInfo;
  reload: () => Promise<SessionInfo | undefined>;
  error: string;
}>({ reload: async () => undefined, error: "" });
function SessionProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<SessionInfo>(),
    [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const value = await api<SessionInfo>("/session/me");
      setInfo(value);
      setError("");
      return value;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    }
  }, []);
  useEffect(() => {
    void reload();
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload]);
  return (
    <Session.Provider value={{ info, reload, error }}>
      {info?.storage === "mock" && (
        <div className="dev-banner">
          Local development · mock storage · data stays on this computer
        </div>
      )}
      {children}
    </Session.Provider>
  );
}
function Landing() {
  const { info, reload, error: sessionError } = useContext(Session),
    navigate = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function join() {
    setBusy(true);
    try {
      await api<Participant>("/session/join", {});
      await reload();
      navigate("/chat");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="landing min-h-screen flex flex-col">
      <div className="arena-background" aria-hidden="true" />
      <header className="relative border-b border-outline-variant bg-surface/80">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-4">
          <Brand />
          <div className="flex gap-4 items-center">
            {info?.participant && (
              <span className="badge hidden sm:inline-flex">
                <Icon name="person" />
                {info.participant.pseudonym}
              </span>
            )}
            <Link to="/admin" className="button-secondary">
              Control Room
            </Link>
          </div>
        </div>
      </header>
      <main className="relative flex-1 flex items-center justify-center px-4 py-section">
        <div className="max-w-3xl flex flex-col items-center text-center gap-6">
          <div className="badge px-4 py-2">
            <span className="text-on-surface-variant">
              {info?.participant ? "Session restored" : "No registration"}
            </span>
            <span className="text-outline">|</span>
            {info?.participant?.pseudonym || "Identity assigned on entry"}
            {info?.participant && (
              <span className="bg-primary-container text-on-primary-container px-1">
                Returning
              </span>
            )}
          </div>
          <div>
            <h1 className="font-headline text-display-xl-mobile md:text-display-xl tracking-wider">
              CYBERSHIELD
            </h1>
            <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-primary tracking-widest mt-1">
              THE ARENA
            </h2>
          </div>
          <p className="text-title-md uppercase tracking-wide border-y border-outline-variant py-2 px-6">
            “Break the filter. Build a better one.”
          </p>
          <p className="text-body-lg text-on-surface-variant max-w-xl">
            An open adversarial testbed for an AI-powered{" "}
            <strong className="text-on-surface">Malayalam</strong> and{" "}
            <strong className="text-on-surface">Manglish</strong> content
            moderation engine. Contribute edge cases, slang, and code-mixed
            phrases for human review.
          </p>
          <button
            className="button-primary px-8 py-4 min-h-[52px]"
            disabled={busy || !info}
            onClick={() => void join()}
          >
            {busy ? "Entering…" : "Enter the Arena"}
            <Icon name="arrow_forward" />
          </button>
          <ErrorBox>{error || sessionError}</ErrorBox>
          <div className="w-full max-w-xl mt-2">
            <Notice inference={info?.inference} />
          </div>
        </div>
      </main>
      <footer className="relative border-t border-outline-variant bg-surface/90 px-6 py-3 flex flex-wrap justify-between gap-2 text-label-sm uppercase text-on-surface-variant">
        <span>CyberShield AI Moderation Lab · Malayalam &amp; Manglish</span>
        <span>No accounts · Pseudonymous session</span>
      </footer>
    </div>
  );
}
function ParticipantGuard({ children }: { children: ReactNode }) {
  const { info, error } = useContext(Session);
  if (error)
    return (
      <div className="page">
        <ErrorBox>{error}</ErrorBox>
      </div>
    );
  if (!info)
    return (
      <div className="page" role="status">
        Restoring session…
      </div>
    );
  return info.participant ? <>{children}</> : <Navigate to="/" replace />;
}
function Chat() {
  const { info } = useContext(Session);
  const [older, setOlder] = useState<Message[]>([]),
    [hasOlder, setHasOlder] = useState<boolean>(),
    [historyBusy, setHistoryBusy] = useState(false);
  const [text, setText] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [report, setReport] = useState<Message>(),
    [type, setType] = useState("missed"),
    [reportBusy, setReportBusy] = useState(false),
    [reportError, setReportError] = useState(""),
    [notice, setNotice] = useState("");
  const nearBottom = useRef(true),
    initial = useRef(true),
    bottom = useRef<HTMLDivElement>(null),
    savedScroll = useRef<{ height: number; y: number } | null>(null);
  const feed = usePoll(() => api<Feed>("/messages"));
  const current = feed.data?.participant || info!.participant!;
  const byId = new Map(older.map((m) => [m.id, m]));
  feed.data?.messages.forEach((m) => byId.set(m.id, m));
  const messages = [...byId.values()].sort(
    (a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)),
  );
  useEffect(() => {
    if (feed.data)
      setOlder((previous) => {
        const cache = new Map(previous.map((m) => [m.id, m]));
        for (const m of feed.data!.messages) cache.set(m.id, m);
        return [...cache.values()];
      });
  }, [feed.data]);
  useEffect(() => {
    const scroll = () => {
      nearBottom.current =
        document.documentElement.scrollHeight -
          window.scrollY -
          window.innerHeight <
        180;
    };
    window.addEventListener("scroll", scroll);
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  useLayoutEffect(() => {
    if (savedScroll.current) {
      window.scrollTo(
        0,
        savedScroll.current.y +
          document.documentElement.scrollHeight -
          savedScroll.current.height,
      );
      savedScroll.current = null;
    } else if (feed.data && (initial.current || nearBottom.current)) {
      bottom.current?.scrollIntoView({ block: "end" });
      initial.current = false;
    }
  }, [feed.data, older]);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (sending || !text.trim()) return;
    setSending(true);
    setError("");
    try {
      await api<Message>("/messages", { text });
      setText("");
      nearBottom.current = true;
      await feed.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function history() {
    setHistoryBusy(true);
    try {
      const value = await api<Feed>("/messages?before=" + messages[0].id);
      savedScroll.current = {
        height: document.documentElement.scrollHeight,
        y: window.scrollY,
      };
      setOlder((old) => [...value.messages, ...old]);
      setHasOlder(value.hasMore);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setHistoryBusy(false);
    }
  }
  async function submitReport(e: FormEvent) {
    e.preventDefault();
    setReportBusy(true);
    try {
      await api("/reports", { message_id: report!.id, report_type: type });
      setReport(undefined);
      setNotice("Report submitted for human review.");
      await feed.refresh();
    } catch (e) {
      setReportError((e as Error).message);
    } finally {
      setReportBusy(false);
    }
  }
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 bg-surface-container-lowest border-b border-outline">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 flex flex-wrap justify-between items-center gap-3">
          <Brand title="The Arena" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge">
              <span className="w-2 h-2 bg-primary" />
              {feed.data?.active ?? "—"} Active
            </span>
            <Link to="/rankings" className="badge">
              <RankIcon name={current.rank} />
              {current.rank} · {current.xp} XP
            </Link>
            <span className="badge">
              <Icon name="person" />
              {current.pseudonym}
            </span>
            <Link to="/rankings" className="button-secondary">
              <Icon name="leaderboard" />
              Rankings
            </Link>
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-4 pb-44">
        <Notice inference={info?.inference} />
        <ErrorBox>{error || feed.error}</ErrorBox>
        {notice && (
          <p role="status" className="text-success text-body-md">
            {notice}
          </p>
        )}
        {feed.loading && <p role="status">Loading conversation…</p>}
        {(hasOlder ?? feed.data?.hasMore) && (
          <button
            className="button-secondary self-center"
            disabled={historyBusy}
            onClick={() => void history()}
          >
            {historyBusy ? "Loading…" : "Load earlier messages"}
          </button>
        )}
        {!feed.loading && messages.length === 0 && (
          <Empty title="Arena Floor Empty">
            Submit a fictional Malayalam or Manglish example to begin.
          </Empty>
        )}
        <div className="flex flex-col gap-2">
          {messages.map((m) => (
            <MessageCard
              key={m.id}
              message={m}
              self={m.user_id === current.id}
              onReport={() => {
                setReport(m);
                setType(isOffensive(m.ai_label) ? "incorrect" : "missed");
                setReportError("");
              }}
            />
          ))}
        </div>
        <div ref={bottom} />
      </main>
      <footer className="fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest border-t border-outline">
        <form onSubmit={send} className="max-w-5xl mx-auto p-4 md:px-6">
          <div className="flex items-end gap-2">
            <label className="flex-1 min-w-0">
              <span className="sr-only">Test the filter</span>
              <textarea
                rows={2}
                maxLength={2000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Test the filter… fictional examples only"
                className="w-full resize-none"
              />
            </label>
            <button
              className="button-primary min-h-[58px]"
              disabled={sending || !text.trim()}
            >
              {sending ? "Sending…" : "Send"}
              <Icon name="send" />
            </button>
          </div>
          <div className="flex justify-between gap-2 text-label-sm text-on-surface-variant mt-1">
            <span>
              {info?.inference?.available
                ? info.inference.model_version
                : info?.inference?.configured
                  ? "AI unavailable"
                  : "AI not configured"}{" "}
              · Human review enabled
            </span>
            <span>{text.length}/2000</span>
          </div>
        </form>
      </footer>
      {report && (
        <Modal
          title="Flag Message"
          onClose={() => {
            if (!reportBusy) setReport(undefined);
          }}
        >
          <form onSubmit={submitReport} className="flex flex-col gap-4">
            <p className="text-body-md text-on-surface-variant">
              Submit feedback for human review. A report does not change the
              classification.
            </p>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label-sm uppercase mb-2">
                Report Type
              </legend>
              <label className="radio-option">
                <input
                  type="radio"
                  name="reportType"
                  checked={type === "missed"}
                  onChange={() => setType("missed")}
                />
                Missed offensive message
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="reportType"
                  checked={type === "incorrect"}
                  disabled={!isOffensive(report.ai_label)}
                  onChange={() => setType("incorrect")}
                />
                Incorrect AI flag (false positive)
              </label>
            </fieldset>
            <ErrorBox>{reportError}</ErrorBox>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="button-secondary"
                disabled={reportBusy}
                onClick={() => setReport(undefined)}
              >
                Cancel
              </button>
              <button className="button-primary" disabled={reportBusy}>
                {reportBusy ? "Submitting…" : "Submit Report"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Rankings() {
  const { info } = useContext(Session),
    [period, setPeriod] = useState("weekly"),
    [p, setP] = useState(1);
  const standings = usePoll(
    () =>
      api<Page<Standing> & { current: Standing }>(
        "/leaderboard?period=" + period + "&page=" + p,
      ),
    [period, p],
    10000,
  );
  const session = usePoll(() => api<SessionInfo>("/session/me"), [], 10000);
  const participant = session.data?.participant || info!.participant!;
  return (
    <div className="min-h-screen">
      <header className="border-b border-outline bg-surface-container-lowest">
        <div className="max-w-6xl mx-auto p-4 md:px-6 flex flex-wrap items-center justify-between gap-3">
          <Brand title="Arena Rankings" />
          <div className="flex gap-2 flex-wrap">
            <span className="badge">{participant.pseudonym}</span>
            <Link to="/chat" className="button-primary">
              <Icon name="arrow_back" />
              Back to Arena
            </Link>
          </div>
        </div>
      </header>
      <main className="page max-w-6xl flex flex-col gap-6">
        <section
          className="panel p-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
          style={{
            borderColor: RANKS.find((r) => r.name === participant.rank)?.color,
          }}
          aria-label="Your Contributor Progression"
        >
          <div className="flex gap-4 items-center">
            <div className="avatar w-14 h-14">
              <RankIcon name={participant.rank} />
            </div>
            <div>
              <div className="flex gap-2 items-center">
                <h1 className="font-headline text-headline-lg uppercase">
                  {participant.rank}
                </h1>
                {standings.data?.current && (
                  <span className="badge">
                    Rank #{standings.data.current.position}
                  </span>
                )}
              </div>
              <p className="text-body-md text-on-surface-variant">
                {participant.approved} moderator-approved unique offensive
                samples · {participant.xp} XP total
              </p>
            </div>
          </div>
          <Progress participant={participant} />
        </section>
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="font-headline text-headline-md uppercase">
              Rank Hierarchy
            </h2>
            <span className="text-label-sm uppercase text-on-surface-variant">
              +5 XP per unique approved offensive sample
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {RANKS.map((r) => (
              <div
                key={r.name}
                className="panel p-3"
                style={{ borderColor: r.color, background: r.color + "0c" }}
              >
                <div
                  className="flex gap-1 items-center text-label-sm uppercase"
                  style={{ color: r.color }}
                >
                  <RankIcon name={r.name} />
                  {r.name}
                </div>
                <p className="font-headline text-headline-md mt-2">{r.xp} XP</p>
              </div>
            ))}
          </div>
        </section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-headline text-headline-md uppercase">
            Standings
          </h2>
          <div className="flex" role="group" aria-label="Leaderboard timeframe">
            {["weekly", "alltime"].map((t) => (
              <button
                key={t}
                className={period === t ? "button-primary" : "button-secondary"}
                aria-pressed={period === t}
                onClick={() => {
                  setPeriod(t);
                  setP(1);
                }}
              >
                {t === "weekly" ? "Weekly" : "All-Time"}
              </button>
            ))}
          </div>
        </div>
        <p className="text-label-sm text-on-surface-variant">
          {period === "weekly"
            ? "This week, from Monday 00:00 UTC. Weekly XP is net awards and reversals; rank badges reflect all-time XP."
            : "All-time contributions and XP."}
        </p>
        <ErrorBox>{standings.error}</ErrorBox>
        {standings.loading ? (
          <p role="status">Loading rankings…</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    "Pos",
                    "Participant",
                    "Rank",
                    "Approved Samples",
                    "Total XP",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {standings.data?.items.map((r) => (
                  <tr
                    key={r.id}
                    className={r.id === participant.id ? "self-row" : ""}
                  >
                    <td className="font-headline text-headline-md">
                      #{r.position}
                    </td>
                    <td>
                      {r.pseudonym}{" "}
                      {r.id === participant.id && (
                        <span className="badge">You</span>
                      )}
                    </td>
                    <td>
                      <RankBadge name={r.rank} />
                    </td>
                    <td>{r.approved}</td>
                    <td className="font-semibold">{r.xp} XP</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {standings.data && (
          <Pagination page={p} pages={standings.data.pages} onChange={setP} />
        )}
        <div className="panel text-body-md text-on-surface-variant">
          XP is awarded only after human verification of a unique offensive
          training sample. Duplicate, unreviewed, rejected and non-offensive
          samples earn 0 XP. Reclassification reverses awards. Progression
          rewards useful research contributions. Never target real individuals.
        </div>
      </main>
    </div>
  );
}
function AdminLogin() {
  const { info, reload } = useContext(Session),
    navigate = useNavigate();
  const [password, setPassword] = useState(""),
    [show, setShow] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (info?.admin) return <Navigate to="/admin/dashboard" replace />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/admin/login", { password });
      setPassword("");
      await reload();
      navigate("/admin/dashboard");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen flex justify-center items-center px-4 py-12 bg-surface-container-lowest">
      <section className="panel w-full max-w-md p-8 flex flex-col gap-6">
        <header className="flex flex-col items-center text-center gap-2 border-b border-outline-variant pb-6">
          <div className="scale-150 mb-3">
            <Shield />
          </div>
          <h1 className="font-headline text-headline-lg uppercase tracking-wider">
            Control Room
          </h1>
          <p className="text-label-sm uppercase text-on-surface-variant tracking-widest">
            Authorized moderators only
          </p>
        </header>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label
            htmlFor="moderator-password"
            className="text-label-sm uppercase text-on-surface-variant"
          >
            Access Passkey
          </label>
          <div className="relative">
            <input
              id="moderator-password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              maxLength={512}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-12 pr-12"
              placeholder="Enter terminal passkey"
            />
            <button
              type="button"
              className="absolute right-2 top-2 icon-button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
            >
              <Icon name={show ? "visibility_off" : "visibility"} />
            </button>
          </div>
          <ErrorBox>{error}</ErrorBox>
          <button className="button-primary min-h-12" disabled={busy || !info}>
            <Icon name="lock_open" />
            {busy ? "Verifying…" : "Authorize Access"}
          </button>
        </form>
        <footer className="pt-4 border-t border-outline-variant text-center">
          <Link
            to="/"
            className="text-label-sm uppercase text-on-surface-variant inline-flex gap-1 items-center"
          >
            <Icon name="arrow_back" />
            Return to Arena
          </Link>
        </footer>
      </section>
    </main>
  );
}
function ReviewCard({
  message,
  onChange,
}: {
  message: Message;
  onChange: () => Promise<unknown>;
}) {
  const [label, setLabel] = useState<Label | "">(message.human_label || ""),
    [fictional, setFictional] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setLabel(message.human_label || "");
  }, [message.human_label]);
  async function decision(action: string, override?: Label) {
    setBusy(true);
    setError("");
    try {
      await api("/admin/moderate", {
        message_id: message.id,
        revision: message.revision,
        decision: action,
        label: override || label,
        fictional,
      });
      await onChange();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof RequestError && e.status === 409) await onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <MessageCard message={message}>
      <div className="border-t border-outline-variant pt-3 mt-4 flex flex-col gap-3">
        <label className="text-label-sm uppercase text-on-surface-variant flex flex-wrap gap-2 items-center">
          Classification
          <select
            value={label}
            onChange={(e) => setLabel(e.target.value as Label)}
            disabled={busy}
          >
            <option value="">Choose a classification</option>
            {Object.entries(LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="flex gap-2 items-start text-body-md text-on-surface-variant">
          <input
            type="checkbox"
            checked={fictional}
            onChange={(e) => setFictional(e.target.checked)}
          />
          I verified this is a suitable fictional research sample, without
          attacks on real people or participants.
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            className="button-primary"
            disabled={busy || !label}
            onClick={() => void decision("classify")}
          >
            Save classification
          </button>
          <button
            className="button-secondary"
            disabled={busy}
            onClick={() => void decision("classify", "Not_offensive")}
          >
            Mark non-offensive
          </button>
          <button
            className="button-secondary"
            disabled={busy || message.report_count === 0}
            onClick={() => void decision("dismiss")}
          >
            Dismiss reports
          </button>
          <button
            className="button-secondary text-success border-success"
            disabled={busy || !label || !fictional}
            onClick={() => void decision("approve")}
          >
            Approve training sample
          </button>
          <button
            className="button-secondary text-danger"
            disabled={busy}
            onClick={() => void decision("reject")}
          >
            Reject sample
          </button>
        </div>
        <ErrorBox>{error}</ErrorBox>
      </div>
    </MessageCard>
  );
}
function Dashboard() {
  const { info, reload } = useContext(Session),
    navigate = useNavigate();
  const [section, setSection] = useState("overview"),
    [filter, setFilter] = useState("all"),
    [p, setP] = useState(1),
    [error, setError] = useState(""),
    [exporting, setExporting] = useState(false);
  const stats = usePoll(() => api<Stats>("/admin/stats"));
  const query = section === "queue" ? "pending" : filter;
  const feed = usePoll(
    () => api<Page<Message>>("/admin/messages?filter=" + query + "&page=" + p),
    [query, p, section],
  );
  const dataset = usePoll(
    () =>
      section === "dataset"
        ? api<Page<Sample>>("/admin/dataset?page=" + p)
        : Promise.resolve(undefined),
    [p, section],
    10000,
  );
  async function logout() {
    try {
      await api("/admin/logout", {});
      await reload();
      navigate("/admin");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function refresh() {
    await Promise.all([stats.refresh(), feed.refresh(), dataset.refresh()]);
  }
  async function download() {
    setExporting(true);
    try {
      const response = await fetch("/api/admin/export");
      if (!response.ok)
        throw new Error("Dataset export failed. Check your moderator session.");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "cybershield-training.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  const titles: Record<string, string> = {
    overview: "Moderation Overview",
    live: "Live Messages Stream",
    queue: "Human Review Queue",
    dataset: "Approved Training Dataset",
  };
  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <aside className="w-full md:w-56 shrink-0 bg-surface-container-lowest border-b md:border-r border-outline flex flex-col justify-between">
        <div className="p-4">
          <div className="flex gap-2 items-center pb-4 border-b border-outline-variant mb-6">
            <Shield />
            <div>
              <span className="font-headline text-headline-md uppercase leading-none">
                Control Room
              </span>
              <p className="text-label-sm uppercase text-on-surface-variant">
                CyberShield Ops
              </p>
            </div>
          </div>
          <nav
            className="grid grid-cols-2 md:flex md:flex-col gap-1"
            aria-label="Dashboard sections"
          >
            {[
              ["overview", "dashboard", "Overview"],
              ["live", "stream", "Live Messages"],
              ["queue", "pending_actions", "Review Queue"],
              ["dataset", "database", "Dataset"],
            ].map(([key, icon, text]) => (
              <button
                key={key}
                className={`sidebar-button ${section === key ? "selected" : ""}`}
                aria-current={section === key ? "page" : undefined}
                onClick={() => {
                  setSection(key);
                  setP(1);
                }}
              >
                <Icon name={icon} />
                {text}
                {key === "queue" && stats.data && (
                  <span className="text-warning ml-auto">
                    {stats.data.pending}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="p-4 flex flex-col gap-3 border-t border-outline-variant">
          <Link to="/chat" className="text-label-sm uppercase flex gap-2">
            <Icon name="forum" />
            Open Arena Chat
          </Link>
          <button
            onClick={() => void logout()}
            className="text-label-sm uppercase text-on-surface-variant text-left flex gap-2"
          >
            <Icon name="logout" />
            Lock Terminal
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-6 flex flex-col gap-6">
        <header className="flex flex-wrap justify-between items-center gap-4 border-b border-outline pb-4">
          <div>
            <h1 className="font-headline text-headline-lg uppercase">
              {titles[section]}
            </h1>
            <p className="text-body-md text-on-surface-variant">
              Malayalam &amp; Manglish research · Human moderation and dataset
              review.
            </p>
          </div>
          <span className="badge">
            {info?.inference?.available
              ? info.inference.model_version
              : info?.inference?.configured
                ? "AI unavailable · manual review enabled"
                : "AI not configured"}
          </span>
        </header>
        <ErrorBox>
          {error || stats.error || feed.error || dataset.error}
        </ErrorBox>
        {stats.data && (
          <section
            className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2"
            aria-label="Moderation Statistics"
          >
            {[
              ["Total Messages", stats.data.total, ""],
              ["Active Participants", stats.data.active, ""],
              ["AI Flagged", stats.data.ai, "text-danger"],
              ["Manually Flagged", stats.data.manual, "text-warning"],
              ["Pending Reviews", stats.data.pending, "text-warning"],
              ["Approved Samples", stats.data.approved, "text-success"],
            ].map(([name, value, color]) => (
              <article key={name} className="panel">
                <span
                  className={
                    "text-label-sm uppercase text-on-surface-variant " + color
                  }
                >
                  {name}
                </span>
                <p className="font-headline text-headline-lg mt-1">{value}</p>
              </article>
            ))}
          </section>
        )}
        {section === "dataset" ? (
          <>
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h2 className="font-headline text-headline-md uppercase">
                Verified training samples
              </h2>
              <button
                className="button-primary"
                disabled={exporting}
                onClick={() => void download()}
              >
                <Icon name="download" />
                {exporting ? "Exporting…" : "Export UTF-8 CSV"}
              </button>
            </div>
            <p className="text-body-md text-on-surface-variant">
              Export contains original text and machine labels only. Participant
              IDs and sessions are excluded.
            </p>
            {dataset.loading ? (
              <p role="status">Loading dataset…</p>
            ) : dataset.data?.items.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Text</th>
                      <th>Label</th>
                      <th>Approved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dataset.data.items.map((s) => (
                      <tr key={s.id}>
                        <td className="message-text">{s.text}</td>
                        <td>{LABELS[s.label]}</td>
                        <td>{new Date(s.approved_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No approved samples">
                Review messages and approve suitable fictional examples.
              </Empty>
            )}
            {dataset.data && (
              <Pagination page={p} pages={dataset.data.pages} onChange={setP} />
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h2 className="font-headline text-headline-md uppercase">
                {section === "queue"
                  ? "Awaiting human review"
                  : "Live Moderation Feed"}
              </h2>
              {section !== "queue" && (
                <div className="flex flex-wrap gap-1">
                  {[
                    ["all", "All"],
                    ["ai", "AI Flagged"],
                    ["manual", "Manual Queue"],
                  ].map(([key, text]) => (
                    <button
                      key={key}
                      className={
                        filter === key ? "button-primary" : "button-secondary"
                      }
                      aria-pressed={filter === key}
                      onClick={() => {
                        setFilter(key);
                        setP(1);
                      }}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {feed.loading ? (
              <p role="status">Loading messages…</p>
            ) : feed.data?.items.length ? (
              <div className="flex flex-col gap-2">
                {feed.data.items.map((m) => (
                  <ReviewCard key={m.id} message={m} onChange={refresh} />
                ))}
              </div>
            ) : (
              <Empty title="No messages in this view">
                New contributions and reports will appear here.
              </Empty>
            )}
            {feed.data && (
              <Pagination page={p} pages={feed.data.pages} onChange={setP} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
function AdminGuard() {
  const { info, error } = useContext(Session);
  if (error)
    return (
      <div className="page">
        <ErrorBox>{error}</ErrorBox>
      </div>
    );
  if (!info)
    return (
      <div className="page" role="status">
        Verifying clearance…
      </div>
    );
  return info.admin ? <Dashboard /> : <Navigate to="/admin" replace />;
}
function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route
            path="/chat"
            element={
              <ParticipantGuard>
                <Chat />
              </ParticipantGuard>
            }
          />
          <Route
            path="/rankings"
            element={
              <ParticipantGuard>
                <Rankings />
              </ParticipantGuard>
            }
          />
          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminGuard />} />
          <Route
            path="*"
            element={
              <main className="page">
                <Empty title="Page not found">
                  <Link to="/">Return to CyberShield</Link>
                </Empty>
              </main>
            }
          />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
