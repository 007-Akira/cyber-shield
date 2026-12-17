import { createHmac, randomBytes } from "node:crypto";
import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  AppError,
  emptyState,
  execute,
  type Command,
  type State,
} from "./domain";
export interface Storage {
  run(command: Command): Promise<unknown>;
  mode: "mock" | "sheets";
}
export class MockStorage implements Storage {
  mode = "mock" as const;
  private tail: Promise<unknown> = Promise.resolve();
  private state: State | undefined;
  constructor(private file?: string) {}
  run(command: Command) {
    const result = this.tail.then(async () => {
      if (!this.state) {
        try {
          this.state = this.file
            ? JSON.parse(await readFile(this.file, "utf8"))
            : emptyState();
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
          this.state = emptyState();
        }
      }
      const draft = structuredClone(this.state!);
      const value = execute(draft, command);
      if (this.file) {
        await mkdir(dirname(this.file), { recursive: true });
        await writeFile(this.file + ".tmp", JSON.stringify(draft), {
          mode: 0o600,
        });
        await rename(this.file + ".tmp", this.file);
      }
      this.state = draft;
      return value;
    });
    this.tail = result.catch(() => {});
    return result;
  }
}
export class SheetsStorage implements Storage {
  mode = "sheets" as const;
  constructor(
    private url: string,
    private secret: string,
  ) {}
  async run(command: Command) {
    const payload = JSON.stringify(command),
      timestamp = Date.now().toString(),
      nonce = randomBytes(24).toString("hex");
    const signature = createHmac("sha256", this.secret)
      .update(timestamp + "\n" + nonce + "\n" + payload)
      .digest("hex");
    let response: Response;
    try {
      response = await fetch(this.url, {
        method: "POST",
        body: JSON.stringify({ payload, timestamp, nonce, signature }),
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(25000),
        redirect: "follow",
      });
    } catch {
      throw new AppError(
        503,
        "STORAGE_UNAVAILABLE",
        "Storage is temporarily unavailable. Please retry.",
      );
    }
    if (!response.ok)
      throw new AppError(
        503,
        "STORAGE_UNAVAILABLE",
        "Storage is temporarily unavailable.",
      );
    const result = await response.json();
    if (result.error)
      throw new AppError(
        result.error.status || 503,
        result.error.code,
        result.error.message,
      );
    return result.data;
  }
}
export function createStorage(): Storage {
  if (process.env.STORAGE_MODE === "sheets") {
    if (
      !process.env.APPS_SCRIPT_URL?.startsWith(
        "https://script.google.com/macros/s/",
      ) ||
      !process.env.APPS_SCRIPT_SECRET
    )
      throw new Error("Configure APPS_SCRIPT_URL and APPS_SCRIPT_SECRET.");
    return new SheetsStorage(
      process.env.APPS_SCRIPT_URL,
      process.env.APPS_SCRIPT_SECRET,
    );
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL)
    throw new Error(
      "Production requires STORAGE_MODE=sheets. Mock storage is development only.",
    );
  if (process.env.STORAGE_MODE !== "mock")
    throw new Error("Set STORAGE_MODE=mock explicitly for local development.");
  return new MockStorage(process.env.MOCK_DATA_FILE || ".local/mock-data.json");
}
