import type { FastifyInstance } from "fastify";
import { getConfig } from "./config.js";
import { barcodeFormats, createWalletPass, type BarcodeFormat } from "./pass/generator.js";
import { createDemoAssets, createPassAssetsFromImage } from "./pass/assets.js";

const maxImageBytes = 5 * 1024 * 1024;
const maxTextLength = 120;

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async () => ({ ok: true }));

  app.get("/demo.pkpass", async (request, reply) => {
    try {
      const pass = await createWalletPass(
        {
          cardName: "Demo Membership",
          cardNumber: "DEMO-123456",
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
      request.log.error({ err: error }, "failed to create demo pass");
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

    if (!imageBuffer) {
      return reply.code(400).send({ error: "cardImage is required." });
    }

    if (!imageMimeType?.startsWith("image/")) {
      return reply.code(400).send({ error: "cardImage must be an image file." });
    }

    const cardName = validateTextField(fields.cardName, "cardName");
    const cardNumber = validateTextField(fields.cardNumber, "cardNumber");
    const barcodeFormat = validateBarcodeFormat(fields.barcodeFormat);

    if (!cardName.ok) return reply.code(400).send({ error: cardName.error });
    if (!cardNumber.ok) return reply.code(400).send({ error: cardNumber.error });
    if (!barcodeFormat.ok) return reply.code(400).send({ error: barcodeFormat.error });

    try {
      if (imageTruncated || imageBuffer.length > maxImageBytes) {
        return reply.code(413).send({ error: "cardImage must be 5 MB or smaller." });
      }

      const pass = await createWalletPass(
        {
          cardName: cardName.value,
          cardNumber: cardNumber.value,
          barcodeFormat: barcodeFormat.value,
          assets: await createPassAssetsFromImage(imageBuffer)
        },
        getConfig()
      );

      return reply
        .header("Content-Type", "application/vnd.apple.pkpass")
        .header("Content-Disposition", 'attachment; filename="card.pkpass"')
        .send(pass);
    } catch (error) {
      request.log.error({ err: error }, "failed to create uploaded card pass");
      return reply.code(500).send({ error: "Failed to create pass. Check the image and certificate configuration." });
    }
  });
}

function validateTextField(value: string | undefined, fieldName: string): { ok: true; value: string } | { ok: false; error: string } {
  if (!value) return { ok: false, error: `${fieldName} is required.` };
  if (value.length > maxTextLength) return { ok: false, error: `${fieldName} must be ${maxTextLength} characters or fewer.` };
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
