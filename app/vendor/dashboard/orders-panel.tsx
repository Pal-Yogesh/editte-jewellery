"use client";

import { useCallback, useEffect, useState } from "react";
import {
  banner as bannerClass,
  buttonApprove,
  buttonQuiet,
  muted,
  panel,
  subheading,
} from "@/app/theme";

type ShipmentRow = {
  id: string;
  invoiceNumber: string;
  status: string;
  note: string;
  items: { name: string; sku: string; quantity: number; price: number }[];
  subtotal: number;
  weightKg: number;
  customerName: string;
  deliverTo: string;
  awb: string;
  courierName: string;
  labelUrl: string;
  pickupScheduledDate: string;
  shippingCharge: number;
  createdAt: number;
  bookedAt: number;
};

type Summary = {
  toShip: number;
  inTransit: number;
  delivered: number;
  shippingChargesTotal: number;
};

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Waiting for setup", className: "bg-warning-bg text-warning-fg" },
  created: { label: "To pack", className: "bg-warning-bg text-warning-fg" },
  failed: { label: "Booking failed", className: "bg-error-bg text-error-fg" },
  booked: { label: "Awaiting pickup", className: "bg-surface-hover text-heading" },
  in_transit: { label: "In transit", className: "bg-surface-hover text-heading" },
  out_for_delivery: { label: "Out for delivery", className: "bg-surface-hover text-heading" },
  delivered: { label: "Delivered", className: "bg-success-bg text-success-fg" },
  rto: { label: "Returned to you", className: "bg-error-bg text-error-fg" },
  cancelled: { label: "Cancelled", className: "bg-surface-hover text-muted" },
};

const FILTERS = [
  { id: "to_ship", label: "To ship", match: ["pending", "created", "failed"] },
  { id: "shipped", label: "Shipped", match: ["booked", "in_transit", "out_for_delivery"] },
  { id: "done", label: "Completed", match: ["delivered", "rto", "cancelled"] },
  { id: "all", label: "All", match: [] as string[] },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

function money(n: number) {
  return `₹${n.toLocaleString("en-IN")}`;
}

function formatDate(ms: number) {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Packages to ship. "Ready to ship" books the courier for one package. */
export default function OrdersPanel() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; isError: boolean } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<ShipmentRow[]>([]);
  const [filter, setFilter] = useState<FilterId>("to_ship");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/vendor/shipments", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not load orders.");
        return;
      }
      setSummary(data.summary as Summary);
      setRows(data.shipments as ShipmentRow[]);
    } catch {
      setError("Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markReady = async (row: ShipmentRow) => {
    const ok = window.confirm(
      `Book the courier for ${row.invoiceNumber}?\n\n` +
        "The courier will be asked to collect the parcel from your pickup address. " +
        "The shipping charge will be deducted from your payout."
    );
    if (!ok) return;
    setBusyId(row.id);
    setFlash(null);
    try {
      const res = await fetch(`/api/vendor/shipments/${row.id}/ready`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      setFlash({ text: data.message ?? (res.ok ? "Courier booked." : "Booking failed."), isError: !res.ok });
      await load();
    } catch {
      setFlash({ text: "Booking failed. Try again.", isError: true });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p className={muted}>Loading orders…</p>;

  const active = FILTERS.find((f) => f.id === filter)!;
  const visible = active.match.length ? rows.filter((r) => (active.match as readonly string[]).includes(r.status)) : rows;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className={subheading}>Orders</h2>
          <p className={`${muted} mt-1`}>
            Pack each order, then click <strong>Ready to ship</strong>. A courier is booked and
            collects the parcel from your pickup address. Shipping is free for the customer, so the
            shipping charge is deducted from your payout.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="text-xs tracking-[0.15em] uppercase text-muted hover:text-foreground transition-colors"
        >
          Refresh
        </button>
      </div>

      {error ? <div className={bannerClass(true)}>{error}</div> : null}
      {flash ? <div className={bannerClass(flash.isError)}>{flash.text}</div> : null}

      {summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="To ship" value={String(summary.toShip)} />
          <StatCard label="On the way" value={String(summary.inTransit)} />
          <StatCard label="Delivered" value={String(summary.delivered)} />
          <StatCard label="Shipping charges" value={money(summary.shippingChargesTotal)} />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-4 py-2 text-[10px] uppercase tracking-[0.18em] transition-colors ${
              filter === f.id
                ? "bg-primary text-primary-foreground"
                : "border border-border text-muted hover:border-heading hover:text-heading"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className={panel}>
          <p className={muted}>No orders here.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {visible.map((row) => (
            <ShipmentCard
              key={row.id}
              row={row}
              busy={busyId === row.id}
              onReady={() => void markReady(row)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ShipmentCard({
  row,
  busy,
  onReady,
}: {
  row: ShipmentRow;
  busy: boolean;
  onReady: () => void;
}) {
  const status = STATUS[row.status] ?? { label: row.status, className: "bg-surface-hover text-muted" };
  const canBook = ["pending", "created", "failed"].includes(row.status);

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-sm text-foreground">{row.invoiceNumber}</p>
            <span className={`rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.15em] ${status.className}`}>
              {status.label}
            </span>
          </div>
          <p className={`${muted} mt-1 text-xs`}>
            {formatDate(row.createdAt)} · {row.customerName || "Customer"} · {row.deliverTo || "—"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {row.labelUrl ? (
            <a href={row.labelUrl} target="_blank" rel="noopener noreferrer" className={buttonQuiet}>
              Download label
            </a>
          ) : null}
          {canBook ? (
            <button type="button" disabled={busy} onClick={onReady} className={buttonApprove}>
              {busy ? "Booking courier…" : row.status === "failed" ? "Retry booking" : "Ready to ship"}
            </button>
          ) : null}
        </div>
      </div>

      <ul className="mt-4 divide-y divide-border/60 text-sm">
        {row.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3 py-2">
            <span className="text-foreground">
              {item.name}
              {item.sku ? <span className="ml-2 font-mono text-xs text-muted">{item.sku}</span> : null}
            </span>
            <span className="text-muted whitespace-nowrap">
              {item.quantity} × {money(item.price)}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3 grid gap-1 text-xs text-muted sm:grid-cols-2">
        <span>Parcel weight: {row.weightKg} kg</span>
        <span>Order value: {money(row.subtotal)}</span>
        {row.awb ? (
          <span>
            AWB: <span className="font-mono text-foreground">{row.awb}</span>
            {row.courierName ? ` · ${row.courierName}` : ""}
          </span>
        ) : null}
        {row.pickupScheduledDate ? <span>Pickup: {row.pickupScheduledDate}</span> : null}
        {row.shippingCharge ? (
          <span>Shipping charge (deducted from payout): {money(row.shippingCharge)}</span>
        ) : null}
      </div>

      {row.note && ["pending", "failed"].includes(row.status) ? (
        <p className="mt-3 rounded-lg bg-warning-bg px-3 py-2 text-xs text-warning-fg">{row.note}</p>
      ) : null}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-4">
      <p className="text-[10px] tracking-[0.15em] uppercase text-muted mb-1">{label}</p>
      <p className="font-heading text-xl text-foreground">{value}</p>
    </div>
  );
}
