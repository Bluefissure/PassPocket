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
  validateProductionConfig(config, true);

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
  validateProductionConfig(config, true);

  let healthResponse: Response;
  try {
    healthResponse = await fetch(buildApiUrl(config.backendBaseUrl, "/health"));
  } catch {
    throw new ApiClientError("network", "CORS/network error");
  }

  if (!healthResponse.ok) {
    throw new ApiClientError("unreachable", "Backend unreachable", healthResponse.status);
  }

  const healthPayload = await readHealthPayload(healthResponse);
  if (healthPayload?.ok !== true) {
    throw new ApiClientError("unreachable", "Backend health check did not return the expected response.", healthResponse.status);
  }

  if (!config.apiKey.trim()) return "Health check passed. No session API key.";

  const authResponse = await apiFetch(config, "/api/auth-test");
  if (!authResponse.ok) {
    throw new ApiClientError("http", "Authenticated test failed", authResponse.status);
  }

  return "Health check passed. API key accepted.";
}

export async function readWalletPassBlob(response: Response): Promise<Blob> {
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/vnd.apple.pkpass")) {
    throw new ApiClientError("http", "Server did not return an Apple Wallet pass.", response.status);
  }

  return response.blob();
}

export function buildApiUrl(backendBaseUrl: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const normalizedBaseUrl = backendBaseUrl.trim().replace(/\/+$/, "");

  if (!normalizedBaseUrl) return normalizedPath;
  return `${normalizedBaseUrl}${normalizedPath}`;
}

function validateProductionConfig(config: ClientConfig, requireApiKey: boolean): void {
  const buildEnv = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env;
  if (!buildEnv?.PROD) return;

  if (!config.backendBaseUrl.trim()) {
    throw new ApiClientError("unreachable", "Backend Base URL is required in production.");
  }

  if (requireApiKey && !config.apiKey.trim()) {
    throw new ApiClientError("unauthorized", "API key is required in production.");
  }
}

async function readHealthPayload(response: Response): Promise<{ ok?: unknown } | null> {
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;

  try {
    const payload = await response.json();
    return typeof payload === "object" && payload !== null ? payload as { ok?: unknown } : null;
  } catch {
    return null;
  }
}
