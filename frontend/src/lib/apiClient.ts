import type { ClientConfig } from "./config";

export type ApiClientErrorKind = "unauthorized" | "network" | "unreachable" | "http";

export class ApiClientError extends Error {
  readonly kind: ApiClientErrorKind;
  readonly status?: number;

  constructor(kind: ApiClientErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ApiClientError";
    this.kind = kind;
    this.status = status;
  }
}

export async function apiFetch(config: ClientConfig, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = config.apiKey.trim();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(config.backendBaseUrl, path), {
      ...init,
      headers
    });
  } catch {
    throw new ApiClientError("network", "CORS/network error");
  }

  if (response.status === 401) {
    throw new ApiClientError("unauthorized", "401 Unauthorized", 401);
  }

  return response;
}

export async function testBackendConnection(config: ClientConfig): Promise<void> {
  const response = await apiFetch(config, "/health");

  if (!response.ok) {
    throw new ApiClientError("unreachable", "Backend unreachable", response.status);
  }
}

export function buildApiUrl(backendBaseUrl: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const normalizedBaseUrl = backendBaseUrl.trim().replace(/\/+$/, "");

  if (!normalizedBaseUrl) return normalizedPath;
  return `${normalizedBaseUrl}${normalizedPath}`;
}
