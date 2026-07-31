import qrcode from "qrcode-terminal";
import type { AppConfig } from "./config.js";

export function printBackendConfigQr(config: AppConfig): void {
  if (!config.backendPublicUrl) {
    console.log("Set BACKEND_PUBLIC_URL to print a Config QR for frontend setup.");
    return;
  }

  const apiKey = config.backendApiKeys[0] ?? "";
  const payload = JSON.stringify({
    backendBaseUrl: config.backendPublicUrl,
    ...(apiKey ? { apiKey } : {})
  });

  console.log("");
  console.log("Scan this Config QR in the frontend Settings modal to load the backend URL and API key:");
  console.log(config.backendPublicUrl);
  if (!apiKey) {
    console.log("No BACKEND_API_KEYS value is configured, so the QR will not include an API key.");
  }
  qrcode.generate(payload, { small: true });
  console.log("");
}
