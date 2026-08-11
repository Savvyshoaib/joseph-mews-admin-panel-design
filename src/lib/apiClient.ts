/**
 * HTTP client for JM Backend API.
 * Calls `VITE_API_BASE_URL` directly. Admin routes: /admin/...
 */

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status = 0, body: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";
}

/**
 * Normalize media URLs from the API for `<img src>`.
 * Absolute https URLs pass through; relative `storage/...` paths get API origin.
 */
export function resolveMediaUrl(value: string | null | undefined): string {
  if (value == null) return "";
  const trimmed = String(value).trim().replace(/\\/g, "");
  if (!trimmed) return "";
  if (trimmed.startsWith("blob:") || trimmed.startsWith("data:")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const origin = getApiBaseUrl();
  const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return origin ? `${origin}${path}` : path;
}

export function isApiConfigured(): boolean {
  const configured = Boolean(
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim(),
  );
  return configured;
}

/** Injected from the store so every request can send Bearer without prop-drilling. */
let authTokenGetter: (() => string | null) | null = null;

export function setAuthTokenGetter(getter: () => string | null) {
  authTokenGetter = getter;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Override store token; pass null to force unauthenticated (login/forgot). */
  token?: string | null;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** When false, never attach Authorization (auth endpoints). Default true. */
  auth?: boolean;
};

function buildQuery(query?: RequestOptions["query"]): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

function extractErrorMessage(parsed: unknown, status: number): string {
  if (typeof parsed === "object" && parsed) {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.message === "string") return obj.message;
    if (typeof obj.error === "string") return obj.error;
    // Laravel validation: { message, errors: { field: [..] } }
    if (obj.errors && typeof obj.errors === "object") {
      const first = Object.values(obj.errors as Record<string, string[]>)[0];
      if (Array.isArray(first) && typeof first[0] === "string") return first[0];
    }
  }
  return `Request failed (${status})`;
}

/**
 * Unwrap common Laravel-style envelopes: `{ data: T }` → T.
 * Leaves plain payloads unchanged.
 */
export function unwrapData<T>(payload: unknown): T {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "data" in payload &&
    (payload as { data: unknown }).data !== undefined
  ) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiError(
      "API base URL is not configured. Set VITE_API_BASE_URL in your environment.",
      0,
    );
  }

  const base = getApiBaseUrl();

  const {
    method = "GET",
    body,
    headers = {},
    query,
    auth = true,
  } = options;

  const token =
    options.token !== undefined
      ? options.token
      : auth
        ? (authTokenGetter?.() ?? null)
        : null;

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${base}${normalizedPath}${buildQuery(query)}`;

  const res = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  return parseResponse<T>(res);
}

type FormRequestOptions = {
  method?: "POST" | "PUT" | "PATCH";
  formData: FormData;
  token?: string | null;
  headers?: Record<string, string>;
  query?: RequestOptions["query"];
  auth?: boolean;
};

/** Multipart/form-data request — do not set Content-Type (browser sets boundary). */
export async function apiFormRequest<T>(
  path: string,
  options: FormRequestOptions,
): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiError(
      "API base URL is not configured. Set VITE_API_BASE_URL in your environment.",
      0,
    );
  }

  const base = getApiBaseUrl();
  const { method = "POST", formData, headers = {}, query, auth = true } = options;
  const token =
    options.token !== undefined
      ? options.token
      : auth
        ? (authTokenGetter?.() ?? null)
        : null;

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${base}${normalizedPath}${buildQuery(query)}`;

  const res = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: formData,
  });

  return parseResponse<T>(res);
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    throw new ApiError(extractErrorMessage(parsed, res.status), res.status, parsed);
  }

  return parsed as T;
}

/** Lists stay empty until each endpoint is wired — avoids mock/seed conflicts. */
export function emptyList<T>(): Promise<T[]> {
  return Promise.resolve([]);
}

export function notWired(action: string): never {
  throw new ApiError(
    `${action} is not wired to a real API yet. Share the endpoint contract to connect it.`,
    0,
  );
}
