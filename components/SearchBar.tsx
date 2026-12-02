"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * The navbar's SEARCH control. Clicking the label reveals an inline input;
 * submitting it (Enter, or the arrow button) navigates to the search results
 * page with the query in `?q=`.
 */
export default function SearchBar() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function openSearch() {
    setOpen(true);
    // Wait for the input to mount before focusing it.
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function submit() {
    const q = query.trim();
    if (!q) return;
    router.push(`/search?q=${encodeURIComponent(q)}`);
    setOpen(false);
  }

  if (open) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-center gap-2 pb-1"
      >
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          onBlur={() => {
            if (!query.trim()) setOpen(false);
          }}
          placeholder="SEARCH"
          className="w-28 sm:w-36 bg-transparent outline-none placeholder:text-cacao/40 text-right"
        />
        <button
          type="submit"
          aria-label="Submit search"
          className="hover:opacity-60 transition-opacity shrink-0"
        >
          →
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={openSearch}
      className="hover:opacity-60 transition-opacity pb-1"
    >
      SEARCH
    </button>
  );
}
