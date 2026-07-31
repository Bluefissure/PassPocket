import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { performance } from "node:perf_hooks";
import { getConfig } from "./config.js";
import { barcodeFormats, createWalletPass, type BarcodeFormat } from "./pass/generator.js";
import { addUpcAStripAsset, createDemoAssets, createPassAssetsFromImages } from "./pass/assets.js";

const maxImageBytes = 25 * 1024 * 1024;
const maxTextLength = 120;

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook("onRequest", async (request, reply) => {
    handleCors(request, reply);

    if (request.method === "OPTIONS") {
      return reply.sent;
    }

    if (requiresApiKey(request) && !hasValidApiKey(request)) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });

  app.get("/health", async () => ({ ok: true }));

  app.get("/api/auth-test", async () => ({ ok: true }));

  app.get("/demo.pkpass", async (request, reply) => {
    try {
      const pass = await createWalletPass(
        {
          cardName: "Demo Membership",
          barcodeValue: "DEMO-123456",
          displayMemberId: "DEMO-123456",
          barcodeFormat: "PKBarcodeFormatQR",
          assets: await createDemoAssets()
        },
        getConfig()
      );

      return reply
        .header("Content-Type", "application/vnd.apple.pkpass")
        .header("Content-Disposition", 'attachment; filename="demo.pkpass"')
        .send(pass);
    } catch (error) {
      request.log.error({ error: safeErrorSummary(error) }, "failed to create demo pass");
      return reply.code(500).send({ error: "Failed to create demo pass. Check server certificate configuration." });
    }
  });

  app.post("/api/create-pass", async (request, reply) => {
    const requestStartedAt = performance.now();
    const imageFiles: Partial<Record<"logoImage" | "stripImage", UploadedImage>> = {};
    const fields: Record<string, string> = {};

    for await (const part of request.parts()) {
      if (part.type === "file") {
        if (part.fieldname === "cardImage") {
          if (imageFiles.logoImage || imageFiles.stripImage) {
            part.file.resume();
            return reply.code(400).send({ error: "cardImage cannot be combined with logoImage or stripImage." });
          }

          const legacyImage = {
            fieldName: "stripImage" as const,
            mimeType: part.mimetype,
            buffer: await part.toBuffer(),
            truncated: Boolean(part.file.truncated)
          };
          imageFiles.logoImage = { ...legacyImage, fieldName: "logoImage" };
          imageFiles.stripImage = legacyImage;
          continue;
        }

        const imageField = normalizeImageFieldName(part.fieldname);
        if (!imageField) {
          part.file.resume();
          continue;
        }

        if (imageFiles[imageField]) {
          part.file.resume();
          return reply.code(400).send({ error: `Only one ${imageField} file is allowed.` });
        }

        imageFiles[imageField] = {
          fieldName: imageField,
          mimeType: part.mimetype,
          buffer: await part.toBuffer(),
          truncated: Boolean(part.file.truncated)
        };
      } else if (typeof part.value === "string") {
        fields[part.fieldname] = part.value.trim();
      }
    }
    const uploadParsedAt = performance.now();

    for (const image of Object.values(imageFiles)) {
      if (!image.mimeType.startsWith("image/")) {
        return reply.code(400).send({ error: `${image.fieldName} must be an image file.` });
      }
    }

    const cardName = validateTextField(fields.cardName, "cardName");
    const barcodeInput = validateTextField(fields.barcodeValue ?? fields.cardNumber, "barcodeValue");
    const displayMemberId = validateOptionalTextField(fields.displayMemberId, maxTextLength);
    const barcodeFormat = validateBarcodeFormat(fields.barcodeFormat);

    if (!cardName.ok) return reply.code(400).send({ error: cardName.error });
    if (!barcodeInput.ok) return reply.code(400).send({ error: barcodeInput.error });
    if (!displayMemberId.ok) return reply.code(400).send({ error: displayMemberId.error });
    if (!barcodeFormat.ok) return reply.code(400).send({ error: barcodeFormat.error });
    const barcodeValue = validateBarcodeValue(barcodeInput.value, barcodeFormat.value);
    if (!barcodeValue.ok) return reply.code(400).send({ error: barcodeValue.error });

    try {
      for (const image of Object.values(imageFiles)) {
        if (image.truncated || image.buffer.length > maxImageBytes) {
          return reply.code(413).send({ error: `${image.fieldName} must be 25 MB or smaller.` });
        }
      }

      const assetsStartedAt = performance.now();
      const assets = await createPassAssetsFromImages({
        logoImage: imageFiles.logoImage?.buffer,
        stripImage: imageFiles.stripImage?.buffer
      });
      const passAssets =
        barcodeFormat.value === "UPC_A"
          ? await addUpcAStripAsset(assets, barcodeValue.value)
          : assets;
      const assetsCreatedAt = performance.now();

      const passStartedAt = performance.now();
      const pass = await createWalletPass(
        {
          cardName: cardName.value,
          barcodeValue: barcodeValue.value,
          displayMemberId: displayMemberId.value || barcodeValue.value,
          barcodeFormat: barcodeFormat.value,
          assets: passAssets
        },
        getConfig()
      );
      const passCreatedAt = performance.now();

      request.log.info(
        {
          timingsMs: {
            uploadParse: roundTiming(uploadParsedAt - requestStartedAt),
            assetProcessing: roundTiming(assetsCreatedAt - assetsStartedAt),
            passSigning: roundTiming(passCreatedAt - passStartedAt),
            totalBeforeSend: roundTiming(passCreatedAt - requestStartedAt)
          },
          inputBytes: {
            logoImage: imageFiles.logoImage?.buffer.length ?? 0,
            stripImage: imageFiles.stripImage?.buffer.length ?? 0
          },
          assetCount: Object.keys(passAssets).length,
          passBytes: pass.length,
          barcodeFormat: barcodeFormat.value
        },
        "create pass timings"
      );

      return reply
        .header("Content-Type", "application/vnd.apple.pkpass")
        .header("Content-Disposition", 'attachment; filename="card.pkpass"')
        .send(pass);
    } catch (error) {
      request.log.error({ error: safeErrorSummary(error) }, "failed to create uploaded card pass");
      return reply.code(500).send({ error: "Failed to create pass. Check the image and certificate configuration." });
    }
  });
}

