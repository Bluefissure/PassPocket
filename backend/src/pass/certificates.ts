import { readFile } from "node:fs/promises";
import type { AppConfig } from "../config.js";

export type PassCertificates = {
  wwdr: Buffer;
  signerCert: Buffer;
  signerKey: Buffer;
  signerKeyPassphrase?: string;
};

export async function loadCertificates(config: AppConfig): Promise<PassCertificates> {
  if (!config.certPath || !config.keyPath || !config.wwdrPath) {
    throw new Error("Missing CERT_PATH, KEY_PATH, or WWDR_PATH");
  }

  const [signerCert, signerKey, wwdr] = await Promise.all([
    readFile(config.certPath),
    readFile(config.keyPath),
    readFile(config.wwdrPath)
  ]);

  const certificates: PassCertificates = {
    signerCert,
    signerKey,
    wwdr
  };

  if (config.certPassword) {
    certificates.signerKeyPassphrase = config.certPassword;
  }

  return certificates;
}
