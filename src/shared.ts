export const LABELS = {
  Not_offensive: "Non-offensive",
  Offensive_Targeted_Insult_Individual: "Targeted individual insult",
  Offensive_Targeted_Insult_Group: "Targeted group insult",
  Offensive_Untargetede: "Untargeted offensive language",
  "not-malayalam": "Unsupported language",
} as const;
export type Label = keyof typeof LABELS;
export const AI_LABELS = {
  ...LABELS,
  Offensive: "Offensive (binary)",
} as const;
export type AiLabel = keyof typeof AI_LABELS;
export interface AiStatus {
  configured: boolean;
  available: boolean;
  model_version?: string;
  threshold?: number;
}
export const RANKS = [
  { name: "Rookie", xp: 0, color: "#A1A1AA" },
  { name: "Challenger", xp: 100, color: "#D98A4E" },
  { name: "Contender", xp: 250, color: "#CBD5E1" },
  { name: "Veteran", xp: 500, color: "#FBBF24" },
  { name: "Elite", xp: 1000, color: "#FCA5A5" },
  { name: "Arena Legend", xp: 2500, color: "#D8B4FE" },
];
export const rankFor = (xp: number) =>
  [...RANKS].reverse().find((r) => xp >= r.xp) || RANKS[0];
export const isOffensive = (label: string | null) =>
  label === "Offensive" || !!label?.startsWith("Offensive_");
export type Status =
  | "Unreviewed"
  | "Pending review"
  | "Confirmed offensive"
  | "Confirmed non-offensive"
  | "Rejected";
export interface Participant {
  id: string;
  pseudonym: string;
  xp: number;
  rank: string;
  approved: number;
}
export interface Message {
  id: string;
  user_id: string;
  pseudonym: string;
  text: string;
  created_at: string;
  ai_label: AiLabel | null;
  ai_confidence: number | null;
  model_version: string | null;
  human_label: Label | null;
  moderation_status: Status;
  reviewed_at: string | null;
  approved: boolean;
  report_count: number;
  revision: number;
}
export interface Standing extends Participant {
  position: number;
}
export interface Stats {
  total: number;
  active: number;
  manual: number;
  ai: number;
  pending: number;
  approved: number;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}
export interface SessionInfo {
  participant: Participant | null;
  admin: boolean;
  storage: "mock" | "sheets";
  inference?: AiStatus;
}
export interface Feed {
  messages: Message[];
  active: number;
  participant: Participant;
  hasMore: boolean;
}
export interface Sample {
  id: string;
  message_id: string;
  text: string;
  label: Label;
  approval_status: string;
  approved_at: string;
  normalization_hash: string;
}
export interface ApiError {
  error: { code: string; message: string };
}
export type ModerateAction = "classify" | "approve" | "reject" | "dismiss";
