"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { styleMatchAction, type StyleMatchItem } from "@/app/actions/styleMatch";
import { ProductCard } from "@/components/category/CategoryProductGrid";
import { classifyColour, FAMILY_RULES, intensityOf, rgbToHex, shadeName, toneOf, type RGB } from "@/lib/styleMatch";
import { colourAt, extractPalette, readPixels, type PaletteColour, type Pixels } from "@/lib/styleMatchExtract";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

const STEPS = [
  "Reading your photo",
  "Finding your outfit's colours",
  "Matching metals & stones",
  "Picking your best pieces",
];
/** Picking another colour re-runs only the matching steps. */
const REFINE_FROM = 2;

const TONE_LABEL = { warm: "Warm", cool: "Cool", neutral: "Neutral" } as const;
const INTENSITY_LABEL = { pastel: "Soft", bright: "Bright", deep: "Rich", muted: "Muted" } as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Phase = "upload" | "analysing" | "done";

// Colour pins, tap-to-refine and colour swatches are hidden for now to keep the
// page simple. Set to true to bring them back.
const SHOW_COLOUR_DETAILS = false;

export default function StyleMatchClient({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [phase, setPhase] = useState<Phase>("upload");
  const [step, setStep] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [palette, setPalette] = useState<PaletteColour[]>([]);
  const [selected, setSelected] = useState<RGB | null>(null);
  const [tapped, setTapped] = useState<{ x: number; y: number } | null>(null);
  const [items, setItems] = useState<StyleMatchItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [dragging, setDragging] = useState(false);

  const pixelsRef = useRef<Pixels | null>(null);
  const requestRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  const analyse = useCallback(async (primary: RGB, colours: PaletteColour[], full: boolean) => {
    const id = ++requestRef.current;
    setSelected(primary);
    setError(null);
    setTypeFilter("all");
    setPhase("analysing");
    const first = full ? 0 : REFINE_FROM;
    setStep(first);

    const primaryHex = rgbToHex(primary);
    const request = styleMatchAction({
      primary: primaryHex,
      others: colours
        .filter((c) => rgbToHex(c.rgb) !== primaryHex)
        .map((c) => ({ hex: rgbToHex(c.rgb), share: Math.round(c.share * 1000) / 1000 })),
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));

    // Walk through the steps while the server ranks products.
    for (let i = first; i < STEPS.length - 1; i++) {
      await sleep(full ? 550 : 350);
      if (id !== requestRef.current) return;
      setStep(i + 1);
    }
    const res = await request;
    if (id !== requestRef.current) return;
    setStep(STEPS.length);
    await sleep(250);
    if (id !== requestRef.current) return;

    if (!res.ok) {
      setError(res.error);
      setItems([]);
    } else {
      setItems(res.items);
    }
    setPhase("done");
  }, []);

  function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Please upload a photo (JPG, PNG or WebP).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("That photo is too large — please use one under 15 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const pixels = readPixels(img);
        pixelsRef.current = pixels;
        const colours = extractPalette(pixels, { focus: "outfit" });
        setImageUrl(url);
        setPalette(colours);
        setTapped(null);
        setItems([]);
        topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (colours.length === 0) {
          setPhase("done");
          setError("We couldn't read colours from this photo. Tap on your outfit to pick its colour.");
          return;
        }
        void analyse(colours[0].rgb, colours, true);
      } catch {
        URL.revokeObjectURL(url);
        setError("We couldn't read this photo. Please try a JPG or PNG.");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("We couldn't open this photo. Please try a JPG or PNG.");
    };
    img.src = url;
  }

  function handleImageClick(e: React.MouseEvent<HTMLImageElement>) {
    if (!pixelsRef.current || phase === "analysing") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    setTapped({ x: fx, y: fy });
    void analyse(colourAt(pixelsRef.current, fx, fy), palette, false);
  }

  function reset() {
    requestRef.current++;
    setPhase("upload");
    setImageUrl(null);
    setPalette([]);
    setSelected(null);
    setTapped(null);
    setItems([]);
    setError(null);
    pixelsRef.current = null;
    if (inputRef.current) inputRef.current.value = "";
  }

  const productTypes = useMemo(
    () => [...new Set(items.map((p) => p.productType).filter(Boolean))].sort(),
    [items]
  );
  const visible = typeFilter === "all" ? items : items.filter((p) => p.productType === typeFilter);
  const [best, ...rest] = visible;

  // ─── Upload ────────────────────────────────────────────────────────────────
  if (phase === "upload") {
    return (
      <div ref={topRef} className="max-w-2xl mx-auto flex flex-col items-center text-center gap-8 pt-4 pb-8 scroll-mt-24">
        <style>{STYLES}</style>
        <div className="flex flex-col items-center gap-3">
          <span className="sm-badge inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[10px] tracking-[0.22em] uppercase text-white">
            <span className="sm-twinkle">✦</span> AI Stylist
          </span>
          <h1 className="font-heading text-cacao" style={{ fontSize: "clamp(2rem, 4.5vw, 3.1rem)", lineHeight: 1.1 }}>
            Jewellery that matches
            <br />
            <span className="sm-gradient-text">your outfit</span>
          </h1>
          <p className="text-ink/55 text-sm md:text-base max-w-md">
            Upload a photo of your outfit — we&apos;ll read its colours and pick pieces that complement it.
          </p>
        </div>

        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]); }}
          className={`group w-full flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed px-6 py-14 cursor-pointer transition-all duration-300 bg-white/80
            ${dragging ? "border-cacao bg-sand/30 scale-[1.01]" : "border-cacao/20 hover:border-cacao/50 hover:shadow-[0_18px_50px_-24px_rgba(54,21,21,0.35)]"}`}
        >
          <span className="sm-orb w-14 h-14 rounded-full flex items-center justify-center text-white text-xl transition-transform duration-300 group-hover:scale-110">
            ↑
          </span>
          <span className="font-heading text-cacao text-xl">Upload your outfit photo</span>
          <span className="text-ink/45 text-sm">Drag & drop, or tap to choose · JPG, PNG or WebP</span>
          <span className="mt-1 bg-cacao text-white text-[11px] tracking-[0.2em] uppercase px-8 py-3 rounded-full group-hover:bg-sage group-hover:text-cacao transition-colors">
            Choose photo
          </span>
          <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>

        {error && <p className="w-full text-sm text-rose bg-rose/10 px-4 py-3 rounded-xl">{error}</p>}
      </div>
    );
  }

  // ─── Analysing / results ───────────────────────────────────────────────────
  const family = selected ? classifyColour(selected) : null;
  const progress = Math.round((Math.min(step, STEPS.length) / STEPS.length) * 100);

  return (
    <div ref={topRef} className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-8 lg:gap-12 items-start pt-2 pb-8 scroll-mt-24">
      <style>{STYLES}</style>

      {/* Left: photo + colour */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
        <div className="rounded-3xl overflow-hidden bg-white shadow-[0_20px_50px_-30px_rgba(54,21,21,0.45)] flex justify-center">
          {/* The frame hugs the image, so taps and pins map 1:1 to pixels. */}
          <div className="relative inline-block max-w-full">
            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL
              <img
                src={imageUrl}
                alt="Your outfit"
                onClick={SHOW_COLOUR_DETAILS ? handleImageClick : undefined}
                className={`block w-auto h-auto max-w-full max-h-[320px] lg:max-h-[420px] select-none ${SHOW_COLOUR_DETAILS && phase === "done" ? "cursor-crosshair" : ""}`}
                draggable={false}
              />
            )}
            {phase === "analysing" && <div className="sm-beam absolute inset-x-0 h-20 pointer-events-none" />}
            {SHOW_COLOUR_DETAILS && phase === "done" && !tapped &&
              palette.slice(0, 3).map((c, i) => (
                <span
                  key={i}
                  className="sm-pin absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white pointer-events-none"
                  style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, backgroundColor: rgbToHex(c.rgb), animationDelay: `${i * 120}ms` }}
                />
              ))}
            {SHOW_COLOUR_DETAILS && tapped && selected && (
              <span
                className="sm-pin absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-[3px] border-white pointer-events-none"
                style={{ left: `${tapped.x * 100}%`, top: `${tapped.y * 100}%`, backgroundColor: rgbToHex(selected) }}
              />
            )}
          </div>
        </div>

        {phase === "analysing" ? (
          <div className="flex flex-col gap-2 px-1">
            <p className="text-sm text-cacao flex items-center gap-2">
              <span className="sm-spinner w-3.5 h-3.5 rounded-full shrink-0" />
              {STEPS[Math.min(step, STEPS.length - 1)]}…
            </p>
            <div className="h-1 rounded-full bg-sand/60 overflow-hidden">
              <div className="sm-progress h-full rounded-full transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          selected && family && (
            <div className="sm-rise bg-white rounded-3xl p-5 flex flex-col gap-4 shadow-[0_20px_50px_-30px_rgba(54,21,21,0.35)]">
              {SHOW_COLOUR_DETAILS ? (
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-full border border-ink/10 shrink-0" style={{ backgroundColor: rgbToHex(selected) }} />
                <div className="min-w-0">
                  <p className="font-heading text-cacao text-lg leading-tight">{shadeName(selected)}</p>
                  <p className="text-xs text-ink/45 mt-0.5">
                    {TONE_LABEL[toneOf(selected)]} tone · {INTENSITY_LABEL[intensityOf(selected)]}
                  </p>
                </div>
              </div>
              ) : (
                <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[#C9A24B]">✦ Stylist tip</p>
              )}

              {SHOW_COLOUR_DETAILS && palette.length > 1 && (
                <div className="flex items-center gap-2">
                  {palette.map((c, i) => {
                    const hex = rgbToHex(c.rgb);
                    const active = hex === rgbToHex(selected);
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => { setTapped(null); void analyse(c.rgb, palette, false); }}
                        title={shadeName(c.rgb, { accent: i > 0 })}
                        aria-label={`Match ${shadeName(c.rgb, { accent: i > 0 })}`}
                        className={`w-7 h-7 rounded-full border transition-transform hover:scale-110 ${
                          active ? "ring-2 ring-cacao ring-offset-2 border-transparent" : "border-ink/15"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              )}

              <p className="text-sm text-ink/60 leading-relaxed">{FAMILY_RULES[family].tip}</p>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-ink/5">
                <p className="text-[14px] text-ink/40">{SHOW_COLOUR_DETAILS ? "Tap a colour or your outfit to refine" : "Try another outfit"}</p>
                <button type="button" onClick={reset} className="text-xs text-cacao underline underline-offset-4 hover:text-sage shrink-0">
                  New photo
                </button>
              </div>
            </div>
          )
        )}
      </aside>

      {/* Right: matches */}
      <section className="flex flex-col gap-8 min-w-0">
        {error && <p className="text-sm text-rose bg-rose/10 px-4 py-3 rounded-xl">{error}</p>}

        {phase === "analysing" ? (
          <ResultsSkeleton />
        ) : items.length === 0 ? (
          !error && (
            <div className="bg-white rounded-3xl px-6 py-14 text-center">
              <p className="font-heading text-cacao text-lg">No close matches yet</p>
              <p className="text-ink/50 text-sm mt-1">Try another colour from your outfit, or browse the full collection.</p>
            </div>
          )
        ) : (
          <>
            <div className="flex flex-col gap-4">
              <div>
                <p className="text-[10px] tracking-[0.22em] uppercase text-ink/40">✦ Styled for you</p>
                <h2 className="font-heading text-cacao text-2xl mt-1">Your matches</h2>
              </div>
              {productTypes.length > 1 && (
                <div className="flex flex-wrap gap-1.5 -mt-1">
                  {["all", ...productTypes].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`text-xs px-3.5 py-1.5 rounded-full transition-colors ${
                        typeFilter === t ? "bg-cacao text-white" : "bg-white text-ink/60 hover:text-cacao"
                      }`}
                    >
                      {t === "all" ? "All" : t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {best && <BestMatch item={best} />}

            {rest.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-5 gap-y-10">
                {rest.map((p, i) => (
                  <div key={p.id} className="sm-rise relative" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className={`absolute ${p.inStock ? "top-3" : "top-11"} left-3 z-20 text-[10px] font-numeric px-2 py-0.5 rounded-full bg-white/90 text-cacao shadow-sm pointer-events-none`}>
                      {p.percent}% match
                    </span>
                    <ProductCard product={p} isLoggedIn={isLoggedIn} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function BestMatch({ item }: { item: StyleMatchItem }) {
  return (
    <div className="sm-rise bg-white rounded-3xl overflow-hidden grid grid-cols-1 sm:grid-cols-[260px_1fr] shadow-[0_24px_60px_-32px_rgba(54,21,21,0.45)]">
      <Link href={`/product/${item.id}`} className="relative block aspect-square sm:aspect-auto sm:min-h-[300px] bg-sand/20 overflow-hidden">
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
          <img src={item.image} alt={item.name} className="absolute inset-0 w-full h-full object-cover hover:scale-105 transition-transform duration-700" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-ink/20 text-xs uppercase tracking-[0.2em]">No image</div>
        )}
      </Link>
      <div className="p-6 md:p-8 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <span className="sm-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] tracking-[0.2em] uppercase text-white">
            ✦ Best match
          </span>
          <span className="font-numeric text-sm text-cacao">{item.percent}% match</span>
        </div>
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-ink/40">{item.designer}</p>
          <Link href={`/product/${item.id}`} className="font-heading text-cacao text-2xl leading-snug hover:text-sage transition-colors">
            {item.name}
          </Link>
          <p className="mt-1 flex items-center gap-2">
            <span className="text-cacao font-numeric">₹ {item.price.toLocaleString("en-IN")}</span>
            {item.originalPrice && (
              <span className="text-sm text-ink/30 line-through font-numeric">₹ {item.originalPrice.toLocaleString("en-IN")}</span>
            )}
          </p>
        </div>
        {item.reasons.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {item.reasons.map((r) => (
              <li key={r} className="text-sm text-ink/65 flex gap-2">
                <span className="text-sage">✓</span>
                {r}
              </li>
            ))}
          </ul>
        )}
        <Link
          href={`/product/${item.id}`}
          className="mt-auto self-start bg-cacao text-white text-[11px] tracking-[0.2em] uppercase px-7 py-3 rounded-full hover:bg-sage hover:text-cacao transition-colors"
        >
          View piece
        </Link>
      </div>
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="h-8 w-40 rounded-full sm-shimmer" />
      <div className="rounded-3xl h-60 sm-shimmer" />
      <div className="grid grid-cols-2 md:grid-cols-3 gap-x-5 gap-y-10">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i}>
            <div className="aspect-[3/4] rounded-xl sm-shimmer" />
            <div className="h-3 sm-shimmer mt-4 w-1/3 rounded" />
            <div className="h-4 sm-shimmer mt-2 w-2/3 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

const STYLES = `
.sm-badge { background: linear-gradient(110deg, #361515 0%, #8a5a2b 45%, #C9A24B 60%, #361515 100%); background-size: 220% 100%; animation: sm-sheen 5s linear infinite; }
.sm-gradient-text { background: linear-gradient(100deg, #8a5a2b, #C9A24B 50%, #6f8a69); -webkit-background-clip: text; background-clip: text; color: transparent; }
.sm-twinkle { display: inline-block; animation: sm-twinkle 2.4s ease-in-out infinite; }
.sm-orb { background: radial-gradient(circle at 30% 30%, #e7c97a, #b07a2c 50%, #361515); box-shadow: 0 10px 28px -10px rgba(176,122,44,.7); }
.sm-progress { background: linear-gradient(90deg, #C9A24B, #8FA58A); }
.sm-spinner { border: 2px solid rgba(54,21,21,.15); border-top-color: #C9A24B; animation: sm-rotate .8s linear infinite; }
.sm-beam { top: -5rem; background: linear-gradient(180deg, transparent, rgba(255,236,190,.55) 50%, transparent); box-shadow: 0 0 36px rgba(201,162,75,.35); animation: sm-scan 1.8s ease-in-out infinite; }
.sm-pin { box-shadow: 0 0 0 1px rgba(0,0,0,.3), 0 4px 10px rgba(0,0,0,.25); animation: sm-pop .45s cubic-bezier(.2,1.4,.4,1) both; }
.sm-rise { animation: sm-rise .5s ease-out both; }
.sm-shimmer { background: linear-gradient(90deg, rgba(232,223,210,.45) 25%, rgba(248,244,238,.95) 50%, rgba(232,223,210,.45) 75%); background-size: 200% 100%; animation: sm-sheen 1.4s linear infinite; }
@keyframes sm-sheen { from { background-position: 200% 0; } to { background-position: -20% 0; } }
@keyframes sm-twinkle { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.25); opacity: .7; } }
@keyframes sm-scan { from { top: -5rem; } to { top: 100%; } }
@keyframes sm-pop { from { transform: scale(0); } to { transform: scale(1); } }
@keyframes sm-rotate { to { transform: rotate(360deg); } }
@keyframes sm-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .sm-badge, .sm-twinkle, .sm-beam, .sm-pin, .sm-spinner, .sm-rise, .sm-shimmer { animation: none !important; }
}
`;
