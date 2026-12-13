/**
 * Colour extraction for Style Match. Pure functions over raw RGBA pixels, so
 * the same code runs in the browser (outfit photos — they never leave the
 * device) and on the server (product photos, via sharp).
 *
 * To cope with "any photo" it:
 *  1. ignores the background (colours that dominate the border but not the
 *     middle of the photo),
 *  2. down-weights skin tones (unless they ARE the outfit) and deep shadows,
 *  3. focuses on where the subject usually is (outfit: centre-lower; product:
 *     centre),
 *  4. clusters the rest (weighted k-means in Lab space) into a palette.
 */
import { deltaE, rgbToLab, type Lab, type RGB } from "@/lib/styleMatch";

export type Pixels = {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: Uint8ClampedArray | Uint8Array;
};

export type PaletteColour = {
  rgb: RGB;
  /** Share of the subject's area (0–1). */
  share: number;
  /** Where this colour sits in the photo (fractions 0–1), for markers. */
  x: number;
  y: number;
};

export type Focus = "outfit" | "product";

export const MAX_SIDE = 160;

/** Draws an image onto a small canvas and returns its pixels (browser only). */
export function readPixels(img: HTMLImageElement): Pixels {
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported in this browser.");
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

function isSkin({ r, g, b }: RGB): boolean {
  // YCbCr skin range — covers light to deep skin tones.
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y > 60 && cb >= 85 && cb <= 128 && cr >= 137 && cr <= 175;
}

type Sample = { lab: Lab; rgb: RGB; w: number; x: number; y: number };

/** Colours that cover most of the photo's border. */
function borderColours({ width: w, height: h, data: px }: Pixels): Lab[] {
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  const bins = new Map<string, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= band && x < w - band && y >= band && y < h - band) continue;
      const i = (y * w + x) * 4;
      if (px[i + 3] < 128) continue;
      const key = `${px[i] >> 4}-${px[i + 1] >> 4}-${px[i + 2] >> 4}`;
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bin.n++;
      bin.r += px[i];
      bin.g += px[i + 1];
      bin.b += px[i + 2];
      bins.set(key, bin);
      total++;
    }
  }
  const result: Lab[] = [];
  let covered = 0;
  for (const bin of [...bins.values()].sort((a, b) => b.n - a.n)) {
    if (bin.n / total < 0.06 || covered > 0.8) break;
    covered += bin.n / total;
    result.push(rgbToLab({ r: bin.r / bin.n, g: bin.g / bin.n, b: bin.b / bin.n }));
  }
  return result;
}

function samples(pixels: Pixels, focus: Focus): Sample[] {
  const { width: w, height: h, data: px } = pixels;
  const centreY = focus === "outfit" ? 0.58 : 0.5;
  const sx = focus === "outfit" ? 0.28 : 0.32;
  const sy = focus === "outfit" ? 0.34 : 0.32;

  type Raw = Sample & { skin: boolean; central: boolean };
  const raw: Raw[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 128) continue;
      const rgb = { r: px[i], g: px[i + 1], b: px[i + 2] };
      const fx = x / w;
      const fy = y / h;
      const dx = fx - 0.5;
      const dy = fy - centreY;
      raw.push({
        rgb,
        lab: rgbToLab(rgb),
        w: Math.exp(-((dx * dx) / (2 * sx * sx) + (dy * dy) / (2 * sy * sy))),
        x: fx,
        y: fy,
        skin: isSkin(rgb),
        central: Math.abs(dx) < 0.25 && Math.abs(dy) < 0.3,
      });
    }
  }
  if (raw.length === 0) return [];

  // A border colour is background only if it's rare in the middle. When the
  // subject fills the frame (fabric close-ups), it covers the border too.
  const centralPixels = raw.filter((p) => p.central);
  const background = borderColours(pixels).filter((bg) => {
    if (centralPixels.length === 0) return true;
    const inCentre = centralPixels.filter((p) => deltaE(bg, p.lab) < 14).length;
    return inCentre / centralPixels.length < 0.45;
  });

  // Skin is only down-weighted when it's a minority (face, arms). Blush,
  // peach and nude outfits sit in the skin range too — then they're the outfit.
  const totalW = raw.reduce((s, p) => s + p.w, 0);
  const skinW = raw.reduce((s, p) => s + (p.skin ? p.w : 0), 0);
  const skinFactor = skinW / totalW > 0.35 ? 1 : 0.15;

  const out: Sample[] = [];
  for (const p of raw) {
    let weight = p.w;
    if (background.some((bg) => deltaE(bg, p.lab) < 14)) weight *= 0.03;
    if (p.skin) weight *= skinFactor;
    if (p.lab.L < 8) weight *= 0.4; // deep shadow
    if (p.lab.L > 97) weight *= 0.4; // blown-out highlight / studio white
    if (weight > 0.01) out.push({ lab: p.lab, rgb: p.rgb, w: weight, x: p.x, y: p.y });
  }
  return out;
}

