/**
 * Style Match — colour science + styling rules shared by the browser (colour
 * extraction) and the server (product scoring). No server-only imports here.
 *
 * Flow: the browser finds the outfit colour in the uploaded photo → we name it
 * as a colour family (e.g. "maroon") → each family has stylist rules (which
 * metals, stones and colours pair with it) → products are scored against those
 * rules using their metal, colours, title and description.
 */

export type RGB = { r: number; g: number; b: number };
export type Lab = { L: number; a: number; b: number };

// ─── Colour maths ────────────────────────────────────────────────────────────

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbToLab({ r, g, b }: RGB): Lab {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  // sRGB → XYZ (D65), normalised by the reference white.
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** Perceptual distance between two colours (CIE76). ~10 = clearly different. */
export function deltaE(p: Lab, q: Lab): number {
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
}

export function rgbToHsl({ r, g, b }: RGB): { h: number; s: number; l: number } {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === R) h = (G - B) / d + (G < B ? 6 : 0);
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// ─── Outfit colour families ──────────────────────────────────────────────────

export type FamilyId =
  | "black" | "white" | "grey" | "beige" | "brown"
  | "red" | "maroon" | "pink" | "orange" | "yellow"
  | "green" | "teal" | "blue" | "navy" | "purple" | "lavender";

/** Product-side vocabulary (metals, stones/finishes, colours). */
export type MetalTag = "gold" | "antique_gold" | "rose_gold" | "silver" | "oxidised";
export type AccentTag =
  | "pearl" | "diamond" | "kundan" | "polki" | "meenakari"
  | "emerald" | "ruby" | "sapphire" | "amethyst" | "turquoise" | "coral" | "onyx";
export type ColourTag =
  | "red" | "pink" | "orange" | "yellow" | "green" | "blue"
  | "purple" | "white" | "black" | "multi";

type Rule = {
  label: string;
  metals: Partial<Record<MetalTag, number>>; // 1–3
  accents: Partial<Record<AccentTag, number>>; // 1–3
  colours: Partial<Record<ColourTag, number>>; // 1–3
  tip: string;
};

export const FAMILY_RULES: Record<FamilyId, Rule> = {
  red: {
    label: "Red",
    metals: { gold: 3, antique_gold: 3, rose_gold: 1, silver: 1 },
    accents: { kundan: 3, polki: 3, emerald: 3, pearl: 2, diamond: 2, ruby: 1 },
    colours: { green: 3, white: 2, red: 1, multi: 1 },
    tip: "Gold and emerald-green accents make a red outfit glow.",
  },
  maroon: {
    label: "Maroon",
    metals: { antique_gold: 3, gold: 3, rose_gold: 1 },
    accents: { kundan: 3, polki: 3, pearl: 2, emerald: 2, ruby: 2, diamond: 1 },
    colours: { green: 2, white: 2, red: 1, multi: 1 },
    tip: "Rich antique gold, polki and pearls suit deep maroon.",
  },
  pink: {
    label: "Pink",
    metals: { rose_gold: 3, silver: 2, gold: 2 },
    accents: { pearl: 3, diamond: 3, emerald: 1, kundan: 1 },
    colours: { pink: 2, white: 3, green: 1 },
    tip: "Rose gold, pearls and diamonds keep pink soft and elegant.",
  },
  orange: {
    label: "Orange",
    metals: { gold: 3, antique_gold: 2, rose_gold: 1 },
    accents: { turquoise: 3, pearl: 2, emerald: 2, kundan: 2, coral: 1 },
    colours: { green: 2, blue: 2, white: 2 },
    tip: "Gold with turquoise or green stones balances warm orange.",
  },
  yellow: {
    label: "Yellow",
    metals: { gold: 3, antique_gold: 2, silver: 1 },
    accents: { kundan: 3, emerald: 3, ruby: 2, pearl: 2, meenakari: 2 },
    colours: { green: 3, red: 2, pink: 2, multi: 2 },
    tip: "Kundan and emerald or ruby stones pop against yellow.",
  },
  green: {
    label: "Green",
    metals: { gold: 3, antique_gold: 3, rose_gold: 1 },
    accents: { ruby: 3, pearl: 3, kundan: 2, polki: 2, emerald: 2 },
    colours: { red: 3, pink: 2, white: 2, green: 1 },
    tip: "Gold with ruby-red or pearl accents complements green.",
  },
  teal: {
    label: "Teal",
    metals: { gold: 2, silver: 2, rose_gold: 2 },
    accents: { pearl: 3, diamond: 2, coral: 2, ruby: 1, turquoise: 1 },
    colours: { white: 2, pink: 2, orange: 2 },
    tip: "Pearls and a touch of coral or pink lift teal.",
  },
  blue: {
    label: "Blue",
    metals: { silver: 3, gold: 2, rose_gold: 1 },
    accents: { diamond: 3, pearl: 3, sapphire: 2 },
    colours: { white: 3, blue: 2 },
    tip: "Silver-tone metals with diamonds or pearls suit blue.",
  },
  navy: {
    label: "Navy",
    metals: { silver: 3, gold: 3 },
    accents: { diamond: 3, pearl: 3, ruby: 2, sapphire: 2 },
    colours: { white: 3, red: 2 },
    tip: "Navy works with both silver and gold — diamonds and pearls shine on it.",
  },
  purple: {
    label: "Purple",
    metals: { gold: 2, silver: 2, rose_gold: 2 },
    accents: { amethyst: 3, pearl: 3, diamond: 2, emerald: 2 },
    colours: { purple: 2, green: 2, white: 2 },
    tip: "Pearls, amethyst or green stones flatter purple.",
  },
  lavender: {
    label: "Lavender",
    metals: { silver: 3, rose_gold: 3, gold: 1 },
    accents: { pearl: 3, diamond: 3, amethyst: 2 },
    colours: { white: 3, pink: 2, purple: 2 },
    tip: "Delicate silver or rose gold with pearls suits pastel lavender.",
  },
  black: {
    label: "Black",
    metals: { silver: 3, gold: 3, oxidised: 2 },
    accents: { diamond: 3, ruby: 2, emerald: 2, pearl: 2, kundan: 1 },
    colours: { red: 2, white: 2, green: 1, multi: 2 },
    tip: "Black takes any metal — go bold with diamonds or coloured stones.",
  },
  white: {
    label: "White / Ivory",
    metals: { gold: 3, rose_gold: 2, silver: 2, antique_gold: 2 },
    accents: { pearl: 3, kundan: 3, polki: 2, emerald: 2, ruby: 2, meenakari: 2 },
    colours: { multi: 3, green: 2, red: 2, pink: 1 },
    tip: "White is a blank canvas — gold, pearls or colourful stones all work.",
  },
  grey: {
    label: "Grey",
    metals: { silver: 3, oxidised: 2, rose_gold: 2 },
    accents: { diamond: 3, pearl: 2, sapphire: 1 },
    colours: { white: 2, pink: 2, blue: 1 },
    tip: "Silver-tone metals and diamonds keep grey sleek.",
  },
  beige: {
    label: "Beige / Nude",
    metals: { rose_gold: 3, gold: 3 },
    accents: { pearl: 3, diamond: 2, kundan: 2, polki: 1 },
    colours: { white: 2, pink: 2, green: 1 },
    tip: "Rose gold and pearls give nude tones a soft glow.",
  },
  brown: {
    label: "Brown",
    metals: { gold: 3, antique_gold: 3, oxidised: 2 },
    accents: { turquoise: 3, coral: 2, pearl: 2, onyx: 1 },
    colours: { green: 2, blue: 2, white: 1 },
    tip: "Antique gold with turquoise or coral warms up brown.",
  },
};

/** Names an outfit colour as one of the families above. */
export function classifyColour(rgb: RGB): FamilyId {
  const { h, s, l } = rgbToHsl(rgb);
  const warm = h < 70 || h >= 345;

  if (l < 14) return "black";
  // Almost colourless and very light → white (HSL saturation is unreliable
  // this close to white, so use Lab chroma).
  const lab = rgbToLab(rgb);
  if (lab.L > 86 && Math.hypot(lab.a, lab.b) < 8) return "white";
  if (s < 12) return l > 80 ? "white" : l < 22 ? "black" : "grey";
  // Near-white: ivory / off-white / cream read as white.
  if (l > 94 && (s < 30 || warm)) return "white";

  // Warm, light and not too vivid → beige / nude / cream / tan.
  if (h >= 15 && h < 70 && l > 68 && s < 70) return "beige";
  // Warm and dark → brown / chocolate.
  if (h >= 15 && h < 50 && (l < 30 || (l < 40 && s < 75))) return "brown";
  if (h >= 20 && h < 45 && s < 40) return l > 55 ? "beige" : "brown";
  if (s < 20) return l > 70 ? "beige" : "grey";

  if (h >= 345 || h < 15) {
    if (l > 70) return "pink";
    return l < 32 ? "maroon" : "red";
  }
  if (h < 40) return "orange";
  if (h < 68) return l < 35 && h >= 55 ? "green" : "yellow"; // dark mustard stays yellow; olive → green
  if (h < 165) return "green";
  if (h < 195) return "teal";
  if (h < 250) {
    if (h >= 220 && l > 85) return "lavender";
    return l < 30 ? "navy" : "blue";
  }
  if (h < 290) return l > 68 ? "lavender" : "purple";
  // 290–345: magenta / fuchsia / plum
  if (l < 30) return "maroon";
  return l > 60 || s > 50 ? "pink" : "purple";
}

// ─── Reading a product's attributes from vendor free text ───────────────────

const METAL_WORDS: [RegExp, MetalTag][] = [
  [/rose\s*gold/, "rose_gold"],
  [/oxidi[sz]ed|german\s*silver|antique\s*silver/, "oxidised"],
  [/antique(\s*gold)?|temple|matte\s*gold|kemp/, "antique_gold"],
  [/white\s*gold|platinum|rhodium|sterling|silver|\b925\b|stainless/, "silver"],
  [/gold|\b(18|22|24)\s*k(t|arat)?\b|brass|copper/, "gold"],
];

const ACCENT_WORDS: [RegExp, AccentTag][] = [
  [/pearl|moti/, "pearl"],
  [/diamond|\bcz\b|zircon|american\s*diamond|\bad\b|moissanite|crystal|solitaire/, "diamond"],
  [/kundan/, "kundan"],
  [/polki|jadau/, "polki"],
  [/meenakari|minakari|enamel/, "meenakari"],
  [/emerald|panna/, "emerald"],
  [/ruby|manik/, "ruby"],
  [/sapphire|neelam/, "sapphire"],
  [/amethyst/, "amethyst"],
  [/turquoise|firoza/, "turquoise"],
  [/coral|moonga/, "coral"],
  [/onyx/, "onyx"],
];

const COLOUR_WORDS: [RegExp, ColourTag][] = [
  [/multi|rainbow|colou?rful/, "multi"],
  [/red|ruby|maroon|crimson|wine|burgundy/, "red"],
  [/pink|blush|magenta|fuchsia/, "pink"],
  [/orange|coral|peach|rust/, "orange"],
  [/yellow|mustard|citrine/, "yellow"],
  [/green|emerald|mint|olive|jade/, "green"],
  [/blue|navy|sapphire|turquoise|teal|aqua/, "blue"],
  [/purple|violet|lavender|amethyst|lilac/, "purple"],
  [/white|pearl|ivory|cream/, "white"],
  [/black|onyx/, "black"],
];

export type ProductTraits = {
  metals: Set<MetalTag>;
  accents: Set<AccentTag>;
  colours: Set<ColourTag>;
};

export function readProductTraits(fields: {
  metal?: string;
  colours?: string[];
  title?: string;
  description?: string;
}): ProductTraits {
  const metalText = (fields.metal ?? "").toLowerCase();
  const colourText = (fields.colours ?? []).join(" ").toLowerCase();
  const titleText = (fields.title ?? "").toLowerCase();
  const nameText = `${titleText} ${(fields.description ?? "").toLowerCase()}`;
  const all = `${metalText} ${colourText} ${nameText}`;

  const metals = new Set<MetalTag>();
  // Metal field + title together (the title is often more specific: metal
  // "Gold", title "Rose Gold Solitaire"); then the colours, then description.
  for (const text of [`${metalText} ${titleText}`, colourText, nameText]) {
    // Remove each matched phrase so "rose gold" / "white gold" / "antique
    // gold" aren't counted again as plain yellow gold.
    let rest = text;
    for (const [re, tag] of METAL_WORDS) {
      if (!re.test(rest)) continue;
      metals.add(tag);
      rest = rest.replace(new RegExp(re.source, "g"), " ");
    }
    if (metals.size) break;
  }
  // "Rose" / "white" typed as the colour of a gold piece means the metal tone.
  if (metals.has("gold") && /\brose\b/.test(colourText)) {
    metals.delete("gold");
    metals.add("rose_gold");
  }
  if (metals.has("gold") && /white\s*gold/.test(`${colourText} ${nameText}`)) {
    metals.delete("gold");
    metals.add("silver");
  }
  // Specific golds win over the generic one.
  if (metals.has("gold") && (metals.has("rose_gold") || metals.has("antique_gold"))) metals.delete("gold");

  const accents = new Set<AccentTag>();
  for (const [re, tag] of ACCENT_WORDS) if (re.test(all)) accents.add(tag);

  const colours = new Set<ColourTag>();
  for (const [re, tag] of COLOUR_WORDS) if (re.test(`${colourText} ${nameText}`)) colours.add(tag);
  if (colours.size >= 3) colours.add("multi");

  return { metals, accents, colours };
}

const METAL_LABEL: Record<MetalTag, string> = {
  gold: "Gold",
  antique_gold: "Antique gold",
  rose_gold: "Rose gold",
  silver: "Silver-tone",
  oxidised: "Oxidised silver",
};

const ACCENT_LABEL: Record<AccentTag, string> = {
  pearl: "pearls",
  diamond: "diamonds / sparkle",
  kundan: "kundan",
  polki: "polki",
  meenakari: "meenakari",
  emerald: "emerald",
  ruby: "ruby",
  sapphire: "sapphire",
  amethyst: "amethyst",
  turquoise: "turquoise",
  coral: "coral",
  onyx: "onyx",
};

// ─── Shade analysis (exact colour, not just the family) ─────────────────────

export type LCh = { L: number; C: number; h: number };

export function labToLch({ L, a, b }: Lab): LCh {
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

function hueDiff(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

export type Tone = "warm" | "cool" | "neutral";
export type Intensity = "pastel" | "bright" | "deep" | "muted";

/** −1 (cool) … +1 (warm). Muted colours sit near 0. */
export function warmthOf(rgb: RGB): number {
  const { C, h } = labToLch(rgbToLab(rgb));
  if (C < 8) return 0;
  return Math.cos(((h - 60) * Math.PI) / 180) * Math.min(1, C / 30);
}

export function toneOf(rgb: RGB): Tone {
  const w = warmthOf(rgb);
  return w > 0.25 ? "warm" : w < -0.25 ? "cool" : "neutral";
}

export function intensityOf(rgb: RGB): Intensity {
  const { L, C } = labToLch(rgbToLab(rgb));
  if (L < 40) return "deep";
  if (L > 72 && C < 45) return "pastel";
  if (C > 55) return "bright";
  return "muted";
}

const NEUTRAL_FAMILIES: FamilyId[] = ["black", "white", "grey", "beige", "brown"];

/** True for metallic-gold fabric colours (zari, gota, gold borders). */
export function isGoldTone(rgb: RGB): boolean {
  const { L, C, h } = labToLch(rgbToLab(rgb));
  return h >= 70 && h < 100 && C >= 30 && C <= 65 && L >= 45 && L <= 85;
}

/**
 * Human shade name, e.g. "Deep Maroon", "Pastel Pink", "Mustard". Accent
 * colours (borders, embroidery) in a metallic gold tone are named "Gold";
 * a main fabric of that tone stays "Mustard"/"Yellow".
 */
export function shadeName(rgb: RGB, { accent = false }: { accent?: boolean } = {}): string {
  if (accent && isGoldTone(rgb)) return "Gold";
  const family = classifyColour(rgb);
  if (family === "yellow" && rgbToHsl(rgb).l < 50) return "Mustard";
  const label = FAMILY_RULES[family].label.split(" / ")[0];
  if (NEUTRAL_FAMILIES.includes(family)) return label;
  const prefix = { pastel: "Pastel", bright: "Bright", deep: "Deep", muted: "Muted" }[intensityOf(rgb)];
  if ((family === "navy" || family === "maroon") && prefix === "Deep") return label;
  if (family === "lavender" && prefix === "Pastel") return label;
  return `${prefix} ${label}`;
}

/** Best metals for a family, strongest first (for the UI). */
export function recommendedMetals(family: FamilyId): string[] {
  return (Object.entries(FAMILY_RULES[family].metals) as [MetalTag, number][])
    .filter(([, s]) => s >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => METAL_LABEL[m]);
}

// ─── Product photo analysis ──────────────────────────────────────────────────

const METAL_WARMTH: Record<MetalTag, number> = {
  gold: 1,
  antique_gold: 0.8,
  rose_gold: 0.45,
  silver: -1,
  oxidised: -0.5,
};

/** What a product photo shows: its metal tone and its stone/enamel colours. */
export type ProductImageProfile = {
  metal: MetalTag | null;
  /** The metal's actual colour in the photo (pale vs rich gold, bright vs dull). */
  metalRgb?: RGB | null;
  colours: { rgb: RGB; share: number }[];
};

export function profileFromPalette(palette: { rgb: RGB; share: number }[]): ProductImageProfile {
  const metalShare: Partial<Record<MetalTag, number>> = {};
  const metalColour: Partial<Record<MetalTag, { rgb: RGB; share: number }>> = {};
  const colours: { rgb: RGB; share: number }[] = [];
  for (const c of palette) {
    const { L, C, h } = labToLch(rgbToLab(c.rgb));
    let metal: MetalTag | null = null;
    if (C >= 14 && h >= 65 && h < 105 && L >= 30) metal = L < 52 ? "antique_gold" : "gold";
    else if (C >= 10 && C < 40 && h >= 35 && h < 65 && L > 45) metal = "rose_gold";
    else if (C < 10 && L > 50) metal = "silver";
    else if (C < 10 && L >= 20) metal = "oxidised";
    if (metal) {
      metalShare[metal] = (metalShare[metal] ?? 0) + c.share;
      if (!metalColour[metal] || c.share > metalColour[metal]!.share) metalColour[metal] = c;
    }
    // Only clear, vivid stone/enamel colours. Warm browns, beiges and skin
    // (hue 40–100) are usually props, fabric or a model in lifestyle shots.
    else if (C >= 35 && c.share >= 0.1 && !(h >= 40 && h < 100)) colours.push(c);
  }
  const top = (Object.entries(metalShare) as [MetalTag, number][]).sort((a, b) => b[1] - a[1])[0];
  const metal = top && top[1] >= 0.25 ? top[0] : null;
  return { metal, metalRgb: metal ? metalColour[metal]!.rgb : null, colours };
}

// ─── Matching ────────────────────────────────────────────────────────────────

/** Representative colour for colours vendors type as words. */
const TAG_RGB: Partial<Record<ColourTag, RGB>> = {
  red: { r: 178, g: 34, b: 52 },
  pink: { r: 229, g: 143, b: 166 },
  orange: { r: 224, g: 112, b: 32 },
  yellow: { r: 225, g: 176, b: 0 },
  green: { r: 47, g: 143, b: 79 },
  blue: { r: 43, g: 76, b: 158 },
  purple: { r: 107, g: 63, b: 160 },
  white: { r: 244, g: 241, b: 234 },
  black: { r: 30, g: 30, b: 30 },
};

type Weight = "statement" | "delicate" | "medium";

function pieceWeight(productType: string, title: string): Weight {
  const t = `${productType} ${title}`.toLowerCase();
  if (/neck|choker|haar|bangle|kada|jhumk|maang|bridal|\bset\b|cuff|kundan|polki/.test(t)) return "statement";
  if (/ring|stud|chain|pendant|bracelet|nose|toe|solitaire/.test(t)) return "delicate";
  return "medium";
}

const WEIGHT_FIT: Record<Intensity, Record<Weight, number>> = {
  pastel: { delicate: 1, medium: 0.75, statement: 0.5 },
  muted: { delicate: 0.8, medium: 0.8, statement: 0.7 },
  bright: { delicate: 0.7, medium: 0.85, statement: 0.9 },
  deep: { delicate: 0.6, medium: 0.8, statement: 1 },
};

export type OutfitInput = {
  primary: RGB;
  /** Other colours in the outfit (borders, prints, embroidery). */
  others: { rgb: RGB; share: number }[];
};

export type ProductMatchInput = {
  traits: ProductTraits;
  image: ProductImageProfile | null;
  productType: string;
  title: string;
};

export type MatchResult = { percent: number; score: number; reasons: string[] };

export function matchProduct(outfit: OutfitInput, product: ProductMatchInput): MatchResult {
  const family = classifyColour(outfit.primary);
  const rule = FAMILY_RULES[family];
  const shade = shadeName(outfit.primary).toLowerCase();
  const warmth = warmthOf(outfit.primary);
  const tone = toneOf(outfit.primary);
  const intensity = intensityOf(outfit.primary);
  const outfitLch = labToLch(rgbToLab(outfit.primary));

  const reasons: { text: string; weight: number }[] = [];

  // A. Metal — stylist rule for the family + warm/cool tone of the exact shade.
  // The vendor's words win; the photo's metal tone fills in when they're silent.
  const metals = new Set(product.traits.metals);
  if (metals.size === 0 && product.image?.metal) metals.add(product.image.metal);
  // The photo's measured metal colour refines the tone (rich vs pale gold),
  // when the photo shows the same metal family the vendor named.
  const sameFamily = (a: MetalTag, b: MetalTag) =>
    a === b || (["gold", "antique_gold"].includes(a) && ["gold", "antique_gold"].includes(b));
  const measured = (m: MetalTag) =>
    product.image?.metal && product.image.metalRgb && sameFamily(product.image.metal, m)
      ? product.image.metalRgb
      : null;
  let metalFit = 0.35;
  let bestMetal: MetalTag | null = null;
  if (metals.size) {
    let best = -1;
    bestMetal = [...metals][0];
    let bestTone = 0;
    for (const m of metals) {
      const ruleFit = (rule.metals[m] ?? 0) / 3;
      const rgb = measured(m);
      const metalWarmth = rgb
        ? 0.6 * METAL_WARMTH[m] + 0.4 * Math.max(-1, Math.min(1, warmthOf(rgb) * 1.5))
        : METAL_WARMTH[m];
      const toneFit = tone === "neutral" ? 0.7 : 0.5 + 0.5 * warmth * metalWarmth;
      const fit = 0.65 * ruleFit + 0.35 * toneFit;
      if (fit > best) {
        best = fit;
        bestMetal = m;
        bestTone = toneFit;
      }
    }
    metalFit = best;
    const metal = METAL_LABEL[bestMetal!];
    if (bestTone >= 0.8 && tone === "warm") reasons.push({ text: `${metal} warms up your ${shade}`, weight: 0.38 * metalFit });
    else if (bestTone >= 0.8 && tone === "cool") reasons.push({ text: `${metal} keeps your ${shade} crisp and cool`, weight: 0.38 * metalFit });
    else if ((rule.metals[bestMetal!] ?? 0) >= 2) reasons.push({ text: `${metal} is a classic pairing with ${shade}`, weight: 0.38 * metalFit });
  }

  // B. Stones / finishes named by the vendor.
  const accentHits = [...product.traits.accents]
    .map((a) => ({ a, s: rule.accents[a] ?? 0 }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s);
  const accentFit = Math.min(1, accentHits.slice(0, 2).reduce((sum, x) => sum + x.s, 0) / 5);
  if (accentHits[0]) {
    const name = ACCENT_LABEL[accentHits[0].a];
    reasons.push({ text: `${name.charAt(0).toUpperCase()}${name.slice(1)} suit ${shade}`, weight: 0.15 * accentFit });
  }

  // C. Colour harmony between the product's colours and every outfit colour.
  const productColours: RGB[] = [
    ...(product.image?.colours.map((c) => c.rgb) ?? []),
    ...[...product.traits.colours].map((t) => TAG_RGB[t]).filter((c): c is RGB => !!c),
  ];
  let harmony: number | null = null;
  let harmonyText = "";
  for (const c of productColours) {
    const lab = rgbToLab(c);
    const lch = labToLch(lab);
    let fit: number;
    let text = "";
    const echo = outfit.others.find((o) => o.share >= 0.08 && deltaE(rgbToLab(o.rgb), lab) < 20);
    if (echo) {
      fit = 1;
      text = `Picks up the ${shadeName(echo.rgb, { accent: true }).toLowerCase()} in your outfit`;
    } else if (lch.C < 12) {
      fit = 0.55;
    } else if (outfitLch.C < 10) {
      fit = 0.8;
      text = `A pop of ${shadeName(c).toLowerCase()} lifts a ${shade} outfit`;
    } else {
      const d = hueDiff(outfitLch.h, lch.h);
      if (d <= 20) {
        fit = 0.8;
        text = `Tone-on-tone with your ${shade}`;
      } else if (d >= 140) {
        fit = 0.95;
        text = `${shadeName(c)} tones contrast beautifully with ${shade}`;
      } else if (d >= 100) {
        fit = 0.7;
      } else {
        fit = d <= 45 ? 0.55 : 0.5;
      }
    }
    if (harmony === null || fit > harmony) {
      harmony = fit;
      harmonyText = text;
    }
  }
  if (harmony !== null && harmonyText) reasons.push({ text: harmonyText, weight: 0.22 * harmony });

  // Zari / gold border in the outfit → gold jewellery ties the look together.
  const zari = outfit.others.find((o) => o.share >= 0.05 && isGoldTone(o.rgb));
  if (zari && bestMetal && sameFamily(bestMetal, "gold")) {
    harmony = 1;
    reasons.push({ text: "Matches the gold zari / border in your outfit", weight: 0.3 });
  }

  // Shine contrast: a bright piece pops on deep shades; soft looks want subtle.
  let shineFit = 0.7;
  const shine = bestMetal ? measured(bestMetal) : null;
  if (shine) {
    const contrast = Math.min(1, Math.abs(outfitLch.L - rgbToLab(shine).L) / 60);
    shineFit = intensity === "pastel" ? 1 - 0.5 * contrast : 0.55 + 0.45 * contrast;
    if (contrast > 0.6 && intensity === "deep") {
      reasons.push({ text: `Its bright shine stands out against ${shade}`, weight: 0.06 * shineFit + 0.05 });
    }
  }

  // D. Text colours the stylist rule likes for this family.
  let colourRule = 0;
  for (const c of product.traits.colours) colourRule = Math.max(colourRule, (rule.colours[c] ?? 0) / 3);

  // E. Piece weight vs outfit intensity (pastel → delicate, deep → statement).
  const weight = pieceWeight(product.productType, product.title);
  const weightFit = WEIGHT_FIT[intensity][weight];
  if (weightFit >= 0.9) {
    const text =
      weight === "delicate"
        ? "A delicate piece for a soft, light look"
        : intensity === "deep"
          ? "A statement piece for a rich, deep shade"
          : "Bold enough to stand up to a bright outfit";
    reasons.push({ text, weight: 0.18 * weightFit });
  }

  const score =
    harmony === null
      ? 0.4 * metalFit + 0.18 * accentFit + 0.12 * colourRule + 0.22 * weightFit + 0.08 * shineFit
      : 0.33 * metalFit + 0.14 * accentFit + 0.22 * harmony + 0.07 * colourRule + 0.16 * weightFit + 0.08 * shineFit;

  // A metal that clashes with the shade (e.g. silver on mustard) is penalised.
  const clash = metals.size > 0 && metalFit < 0.3 ? 0.08 : 0;
  const finalScore = Math.max(0, score - clash);

  return {
    score: finalScore,
    percent: Math.min(98, Math.round(100 * (0.4 + 0.6 * finalScore))),
    reasons: reasons
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 2)
      .map((r) => r.text),
  };
}
