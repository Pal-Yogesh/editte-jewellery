"use server";
import { adminDb } from "@/lib/firebase/admin";
import { categoryProductFromDoc } from "@/lib/products";
import type { CategoryProduct } from "@/lib/categoryProducts";
import { hexToRgb, matchProduct, readProductTraits, type RGB } from "@/lib/styleMatch";
import { getImageProfiles } from "@/lib/styleMatchProfiles";

const MAX_RESULTS = 24;
/** Categories that aren't worn as jewellery are left out of styling. */
const EXCLUDED_GROUPS = new Set(["bags"]);

export type StyleMatchItem = CategoryProduct & { percent: number; reasons: string[] };

export type StyleMatchRequest = {
  /** The outfit's main colour, e.g. "#8b1a2b". */
  primary: string;
  /** Other colours in the outfit with their share of it (0–1). */
  others?: { hex: string; share: number }[];
};

export type StyleMatchResult =
  | { ok: true; items: StyleMatchItem[]; scanned: number }
  | { ok: false; error: string };

/**
 * Ranks approved, visible jewellery for an outfit. Only colours are sent
 * here — never the customer's photo.
 */
export async function styleMatchAction(req: StyleMatchRequest): Promise<StyleMatchResult> {
  const primary = typeof req?.primary === "string" ? hexToRgb(req.primary) : null;
  if (!primary) return { ok: false, error: "Invalid colour." };
  const others = (Array.isArray(req.others) ? req.others : [])
    .slice(0, 5)
    .map((o) => ({ rgb: typeof o?.hex === "string" ? hexToRgb(o.hex) : null, share: Number(o?.share) }))
    .filter((o): o is { rgb: RGB; share: number } => !!o.rgb && Number.isFinite(o.share) && o.share >= 0 && o.share <= 1);

  try {
    const snap = await adminDb.collection("products").where("status", "==", "approved").get();
    const docs = snap.docs.filter((doc) => {
      const d = doc.data();
      return d.visibleOnSite !== false && !EXCLUDED_GROUPS.has(String(d.categoryGroup ?? "").toLowerCase());
    });

    const firstImage = (d: FirebaseFirestore.DocumentData): string => {
      const media: { path?: string; kind?: string }[] = Array.isArray(d.media) ? d.media : [];
      return media.find((m) => (m.kind ?? "image") === "image")?.path ?? "";
    };
    const profiles = await getImageProfiles(docs.map((doc) => ({ id: doc.id, imagePath: firstImage(doc.data()) })));

    const ranked = docs
      .map((doc) => {
        const d = doc.data();
        const title = String(d.title ?? "");
        const match = matchProduct(
          { primary, others },
          {
            traits: readProductTraits({
              metal: d.metal as string | undefined,
              colours: Array.isArray(d.colors) ? (d.colors as string[]) : [],
              title,
              description: d.description as string | undefined,
            }),
            image: profiles.get(doc.id) ?? null,
            productType: String(d.productType ?? ""),
            title,
          }
        );
        return { doc, match, inStock: Number(d.quantity ?? 0) > 0 };
      })
      // In-stock first, then best match.
      .sort((a, b) => Number(b.inStock) - Number(a.inStock) || b.match.score - a.match.score)
      .slice(0, MAX_RESULTS);

    const items = await Promise.all(
      ranked.map(async (r) => ({
        ...(await categoryProductFromDoc(r.doc)),
        percent: r.match.percent,
        reasons: r.match.reasons,
      }))
    );

    return { ok: true, items, scanned: docs.length };
  } catch (err) {
    console.error("Style match failed:", err);
    return { ok: false, error: "Something went wrong finding matches. Please try again." };
  }
}
