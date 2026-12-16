import { describe, expect, it } from "vitest";
import { DEFAULT_PALETTE, encodePixels } from "../utils/encoder";
import {
  GRID_SIZE,
  PALETTE_SIZE,
  PIXEL_COUNT,
  parsePixelArtJson,
  serializePixelArtJson,
} from "../utils/pixelFileFormat";

function createSamplePixels(): number[] {
  return Array.from({ length: PIXEL_COUNT }, (_, i) => i % PALETTE_SIZE);
}

function createValidObject(overrides: Record<string, unknown> = {}) {
  const pixels = createSamplePixels();
  return {
    name: "hero_sprite",
    comment: "test sprite",
    width: GRID_SIZE,
    height: GRID_SIZE,
    palette: [...DEFAULT_PALETTE],
    encoding: "base64",
    data: encodePixels(pixels, "base64"),
    ...overrides,
  };
}

describe("pixelFileFormat", () => {
  describe("正常系", () => {
    it.each(["hex", "base64"] as const)(
      "encoding=%s で serialize -> parse のラウンドトリップが完全一致する",
      (encoding) => {
        const pixels = createSamplePixels();
        const json = serializePixelArtJson({
          name: " potion ",
          comment: "red bottle",
          palette: DEFAULT_PALETTE,
          pixels,
          encoding,
        });

        const result = parsePixelArtJson(json);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.data.meta.name).toBe("potion");
          expect(result.data.meta.comment).toBe("red bottle");
          expect(result.data.meta.encoding).toBe(encoding);
          expect(result.data.meta.palette).toEqual(DEFAULT_PALETTE);
          expect(result.data.pixels).toEqual(pixels);
        }
      },
    );

    it("name / comment が省略されていても空文字として補完される", () => {
      const doc = createValidObject({ name: undefined, comment: undefined });
      const result = parsePixelArtJson(JSON.stringify(doc));

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.meta.name).toBe("");
        expect(result.data.meta.comment).toBe("");
      }
    });
  });

  describe("異常系", () => {
    it.each([
      ["壊れたJSON", "{ invalid"],
      ["ルートが配列", "[]"],
      ["ルートがnull", "null"],
    ])("%s を拒否する", (_, raw) => {
      expect(parsePixelArtJson(raw).ok).toBe(false);
    });

    it.each([
      ["width が 16", { width: 16 }],
      ["height が 64", { height: 64 }],
      ["palette が 15色", { palette: DEFAULT_PALETTE.slice(0, 15) }],
      ["palette が 17色", { palette: [...DEFAULT_PALETTE, "#FFFFFF"] }],
      ["palette に不正HEX", { palette: ["#GGG", ...DEFAULT_PALETTE.slice(1)] }],
      ["未対応 encoding", { encoding: "rle" }],
      ["data が空文字", { data: "" }],
      ["data が数値", { data: 12345 }],
      ["data が壊れた hex", { encoding: "hex", data: "0123" }],
    ])("%s の場合は拒否する", (_, overrides) => {
      const broken = createValidObject(overrides);
      const result = parsePixelArtJson(JSON.stringify(broken));
      expect(result.ok).toBe(false);
    });
  });
});
