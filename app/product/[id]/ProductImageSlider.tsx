"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

interface ImageItem {
  id: string;
  url: string;
}

interface Props {
  images: ImageItem[];
  alt: string;
  discountPercent?: number;
  /** Time each image stays on screen before auto-advancing, in ms. */
  intervalMs?: number;
}

export default function ProductImageSlider({
  images,
  alt,
  discountPercent = 0,
  intervalMs = 4000,
}: Props) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const count = images.length;

  const goTo = useCallback(
    (i: number) => {
      if (count === 0) return;
      setIndex(((i % count) + count) % count); // wrap both directions
    },
    [count]
  );

  const next = useCallback(() => goTo(index + 1), [goTo, index]);
  const prev = useCallback(() => goTo(index - 1), [goTo, index]);

  // Autoplay — advances automatically at a fixed interval.
  // Pauses while the user is hovering (desktop) or has just interacted manually,
  // and whenever there's only one image (nothing to cycle through).
  useEffect(() => {
    if (count <= 1 || paused) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, intervalMs);
    return () => clearInterval(id);
  }, [count, paused, intervalMs, index]);

  // Manual navigation briefly pauses autoplay so the slide the user picked
  // doesn't get yanked away immediately.
  function handleManualNav(action: () => void) {
    action();
    setPaused(true);
    window.setTimeout(() => setPaused(false), intervalMs);
  }

  // Touch swipe support for mobile.
  function onTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    const SWIPE_THRESHOLD = 40;
    if (delta > SWIPE_THRESHOLD) handleManualNav(prev);
    else if (delta < -SWIPE_THRESHOLD) handleManualNav(next);
    touchStartX.current = null;
  }

  if (count === 0) {
    return (
      <div className="relative w-full aspect-square overflow-hidden bg-sand/20 mb-3">
        <div className="w-full h-full flex items-center justify-center text-ink/25 text-xs tracking-[0.2em] uppercase">
          No image available
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Main image */}
      <div
        className="relative w-full aspect-square overflow-hidden bg-sand/20 mb-3 select-none"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <AnimatePresence initial={false} mode="wait">
          <motion.img
            key={images[index].id}
            src={images[index].url}
            alt={alt}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: "easeInOut" }}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </AnimatePresence>

        {discountPercent > 0 && (
          <span className="absolute top-4 left-4 z-10 bg-sage text-cacao text-[10px] tracking-[0.18em] uppercase px-3 py-1 font-medium">
            {discountPercent}% off
          </span>
        )}

        {/* Prev / Next arrows — always available, desktop and mobile */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => handleManualNav(prev)}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-salt/80 text-cacao hover:bg-salt transition-colors"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => handleManualNav(next)}
              aria-label="Next image"
              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-salt/80 text-cacao hover:bg-salt transition-colors"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>

            {/* Dots */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => handleManualNav(() => goTo(i))}
                  aria-label={`Go to image ${i + 1}`}
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: i === index ? "18px" : "6px",
                    background: i === index ? "#361515" : "rgba(54,21,21,0.3)",
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Thumbnails — stay in sync with the slider */}
      {count > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-2 hide-scrollbar">
          {images.map((img, i) => (
            <button
              key={img.id}
              onClick={() => handleManualNav(() => goTo(i))}
              aria-label={`View image ${i + 1}`}
              className={`relative w-20 h-20 shrink-0 overflow-hidden bg-sand/20 transition-all duration-200 ${
                index === i
                  ? "ring-1 ring-cacao ring-offset-2 ring-offset-salt"
                  : "opacity-60 hover:opacity-100"
              }`}
            >
              <img src={img.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
