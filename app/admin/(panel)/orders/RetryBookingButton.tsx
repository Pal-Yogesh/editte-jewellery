"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Admin-only "Book / Retry booking" trigger for one shipment.
 * Calls the same endpoint the vendor app uses; the admin session cookie
 * rides along on this same-origin request, so no internal key is needed.
 */
export default function RetryBookingButton({
  shipmentId,
  label = "Retry booking",
}: {
  shipmentId: string;
  label?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function book() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/shipments/${shipmentId}/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Booking failed.");
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const working = busy || isPending;

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={book}
        disabled={working}
        className="text-[10px] tracking-wide uppercase px-3 py-1.5 border border-sage text-cacao hover:bg-sage hover:text-cacao transition-colors disabled:opacity-50"
      >
        {working ? "Booking…" : label}
      </button>
      {error && <span className="text-[10px] text-rose max-w-[220px]">{error}</span>}
    </div>
  );
}
