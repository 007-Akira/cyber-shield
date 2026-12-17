import type { Label } from "../src/shared";
// Future adapter boundary. No training, downloads, or inference run in this release.
export interface Prediction {
  message_id: string;
  predicted_label: Label;
  confidence: number;
  model_version: string;
}
export interface InferenceService {
  predict(message: { id: string; text: string }): Promise<Prediction | null>;
}
export class DisabledInference implements InferenceService {
  async predict(): Promise<null> {
    return null;
  }
}
// AI_API_URL is reserved for a future authenticated FastAPI implementation.
