"use client";

import { useState } from "react";

/** Below this length the text already fits in ~2 lines — no need for a toggle. */
const PREVIEW_THRESHOLD = 160;

export default function ExpandableDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const needsToggle = text.length > PREVIEW_THRESHOLD;

  return (
    <div className="mb-4">
      <p
        className={`text-base text-ink/60 leading-relaxed ${
          !expanded && needsToggle ? "line-clamp-2" : ""
        }`}
      >
        {text}
      </p>
      {needsToggle && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 text-sm tracking-[0.08em] uppercase text-cacao underline hover:text-sage transition-colors"
        >
          {expanded ? "Read Less" : "Read More"}
        </button>
      )}
    </div>
  );
}
