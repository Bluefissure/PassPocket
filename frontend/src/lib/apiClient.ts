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
    throw new ApiClientError("unauthorized", "API key was rejected. Scan config QR or enter the API key again.", 401);
  }

  return response;
}

export async function testBackendConnection(config: ClientConfig): Promise<string> {
  let healthResponse: Response;
  try {
    healthResponse = await fetch(buildApiUrl(config.backendBaseUrl, "/health"));
  } catch {
    throw new ApiClientError("network", "CORS/network error");
  }

  if (!healthResponse.ok) {
    throw new ApiClientError("unreachable", "Backend unreachable", healthResponse.status);
  }

  if (!config.apiKey.trim()) return "Health check passed. No session API key.";

  const authResponse = await apiFetch(config, "/api/auth-test");
  if (!authResponse.ok) {
    throw new ApiClientError("http", "Authenticated test failed", authResponse.status);
  }

  return "Health check passed. API key accepted.";
}

export function buildApiUrl(backendBaseUrl: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const normalizedBaseUrl = backendBaseUrl.trim().replace(/\/+$/, "");

  if (!normalizedBaseUrl) return normalizedPath;
  return `${normalizedBaseUrl}${normalizedPath}`;
}
