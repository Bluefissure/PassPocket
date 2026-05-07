import type { FastifyInstance } from "fastify";
import { getConfig } from "./config.js";
import { barcodeFormats, createWalletPass, type BarcodeFormat } from "./pass/generator.js";
import { addUpcAStripAsset, createDemoAssets, createPassAssetsFromImage } from "./pass/assets.js";

const maxImageBytes = 5 * 1024 * 1024;
const maxTextLength = 120;

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async () => ({ ok: true }));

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
    let imageBuffer: Buffer | undefined;
    let imageMimeType: string | undefined;
    let imageTruncated = false;
    const fields: Record<string, string> = {};

    for await (const part of request.parts()) {
      if (part.type === "file") {
        if (part.fieldname !== "cardImage") {
          part.file.resume();
          continue;
        }

        if (imageBuffer) {
          part.file.resume();
          return reply.code(400).send({ error: "Only one cardImage file is allowed." });
        }

        imageMimeType = part.mimetype;
        imageBuffer = await part.toBuffer();
        imageTruncated = Boolean(part.file.truncated);
      } else if (typeof part.value === "string") {
        fields[part.fieldname] = part.value.trim();
      }
    }

    if (imageBuffer && !imageMimeType?.startsWith("image/")) {
      return reply.code(400).send({ error: "cardImage must be an image file." });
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
      if (imageTruncated || (imageBuffer && imageBuffer.length > maxImageBytes)) {
        return reply.code(413).send({ error: "cardImage must be 5 MB or smaller." });
      }

      const assets = imageBuffer ? await createPassAssetsFromImage(imageBuffer) : await createDemoAssets();

      const pass = await createWalletPass(
        {
          cardName: cardName.value,
          barcodeValue: barcodeValue.value,
          displayMemberId: displayMemberId.value || barcodeValue.value,
          barcodeFormat: barcodeFormat.value,
          assets:
            barcodeFormat.value === "UPC_A"
              ? await addUpcAStripAsset(assets, barcodeValue.value)
              : assets
        },
        getConfig()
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
