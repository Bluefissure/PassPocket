import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PKPass } from "passkit-generator";
import type { AppConfig } from "../config.js";
import { loadCertificates } from "./certificates.js";
import type { PassAssets } from "./assets.js";

export const barcodeFormats = [
  "PKBarcodeFormatQR",
  "PKBarcodeFormatCode128",
  "PKBarcodeFormatPDF417",
  "PKBarcodeFormatAztec"
] as const;

export type BarcodeFormat = (typeof barcodeFormats)[number];

export type CreatePassInput = {
  cardName: string;
  cardNumber: string;
  barcodeFormat: BarcodeFormat;
  assets: PassAssets;
};

export async function createWalletPass(input: CreatePassInput, config: AppConfig): Promise<Buffer> {
  const certificates = await loadCertificates(config);
  const modelDir = await mkdtemp(path.join(tmpdir(), "wallet-pass-"));

  try {
    await writeFile(path.join(modelDir, "pass.json"), JSON.stringify(createPassJson(input, config), null, 2));

    await Promise.all(
      Object.entries(input.assets).map(([fileName, buffer]) => writeFile(path.join(modelDir, fileName), buffer))
    );

    const pass = await PKPass.from({
      model: modelDir,
      certificates
    });

    pass.setBarcodes({
      message: input.cardNumber,
      format: input.barcodeFormat,
      messageEncoding: "iso-8859-1",
      altText: input.cardNumber
    });

    return pass.getAsBuffer();
  } finally {
    await rm(modelDir, { recursive: true, force: true });
  }
}

function createPassJson(input: CreatePassInput, config: AppConfig) {
  const description = `${input.cardName} membership card`;

  return {
    formatVersion: 1,
    passTypeIdentifier: config.passTypeIdentifier,
    teamIdentifier: config.teamIdentifier,
    organizationName: config.organizationName,
    serialNumber: randomUUID(),
    description,
    logoText: input.cardName,
    foregroundColor: "rgb(15, 23, 42)",
    backgroundColor: "rgb(248, 250, 252)",
    labelColor: "rgb(71, 85, 105)",
    sharingProhibited: true,
    storeCard: {
      primaryFields: [
        {
          key: "cardName",
          label: "CARD",
          value: input.cardName
        }
      ],
      secondaryFields: [
        {
          key: "cardNumber",
          label: "MEMBER NUMBER",
          value: input.cardNumber
        }
      ]
    }
  };
}
