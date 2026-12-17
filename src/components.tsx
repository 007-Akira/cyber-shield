import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  RANKS,
  rankFor,
  isOffensive,
  LABELS,
  AI_LABELS,
  type AiStatus,
  type Message,
  type Participant,
} from "./shared";
export function Icon({ name }: { name: string }) {
  return (
    <span className="material-symbols-outlined" aria-hidden="true">
      {name}
    </span>
  );
}
export function Shield() {
  return (
    <svg
      className="w-7 h-7 text-primary shrink-0"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M16 2L4 6.5V15.5C4 22.8 9.1 28.6 16 30.5C22.9 28.6 28 22.8 28 15.5V6.5L16 2Z"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <path
        d="M16 7.5L9.5 10V15.2C9.5 19.6 12.2 23.2 16 24.5C19.8 23.2 22.5 19.6 22.5 15.2V10L16 7.5Z"
        fill="currentColor"
      />
      <path d="M13 13L19 19M19 13L13 19" stroke="#0B0B0D" strokeWidth="2" />
    </svg>
  );
}
export function Brand({ title = "CyberShield" }: { title?: string }) {
  return (
    <Link to="/" className="flex items-center gap-2">
      <Shield />
      <span className="font-headline text-headline-md uppercase tracking-wider">
        {title}
      </span>
    </Link>
  );
}
export function RankIcon({ name }: { name: string }) {
  const index = RANKS.findIndex((r) => r.name === name);
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      {index === 0 ? (
        <>
          <rect x="5" y="5" width="14" height="14" />
          <path d="M8 12h8" />
        </>
      ) : index === 5 ? (
        <>
          <path d="M4 17L6 6L12 11L18 6L20 17H4Z" />
          <path d="M4 20h16" />
        </>
      ) : index === 4 ? (
        <>
          <path d="M12 2L3 9L12 22L21 9Z" />
          <path d="M12 6v12M7 10h10" />
        </>
      ) : index === 3 ? (
        <>
          <path d="M12 2L20 8L17 20H7L4 8Z" />
          <path d="M12 7L15 12L12 17L9 12Z" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M12 2L4 7V17L12 22L20 17V7Z" />
          <path d="M8 9L12 13L16 9" />
          {index === 2 && <path d="M8 14L12 18L16 14" />}
        </>
      )}
    </svg>
  );
}
export function RankBadge({ name }: { name: string }) {
  return (
    <span
      className="badge"
      style={{ color: RANKS.find((r) => r.name === name)?.color }}
    >
      <RankIcon name={name} />
      {name}
    </span>
  );
}
export function Progress({ participant }: { participant: Participant }) {
  const rank = rankFor(participant.xp),
    next = RANKS.find((r) => r.xp > participant.xp);
  const percent = next
    ? Math.max(
        0,
        Math.min(100, ((participant.xp - rank.xp) / (next.xp - rank.xp)) * 100),
      )
    : 100;
  return (
    <div className="flex flex-col gap-1 w-full md:w-80">
      <div className="flex justify-between text-label-sm uppercase text-on-surface-variant">
        <span>{next ? "Next: " + next.name : "Maximum rank"}</span>
        <span>
          {participant.xp} / {next?.xp || rank.xp} XP
        </span>
      </div>
      <div
        className="h-2.5 border border-outline bg-surface-container-lowest"
        role="progressbar"
        aria-label="Rank progression"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full"
          style={{ width: percent + "%", background: rank.color }}
        />
      </div>
      {next && (
        <span className="text-label-sm text-on-surface-variant">
          {next.xp - participant.xp} XP (
          {Math.ceil((next.xp - participant.xp) / 5)} approved samples)
          remaining
        </span>
      )}
    </div>
  );
}
export function Notice({ inference }: { inference?: AiStatus }) {
  return (
    <section
      className="panel bg-surface-container-low flex gap-2 text-left"
      aria-label="Research Participation Notice"
    >
      <span className="text-warning">
        <Icon name="warning" />
      </span>
      <div>
        <h3 className="text-label-sm uppercase tracking-wider mb-1">
          Research Participation Notice
        </h3>
        <p className="text-body-md text-on-surface-variant">
          Submitted messages are stored as training samples for Malayalam and
          Manglish moderation research. Use fictional examples only. Do not
          target real people or participants. No personal details are required.
          {inference?.configured
            ? " AI predictions are binary research signals with uncalibrated scores. Human moderators decide dataset labels and XP."
            : " AI analysis is not enabled."}
        </p>
      </div>
    </section>
  );
}
export function ErrorBox({ children }: { children: ReactNode }) {
  return children ? (
    <div
      role="alert"
      className="panel border-danger bg-danger-container text-on-danger-container"
    >
      {children}
    </div>
  ) : null;
}
export function Empty({
  title = "No messages yet",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="panel py-12 text-center flex flex-col items-center gap-2">
      <Icon name="forum" />
      <h2 className="font-headline text-headline-md uppercase">{title}</h2>
      <p className="text-on-surface-variant text-body-md">{children}</p>
    </div>
  );
}
export function MessageCard({
  message: m,
  self = false,
  children,
  onReport,
}: {
  message: Message;
  self?: boolean;
  children?: ReactNode;
  onReport?: () => void;
}) {
  const color =
    m.moderation_status === "Pending review"
      ? "border-warning"
      : m.moderation_status === "Confirmed offensive" ||
          (isOffensive(m.ai_label) &&
            m.moderation_status !== "Confirmed non-offensive")
        ? "border-danger"
        : self
          ? "border-outline border-l-2 border-l-on-surface"
          : "border-outline-variant";
  return (
    <article
      className={`panel ${self ? "bg-surface-container-high" : ""} ${color}`}
    >
      <div className="flex gap-4">
        <div
          className={`avatar ${self ? "bg-on-surface text-surface" : ""}`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <rect x="4" y="4" width="6" height="6" />
            <rect x="14" y="4" width="6" height="6" />
            <rect x="9" y="10" width="6" height="6" />
            <rect x="4" y="16" width="16" height="4" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap justify-between items-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-title-md">{m.pseudonym}</strong>
              {self && <span className="badge">You</span>}
              <time
                className="text-label-sm text-on-surface-variant"
                dateTime={m.created_at}
                title={new Date(m.created_at).toLocaleString()}
              >
                {new Date(m.created_at).toLocaleTimeString()}
              </time>
              <span
                className={`badge ${m.moderation_status === "Pending review" ? "text-warning" : m.moderation_status === "Confirmed offensive" ? "text-danger" : ""}`}
              >
                {m.moderation_status}
              </span>
              {m.approved && (
                <span className="badge text-success">Dataset approved</span>
              )}
            </div>
            {onReport && (
              <button
                className="icon-button"
                onClick={onReport}
                aria-label={"Report message from " + m.pseudonym}
              >
                <Icon name="flag" />
              </button>
            )}
          </div>
          <p className="message-text mt-2" dir="auto">
            {m.text}
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-label-sm text-on-surface-variant">
            <span>
              {m.ai_label
                ? `AI: ${AI_LABELS[m.ai_label]}${m.ai_confidence !== null ? " · model score " + (m.ai_confidence * 100).toFixed(1) + "% (uncalibrated)" : ""} · ${m.model_version}`
                : "AI: Not analysed"}
            </span>
            {m.human_label && <span>Human: {LABELS[m.human_label]}</span>}
            {m.report_count > 0 && (
              <span className="text-warning">
                {m.report_count} open report{m.report_count !== 1 ? "s" : ""}
              </span>
            )}
            {isOffensive(m.ai_label) && (
              <span className="text-danger">AI flagged</span>
            )}
          </div>
        </div>
      </div>
      {children}
    </article>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      aria-labelledby="dialog-title"
      className="modal"
    >
      <header className="flex justify-between items-center border-b border-outline pb-3 mb-4">
        <h2
          id="dialog-title"
          className="font-headline text-headline-md uppercase"
        >
          {title}
        </h2>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (p: number) => void;
}) {
  return (
    <nav
      className="flex justify-end items-center gap-3"
      aria-label="Pagination"
    >
      <button
        className="button-secondary"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      <span className="text-label-sm">
        Page {page} / {pages}
      </span>
      <button
        className="button-secondary"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
