export type WebpResult = { blob: Blob; name: string; width: number; height: number };

export function canConvertToWebp(mime: string) {
  const normalized = mime.toLowerCase();
  return normalized.startsWith("image/") && !normalized.includes("svg") && normalized !== "image/webp";
}

export function webpName(name: string) {
  return `${name.replace(/\.[^.]+$/, "") || "image"}.webp`;
}

export function uniqueFileName(name: string, used: Set<string>) {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let candidate = name;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${stem} (${suffix++})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function convertToWebp(blob: Blob, name: string, quality: number): Promise<WebpResult> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new Error("WebP conversion is not supported by this browser.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error("This image format cannot be decoded by your browser.");
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the image for conversion.");
    if (typeof canvas.toBlob !== "function") throw new Error("This browser does not support canvas image conversion.");
    context.drawImage(bitmap, 0, 0);
    const converted = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("The browser could not encode this image as WebP.")), "image/webp", Math.min(100, Math.max(1, quality)) / 100);
    });
    if (converted.type.toLowerCase() !== "image/webp") throw new Error("This browser does not support WebP encoding.");
    return { blob: converted, name: webpName(name), width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

export function sizeChange(original: number, converted: number) {
  if (!original) return 0;
  return ((original - converted) / original) * 100;
}

export type ZipAssetInput = { name: string; mime: string; blob: Blob };
export async function prepareZipEntries(assets: ZipAssetInput[], convert: boolean, quality: number) {
  const usedNames = new Set<string>();
  const entries: { name: string; blob: Blob }[] = [];
  const errors: string[] = [];
  const conversionStats: { originalSize: number; convertedSize: number }[] = [];
  for (const [i, asset] of assets.entries()) {
    let name = asset.name.replace(/\.(?=[^.]+$)/, `-${i + 1}.`);
    let blob = asset.blob;
    if (convert && canConvertToWebp(asset.mime)) {
      try {
        const result = await convertToWebp(asset.blob, asset.name, quality);
        name = result.name;
        blob = result.blob;
        conversionStats.push({ originalSize: asset.blob.size, convertedSize: result.blob.size });
      } catch (error) {
        errors.push(`${asset.name}: ${error instanceof Error ? error.message : "conversion failed"}`);
      }
    }
    entries.push({ name: uniqueFileName(name, usedNames), blob });
  }
  return { entries, errors, conversionStats };
}
