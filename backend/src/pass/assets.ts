import { toBuffer as renderBarcode } from "bwip-js";
import sharp from "sharp";

export type PassAssets = Record<string, Buffer>;

export type PassAssetImages = {
  logoImage?: Buffer;
  stripImage?: Buffer;
};

const defaultStripColor = "#1d1d1f";

export async function createPassAssetsFromImage(image: Buffer): Promise<PassAssets> {
  return createPassAssetsFromImages({
    logoImage: image,
    stripImage: image
  });
}

export async function createPassAssetsFromImages(images: PassAssetImages): Promise<PassAssets> {
  const logoImage = images.logoImage;
  const stripImage = images.stripImage;
  const preparedStripImage = stripImage
    ? addStripTextTint(stripImage)
    : createSolidStripImage(defaultStripColor);

  const assetEntries: Array<Promise<[string, Buffer]>> = [
    createAsset("icon.png", logoImage ? resizeImage(logoImage, 29, 29, "cover") : createTransparentPng(29, 29)),
    createAsset("icon@2x.png", logoImage ? resizeImage(logoImage, 58, 58, "cover") : createTransparentPng(58, 58)),
    createAsset("strip.png", preparedStripImage.then((image) => resizeImage(image, 375, 123, "cover"))),
    createAsset("strip@2x.png", preparedStripImage.then((image) => resizeImage(image, 750, 246, "cover")))
  ];

  if (logoImage) {
    assetEntries.push(
      createAsset("logo.png", resizeImage(logoImage, 50, 50, "cover")),
      createAsset("logo@2x.png", resizeImage(logoImage, 100, 100, "cover")),
      createAsset("thumbnail.png", resizeImage(logoImage, 90, 90, "cover")),
      createAsset("thumbnail@2x.png", resizeImage(logoImage, 180, 180, "cover"))
    );
  }

  return Object.fromEntries(await Promise.all(assetEntries));
}

export async function createDemoAssets(): Promise<PassAssets> {
  return createPassAssetsFromImages({});
}

async function createSolidStripImage(color: string): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="750" height="246" viewBox="0 0 750 246" xmlns="http://www.w3.org/2000/svg">
      <rect width="750" height="246" fill="${color}"/>
    </svg>
  `);

  return sharp(svg).png().toBuffer();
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

async function addStripTextTint(image: Buffer): Promise<Buffer> {
  const metadata = await sharp(image).metadata();
  const width = metadata.width ?? 750;
  const height = metadata.height ?? 246;
  const overlay = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="#000000" opacity="0.28"/>
      <linearGradient id="field" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stop-color="#000000" stop-opacity="0"/>
        <stop offset="0.45" stop-color="#000000" stop-opacity="0.12"/>
        <stop offset="1" stop-color="#000000" stop-opacity="0.38"/>
      </linearGradient>
      <rect width="${width}" height="${height}" fill="url(#field)"/>
    </svg>
  `);

  return sharp(image)
    .composite([{ input: overlay, blend: "over" }])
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

async function createTransparentPng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .png()
    .toBuffer();
}

async function createAsset(fileName: string, bufferPromise: Promise<Buffer>): Promise<[string, Buffer]> {
  return [fileName, await bufferPromise];
}
