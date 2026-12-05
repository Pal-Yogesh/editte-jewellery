"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Admin-only "Cancel + refund" for one package. Confirms first because it
 * cancels in Shiprocket and refunds real money via Razorpay.
 */
export default function CancelShipmentButton({
  shipmentId,
  invoice,
}: {
  shipmentId: string;
  invoice: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/shipments/${shipmentId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Cancel failed.");
        return;
      }
      setOpen(false);
      startTransition(() => router.refresh());
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const working = busy || isPending;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-[10px] tracking-wide uppercase px-3 py-1.5 border border-rose/30 text-rose/70 hover:bg-rose hover:text-white transition-colors"
      >
        Cancel + refund
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-cacao/30 flex items-center justify-center">
          <div className="bg-salt rounded-xl p-6 max-w-sm w-full mx-4 shadow-2xl">
            <p className="font-heading text-cacao text-base mb-2">Cancel this package?</p>
            <p className="text-ink/50 text-sm mb-4 leading-relaxed">
              Cancels the Shiprocket order for <strong>{invoice}</strong>, restocks its items,
              and refunds the customer their share to the original payment method. This can&apos;t
              be undone.
            </p>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (optional)"
              className="w-full border-b border-ink/20 text-sm pb-1 mb-5 outline-none focus:border-cacao bg-transparent"
            />
            {error && <p className="text-xs text-rose mb-3">{error}</p>}
            <div className="flex gap-3">
              <button
                onClick={() => setOpen(false)}
                disabled={working}
                className="flex-1 border border-ink/20 text-ink/50 text-sm py-2 hover:border-ink/50 transition-colors disabled:opacity-50"
              >
                Keep order
              </button>
              <button
                onClick={cancel}
                disabled={working}
                className="flex-1 bg-rose text-white text-sm py-2 hover:bg-rose/80 transition-colors disabled:opacity-50"
              >
                {working ? "Cancelling…" : "Cancel + refund"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
