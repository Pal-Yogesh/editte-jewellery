import "server-only";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { hexToRgb, profileFromPalette, rgbToHex, type ProductImageProfile } from "@/lib/styleMatch";
import { extractPalette, MAX_SIDE } from "@/lib/styleMatchExtract";

/**
 * Reads each product's main photo once to learn its real metal tone and stone
 * colours, and caches the result in `styleProfiles/{productId}`. Kept out of
 * the `products` document so the vendor app's writes never clash with it.
 * A changed main image (different storage path) is re-analysed automatically.
 */

const COLLECTION = "styleProfiles";
const VERSION = 1;
/** Fresh analyses per request — the rest are picked up on later requests. */
const MAX_NEW_PER_REQUEST = 30;
const CONCURRENCY = 4;
/** A photo that couldn't be read (deleted file, corrupt image) is retried after this. */
const RETRY_FAILED_AFTER_MS = 24 * 60 * 60 * 1000;

type StoredProfile = {
  v: number;
  imagePath: string;
  metal: ProductImageProfile["metal"];
  metalHex?: string | null;
  colours: { hex: string; share: number }[];
  updatedAt: number;
  /** Why the photo couldn't be analysed — the product is matched on its text meanwhile. */
  failed?: string;
};

type SharpFn = typeof import("sharp");

let sharpPromise: Promise<SharpFn | null> | null = null;
function loadSharp(): Promise<SharpFn | null> {
  sharpPromise ??= import("sharp")
    .then((m) => (m.default ?? m) as SharpFn)
    .catch((err) => {
      console.warn("[style-match] sharp unavailable — product photos won't be analysed:", err);
      return null;
    });
  return sharpPromise;
}

function fromStored(p: StoredProfile): ProductImageProfile {
  return {
    metal: p.metal,
    metalRgb: p.metalHex ? hexToRgb(p.metalHex) : null,
    colours: p.colours
      .map((c) => ({ rgb: hexToRgb(c.hex), share: c.share }))
      .filter((c): c is { rgb: NonNullable<typeof c.rgb>; share: number } => !!c.rgb),
  };
}

async function analyse(imagePath: string): Promise<ProductImageProfile | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  const [file] = await adminStorage.bucket().file(imagePath).download();
  const { data, info } = await sharp(file)
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const palette = extractPalette(
    { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length) },
    { focus: "product", maxColours: 6 }
  );
  return profileFromPalette(palette);
}

async function pool<T>(items: T[], limit: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await run(items[next++]);
    })
  );
}

export async function getImageProfiles(
  products: { id: string; imagePath: string }[]
): Promise<Map<string, ProductImageProfile>> {
  const result = new Map<string, ProductImageProfile>();
  const withImage = products.filter((p) => p.imagePath);
  if (withImage.length === 0) return result;

  const refs = withImage.map((p) => adminDb.collection(COLLECTION).doc(p.id));
  const stale: { id: string; imagePath: string }[] = [];
  for (let i = 0; i < refs.length; i += 100) {
    const snaps = await adminDb.getAll(...refs.slice(i, i + 100));
    snaps.forEach((snap, j) => {
      const product = withImage[i + j];
      const stored = snap.exists ? (snap.data() as StoredProfile) : null;
      const current = stored && stored.v === VERSION && stored.imagePath === product.imagePath;
      if (current && !stored.failed) {
        result.set(product.id, fromStored(stored));
      } else if (current && stored.failed && Date.now() - stored.updatedAt < RETRY_FAILED_AFTER_MS) {
        // Known-bad photo: don't re-download it on every request.
      } else {
        stale.push(product);
      }
    });
  }

  await pool(stale.slice(0, MAX_NEW_PER_REQUEST), CONCURRENCY, async (product) => {
    try {
      const profile = await analyse(product.imagePath);
      if (!profile) return;
      result.set(product.id, profile);
      const stored: StoredProfile = {
        v: VERSION,
        imagePath: product.imagePath,
        metal: profile.metal,
        metalHex: profile.metalRgb ? rgbToHex(profile.metalRgb) : null,
        colours: profile.colours.map((c) => ({ hex: rgbToHex(c.rgb), share: Math.round(c.share * 1000) / 1000 })),
        updatedAt: Date.now(),
      };
      await adminDb.collection(COLLECTION).doc(product.id).set(stored);
    } catch (err) {
      const e = err as { code?: number; message?: string };
      const reason = e.code === 404 ? "image file not found in storage" : (e.message ?? String(err));
      console.warn(`[style-match] product ${product.id}: ${reason} (${product.imagePath}) — matching on text only`);
      // Remember the failure so the next requests skip this photo.
      const stored: StoredProfile = {
        v: VERSION,
        imagePath: product.imagePath,
        metal: null,
        metalHex: null,
        colours: [],
        updatedAt: Date.now(),
        failed: reason,
      };
      await adminDb.collection(COLLECTION).doc(product.id).set(stored).catch(() => {});
    }
  });

  return result;
}
