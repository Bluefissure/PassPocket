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
      <rect width="750" height="246" fill="#f8fafc"/>
      <rect x="0" y="0" width="750" height="64" fill="#0f766e"/>
      <rect x="42" y="92" width="666" height="98" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="4"/>
      <text x="54" y="42" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="700" fill="#ffffff">Demo Membership</text>
      <text x="62" y="132" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="700" fill="#0f172a">PassPocket</text>
      <text x="62" y="168" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#475569">Member No. DEMO-123456</text>
    </svg>
  `);

  const image = await sharp(svg).png().toBuffer();
  return createPassAssetsFromImage(image);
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
