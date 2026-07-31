import { readFile } from "node:fs/promises";
import type { AppConfig } from "../config.js";

export type PassCertificates = {
  wwdr: Buffer;
  signerCert: Buffer;
  signerKey: Buffer;
  signerKeyPassphrase?: string;
};

const certificateCache = new Map<string, Promise<PassCertificates>>();

export async function loadCertificates(config: AppConfig): Promise<PassCertificates> {
  if (!config.certPath || !config.keyPath || !config.wwdrPath) {
    throw new Error("Missing CERT_PATH, KEY_PATH, or WWDR_PATH");
  }

  const cacheKey = [
    config.certPath,
    config.keyPath,
    config.wwdrPath,
    config.certPassword ?? ""
  ].join("\0");
  const cachedCertificates = certificateCache.get(cacheKey);
  if (cachedCertificates) return cachedCertificates;

  const certificatesPromise = readCertificates({
    certPath: config.certPath,
    keyPath: config.keyPath,
    wwdrPath: config.wwdrPath,
    certPassword: config.certPassword
  });
  certificateCache.set(cacheKey, certificatesPromise);

  try {
    return await certificatesPromise;
  } catch (error) {
    certificateCache.delete(cacheKey);
    throw error;
  }
}

async function readCertificates(config: Required<Pick<AppConfig, "certPath" | "keyPath" | "wwdrPath">> & Pick<AppConfig, "certPassword">): Promise<PassCertificates> {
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