type Cluster = { rgb: RGB; w: number; x: number; y: number };

function kmeans(points: Sample[], k: number, iterations = 12): Cluster[] {
  // Deterministic seeding: heaviest point, then the farthest (weighted).
  const centres: Lab[] = [];
  centres.push({ ...points.reduce((a, b) => (b.w > a.w ? b : a)).lab });
  while (centres.length < k) {
    let best: Sample | null = null;
    let bestScore = 0;
    for (const p of points) {
      let d = Infinity;
      for (const c of centres) d = Math.min(d, deltaE(c, p.lab));
      const score = d * d * p.w;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (!best) break;
    centres.push({ ...best.lab });
  }

  const assign = new Array<number>(points.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < points.length; i++) {
      let bi = 0;
      let bd = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const d = deltaE(centres[c], points[i].lab);
        if (d < bd) {
          bd = d;
          bi = c;
        }
      }
      assign[i] = bi;
    }
    const sums = centres.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
    points.forEach((p, i) => {
      const s = sums[assign[i]];
      s.L += p.lab.L * p.w;
      s.a += p.lab.a * p.w;
      s.b += p.lab.b * p.w;
      s.w += p.w;
    });
    sums.forEach((s, c) => {
      if (s.w > 0) centres[c] = { L: s.L / s.w, a: s.a / s.w, b: s.b / s.w };
    });
  }

  const acc = centres.map(() => ({ r: 0, g: 0, b: 0, w: 0, x: 0, y: 0 }));
  points.forEach((p, i) => {
    const c = acc[assign[i]];
    c.r += p.rgb.r * p.w;
    c.g += p.rgb.g * p.w;
    c.b += p.rgb.b * p.w;
    c.x += p.x * p.w;
    c.y += p.y * p.w;
    c.w += p.w;
  });
  return acc
    .filter((c) => c.w > 0)
    .map((c) => ({
      rgb: { r: c.r / c.w, g: c.g / c.w, b: c.b / c.w },
      w: c.w,
      x: c.x / c.w,
      y: c.y / c.w,
    }));
}

/** Main colours of the subject, most dominant first (shares sum to ~1). */
export function extractPalette(
  pixels: Pixels,
  { focus = "outfit", maxColours = 5 }: { focus?: Focus; maxColours?: number } = {}
): PaletteColour[] {
  const points = samples(pixels, focus);
  if (points.length === 0) return [];

  const clusters = kmeans(points, 6);
  const total = clusters.reduce((s, c) => s + c.w, 0);

  // Merge near-identical clusters (keeps the heavier one's position).
  const merged: (Cluster & { lab: Lab })[] = [];
  for (const c of clusters.sort((a, b) => b.w - a.w)) {
    const lab = rgbToLab(c.rgb);
    const twin = merged.find((m) => deltaE(m.lab, lab) < 12);
    if (twin) twin.w += c.w;
    else merged.push({ ...c, lab });
  }

  return merged
    .sort((a, b) => b.w - a.w)
    .filter((m) => m.w / total >= 0.04)
    .slice(0, maxColours)
    .map((m) => ({
      rgb: { r: Math.round(m.rgb.r), g: Math.round(m.rgb.g), b: Math.round(m.rgb.b) },
      share: m.w / total,
      x: m.x,
      y: m.y,
    }));
}

/** Average colour around a point the customer tapped (fractions 0–1). */
export function colourAt({ width: w, height: h, data: px }: Pixels, fx: number, fy: number): RGB {
  const cx = Math.min(w - 1, Math.max(0, Math.round(fx * (w - 1))));
  const cy = Math.min(h - 1, Math.max(0, Math.round(fy * (h - 1))));
  let n = 0;
  let R = 0;
  let G = 0;
  let B = 0;
  for (let y = cy - 2; y <= cy + 2; y++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      R += px[i];
      G += px[i + 1];
      B += px[i + 2];
      n++;
    }
  }
  return { r: Math.round(R / n), g: Math.round(G / n), b: Math.round(B / n) };
}
