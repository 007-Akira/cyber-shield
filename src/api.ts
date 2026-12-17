import type { ApiError } from "./shared";
export class RequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const csrf = document.cookie
    .split("; ")
    .find((c) => c.startsWith("cs_csrf=") || c.startsWith("__Host-cs_csrf="))
    ?.split("=")[1];
  const response = await fetch("/api" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers:
      body === undefined
        ? {}
        : { "Content-Type": "application/json", "X-CSRF-Token": csrf || "" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) {
    const error = (value as ApiError).error;
    throw new RequestError(
      response.status,
      error?.code || "ERROR",
      error?.message || "Request failed.",
    );
  }
  return value.data as T;
}
