import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadEnvFile } from "node:process";

export type AppConfig = {
  port: number;
  host: string;
  passTypeIdentifier: string;
  teamIdentifier: string;
  organizationName: string;
  certPath?: string;
  keyPath?: string;
  wwdrPath?: string;
  certPassword?: string;
  backendApiKeys: string[];
  corsOrigins: string[];
  backendPublicUrl?: string;
};

function loadLocalEnv(): void {
  for (const envPath of [join(process.cwd(), ".env"), join(process.cwd(), "..", ".env")]) {
    if (existsSync(envPath)) {
      loadEnvFile(envPath);
      return;
    }
  }
}

export function getConfig(): AppConfig {
  loadLocalEnv();

  const certPassword = process.env.CERT_PASSWORD?.trim();

  return {
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? "0.0.0.0",
    passTypeIdentifier: process.env.PASS_TYPE_ID ?? "pass.com.example.passpocket",
    teamIdentifier: process.env.TEAM_ID ?? "TEAMID1234",
    organizationName: process.env.ORGANIZATION_NAME ?? "PassPocket",
    certPath: process.env.CERT_PATH,
    keyPath: process.env.KEY_PATH,
    wwdrPath: process.env.WWDR_PATH,
    certPassword: certPassword || undefined,
    backendApiKeys: parseCsvEnv(process.env.BACKEND_API_KEYS),
    corsOrigins: parseCsvEnv(process.env.CORS_ORIGINS),
    backendPublicUrl: normalizeOptionalUrl(process.env.BACKEND_PUBLIC_URL)
  };
}

function parseCsvEnv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeOptionalUrl(value: string | undefined): string | undefined {
  const normalizedValue = value?.trim().replace(/\/+$/, "");
  return normalizedValue || undefined;
}
