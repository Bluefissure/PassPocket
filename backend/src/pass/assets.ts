import { toBuffer as renderBarcode } from "bwip-js";
import sharp from "sharp";

export type PassAssets = Record<string, Buffer>;

const transparentPixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/l2c9xQAAAABJRU5ErkJggg==",
  "base64"
);

export async function createPassAssetsFromImage(image: Buffer): Promise<PassAssets> {
  return {
    "icon.png": await resizeImage(image, 29, 29, "cover"),
    "icon@2x.png": await resizeImage(image, 58, 58, "cover"),
    "logo.png": await resizeImage(image, 160, 50, "contain"),
    "logo@2x.png": await resizeImage(image, 320, 100, "contain"),
    "strip.png": await resizeImage(image, 375, 123, "cover"),
    "strip@2x.png": await resizeImage(image, 750, 246, "cover"),
    "thumbnail.png": await resizeImage(image, 90, 90, "cover"),
    "thumbnail@2x.png": await resizeImage(image, 180, 180, "cover")
  };
}

export async function createDemoAssets(): Promise<PassAssets> {
  const svg = Buffer.from(`
    <svg width="750" height="246" viewBox="0 0 750 246" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="card" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stop-color="#0f766e"/>
          <stop offset="1" stop-color="#164e63"/>
        </linearGradient>
      </defs>
      <rect width="750" height="246" fill="#f8fafc"/>
      <rect x="0" y="0" width="750" height="246" fill="url(#card)"/>
      <circle cx="650" cy="42" r="86" fill="#ffffff" opacity="0.12"/>
      <circle cx="704" cy="182" r="120" fill="#ffffff" opacity="0.08"/>
      <rect x="46" y="54" width="120" height="18" rx="9" fill="#ffffff" opacity="0.7"/>
      <rect x="46" y="92" width="430" height="16" rx="8" fill="#ffffff" opacity="0.28"/>
      <rect x="46" y="126" width="300" height="16" rx="8" fill="#ffffff" opacity="0.2"/>
      <rect x="46" y="174" width="230" height="22" rx="11" fill="#ffffff" opacity="0.75"/>
    </svg>
  `);

  const image = await sharp(svg).png().toBuffer();
  return createPassAssetsFromImage(image);
}

export async function addUpcAStripAsset(assets: PassAssets, value: string): Promise<PassAssets> {
  const strip2x = await renderUpcAStrip(value, 750, 246);

  return {
    ...assets,
    "strip.png": await sharp(strip2x).resize({ width: 375, height: 123, fit: "fill" }).png().toBuffer(),
    "strip@2x.png": strip2x
  };
}

async function renderUpcAStrip(value: string, width: number, height: number): Promise<Buffer> {
  const barcode = await renderBarcode({
    bcid: "upca",
    text: value,
    scaleX: 6,
    scaleY: 2,
    height: 22,
    includetext: false,
    backgroundcolor: "FFFFFF",
    paddingwidth: 8,
    paddingheight: 6
  });
  const metadata = await sharp(barcode).metadata();

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    }
  })
    .composite([
      {
        input: barcode,
        left: Math.floor((width - (metadata.width ?? width)) / 2),
        top: Math.floor((height - (metadata.height ?? height)) / 2)
      }
    ])
    .png()
    .toBuffer();
}

async function resizeImage(
  image: Buffer,
  width: number,
  height: number,
  fit: "cover" | "contain"
): Promise<Buffer> {
  return sharp(image)
    .rotate()
    .resize({
      width,
      height,
      fit,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    })
    .png()
    .toBuffer();
}

export function emptyBackground(): Buffer {
  return transparentPixel;
}
