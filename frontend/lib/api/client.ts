import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const api = createClient<paths>({ baseUrl: API_URL });

export type Schemas = components["schemas"];

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Return data or throw an ApiError carrying the backend's `detail` message. Never substitutes defaults. */
export function unwrap<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.data !== undefined && r.response.ok) return r.data;
  const detail = (r.error as { detail?: unknown } | undefined)?.detail;
  const msg = typeof detail === "string" ? detail : `Request failed (${r.response.status})`;
  throw new ApiError(msg, r.response.status);
}
