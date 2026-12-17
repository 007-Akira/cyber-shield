import type { AiStatus } from "../src/shared";
export interface Prediction {
  message_id: string;
  predicted_label: "Offensive" | "Not_offensive";
  confidence: number;
  model_version: string;
}
export interface InferenceService {
  predict(message: { id: string; text: string }): Promise<Prediction | null>;
  status(): Promise<AiStatus>;
}
export class DisabledInference implements InferenceService {
  async predict(): Promise<null> {
    return null;
  }
  async status(): Promise<AiStatus> {
    return { configured: false, available: false };
  }
}
export function validPrediction(
  value: unknown,
  id: string,
): value is Prediction {
  if (!value || typeof value !== "object") return false;
  const p = value as Prediction;
  return (
    p.message_id === id &&
    ["Not_offensive", "Offensive"].includes(p.predicted_label) &&
    typeof p.confidence === "number" &&
    Number.isFinite(p.confidence) &&
    p.confidence >= 0 &&
    p.confidence <= 1 &&
    typeof p.model_version === "string" &&
    p.model_version.length > 0 &&
    p.model_version.length <= 120
  );
}
export class HttpInference implements InferenceService {
  constructor(
    private baseUrl: string,
    private key: string,
    private timeout = 4000,
  ) {
    const url = new URL(baseUrl);
    if (
      url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )
    )
      throw new Error("AI_API_URL requires HTTPS outside loopback.");
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      key.length < 32
    )
      throw new Error(
        "Configure a clean AI_API_URL and a random AI_API_KEY of at least 32 characters.",
      );
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }
  private async request(path: string, body?: unknown) {
    const response = await fetch(this.baseUrl + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + this.key,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(this.timeout),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Inference service unavailable");
    return response.json();
  }
  async predict(message: {
    id: string;
    text: string;
  }): Promise<Prediction | null> {
    try {
      const p = await this.request("/predict", {
        message_id: message.id,
        text: message.text,
      });
      return validPrediction(p, message.id) ? p : null;
    } catch {
      return null;
    }
  }
  async status(): Promise<AiStatus> {
    try {
      const value = await this.request("/health");
      if (
        value.ready !== true ||
        typeof value.model_version !== "string" ||
        !Number.isFinite(value.threshold) ||
        value.threshold <= 0 ||
        value.threshold >= 1
      )
        throw new Error();
      return {
        configured: true,
        available: true,
        model_version: value.model_version,
        threshold: value.threshold,
      };
    } catch {
      return { configured: true, available: false };
    }
  }
}
export function createInference(): InferenceService {
  if (!process.env.AI_API_URL) return new DisabledInference();
  return new HttpInference(
    process.env.AI_API_URL,
    process.env.AI_API_KEY || "",
  );
}