function handleCors(request: FastifyRequest, reply: FastifyReply): void {
  const origin = request.headers.origin;
  const { corsOrigins } = getConfig();
  const originAllowed = Boolean(origin && corsOrigins.includes(origin));

  if (originAllowed) {
    reply.header("Access-Control-Allow-Origin", origin);
    reply.header("Vary", "Origin");
    reply.header("Access-Control-Allow-Headers", "Authorization, X-API-Key, Content-Type");
    reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }

  if (request.method === "OPTIONS") {
    reply.code(originAllowed ? 204 : 403).send();
  }
}

function requiresApiKey(request: FastifyRequest): boolean {
  return (request.method === "POST" && request.url === "/api/create-pass") ||
    (request.method === "GET" && request.url === "/api/auth-test") ||
    (request.method === "GET" && request.url === "/demo.pkpass");
}

function hasValidApiKey(request: FastifyRequest): boolean {
  const { backendApiKeys } = getConfig();
  if (backendApiKeys.length === 0) return false;

  const apiKey = readApiKey(request);
  return Boolean(apiKey && backendApiKeys.includes(apiKey));
}

function readApiKey(request: FastifyRequest): string {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }

  const apiKeyHeader = request.headers["x-api-key"];
  if (Array.isArray(apiKeyHeader)) return apiKeyHeader[0]?.trim() ?? "";
  return apiKeyHeader?.trim() ?? "";
}

type UploadedImage = {
  fieldName: "logoImage" | "stripImage";
  mimeType: string;
  buffer: Buffer;
  truncated: boolean;
};

function normalizeImageFieldName(fieldName: string): "logoImage" | "stripImage" | "" {
  if (fieldName === "logoImage") return "logoImage";
  if (fieldName === "stripImage") return "stripImage";
  return "";
}

function safeErrorSummary(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message
    };
  }

  return {
    name: "UnknownError",
    message: "An unknown error occurred."
  };
}

function roundTiming(value: number): number {
  return Math.round(value * 10) / 10;
}

function validateTextField(value: string | undefined, fieldName: string): { ok: true; value: string } | { ok: false; error: string } {
  if (!value) return { ok: false, error: `${fieldName} is required.` };
  if (value.length > maxTextLength) return { ok: false, error: `${fieldName} must be ${maxTextLength} characters or fewer.` };
  return { ok: true, value };
}

function validateOptionalTextField(
  value: string | undefined,
  maxLength: number
): { ok: true; value: string } | { ok: false; error: string } {
  if (!value) return { ok: true, value: "" };
  if (value.length > maxLength) return { ok: false, error: `displayMemberId must be ${maxLength} characters or fewer.` };
  return { ok: true, value };
}

function validateBarcodeFormat(
  value: string | undefined
): { ok: true; value: BarcodeFormat } | { ok: false; error: string } {
  if (!value) return { ok: false, error: "barcodeFormat is required." };
  if (!barcodeFormats.includes(value as BarcodeFormat)) {
    return { ok: false, error: "barcodeFormat is invalid." };
  }
  return { ok: true, value: value as BarcodeFormat };
}

function validateBarcodeValue(
  value: string,
  barcodeFormat: BarcodeFormat
): { ok: true; value: string } | { ok: false; error: string } {
  if (barcodeFormat !== "UPC_A") return { ok: true, value };

  const normalizedValue = value.replace(/[\s-]/g, "");
  if (!/^\d{12}$/.test(normalizedValue)) {
    return { ok: false, error: "UPC-A card number must be 12 digits." };
  }

  if (!hasValidUpcACheckDigit(normalizedValue)) {
    return { ok: false, error: "UPC-A card number has an invalid check digit." };
  }

  return { ok: true, value: normalizedValue };
}

function hasValidUpcACheckDigit(value: string): boolean {
  const digits = [...value].map(Number);
  const checkDigit = digits[11];
  const sum = digits.slice(0, 11).reduce((total, digit, index) => {
    return total + digit * (index % 2 === 0 ? 3 : 1);
  }, 0);

  return (10 - (sum % 10)) % 10 === checkDigit;
}
