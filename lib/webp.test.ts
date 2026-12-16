import { afterEach, describe, expect, it, vi } from "vitest";
import { canConvertToWebp, convertToWebp, prepareZipEntries, sizeChange, uniqueFileName, webpName } from "./webp";

describe("WebP conversion helpers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("offers conversion for raster images but not WebP, SVG, or other assets", () => {
    expect(canConvertToWebp("image/png")).toBe(true);
    expect(canConvertToWebp("image/avif")).toBe(true);
    expect(canConvertToWebp("image/jpeg")).toBe(true);
    expect(canConvertToWebp("image/webp")).toBe(false);
    expect(canConvertToWebp("image/svg+xml")).toBe(false);
    expect(canConvertToWebp("audio/mpeg")).toBe(false);
  });

  it("renames files and resolves case-insensitive collisions", () => {
    expect(webpName("banner.final.jpg")).toBe("banner.final.webp");
    const used = new Set<string>();
    expect(uniqueFileName("banner.webp", used)).toBe("banner.webp");
    expect(uniqueFileName("banner.webp", used)).toBe("banner (2).webp");
    expect(uniqueFileName("BANNER.WEBP", used)).toBe("BANNER (3).WEBP");
  });

  it("reports size reduction and increase", () => {
    expect(sizeChange(100, 75)).toBe(25);
    expect(sizeChange(100, 125)).toBe(-25);
  });

  it("converts only eligible ZIP images and gives every entry a unique name", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 2, height: 2, close: vi.fn() }));
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: BlobCallback) => cb(new Blob(["converted"], { type: "image/webp" })) }) });
    const { entries, errors } = await prepareZipEntries([
      { name: "banner.png", mime: "image/png", blob: new Blob(["png"]) },
      { name: "banner.jpg", mime: "image/jpeg", blob: new Blob(["jpg"]) },
      { name: "sound.mp3", mime: "audio/mpeg", blob: new Blob(["audio"]) },
      { name: "already.webp", mime: "image/webp", blob: new Blob(["webp"]) },
    ], true, 85);
    expect(errors).toEqual([]);
    expect(entries.map((entry) => entry.name)).toEqual(["banner.webp", "banner (2).webp", "sound-3.mp3", "already-4.webp"]);
    expect(entries[2].blob.size).toBe(5);
  });

  it("keeps the original ZIP entry when conversion fails", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("decode")));
    vi.stubGlobal("document", { createElement: vi.fn() });
    const original = new Blob(["original"]);
    const { entries, errors } = await prepareZipEntries([{ name: "photo.png", mime: "image/png", blob: original }], true, 85);
    expect(entries[0].name).toBe("photo-1.png");
    expect(entries[0].blob).toBe(original);
    expect(errors[0]).toContain("cannot be decoded");
  });

  it("preserves dimensions, clamps quality, and returns WebP", async () => {
    const toBlob = vi.fn((callback: BlobCallback, _type?: string, quality?: number) => {
      expect(quality).toBe(0.01);
      callback(new Blob(["webp"], { type: "image/webp" }));
    });
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 40, height: 20, close: vi.fn() }));
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob }) });
    const result = await convertToWebp(new Blob(["source"]), "photo.png", 0);
    expect(result.name).toBe("photo.webp");
    expect(result.width).toBe(40);
    expect(result.height).toBe(20);
    expect(result.blob.type).toBe("image/webp");
    expect(toBlob).toHaveBeenCalledOnce();
  });

  it("returns a clear error when decoding or WebP encoding fails", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("decode")));
    vi.stubGlobal("document", { createElement: vi.fn() });
    await expect(convertToWebp(new Blob(), "x.avif", 85)).rejects.toThrow("cannot be decoded");
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }));
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: BlobCallback) => cb(null) }) });
    await expect(convertToWebp(new Blob(), "x.png", 85)).rejects.toThrow("could not encode");
  });
});
