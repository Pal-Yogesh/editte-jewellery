import type { ReactNode } from "react";
import { verifyAdmin } from "@/lib/dal";
import { adminDb } from "@/lib/firebase/admin";
import { trackingUrl } from "@/lib/shipments";
import type { Order, Shipment, ShipmentStatus } from "@/lib/types";
import RetryBookingButton from "./RetryBookingButton";
import CancelShipmentButton from "./CancelShipmentButton";

async function getAllOrders(): Promise<Order[]> {
  const snap = await adminDb.collection("orders").get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, "id">) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

async function getShipmentsByOrder(): Promise<Map<string, Shipment[]>> {
  const snap = await adminDb.collection("shipments").get();
  const map = new Map<string, Shipment[]>();
  for (const doc of snap.docs) {
    const s = { id: doc.id, ...(doc.data() as Omit<Shipment, "id">) };
    map.set(s.orderId, [...(map.get(s.orderId) ?? []), s]);
  }
  return map;
}

const SHIPMENT_LABEL: Record<ShipmentStatus, { label: string; color: string }> = {
  pending: { label: "Pending", color: "bg-amber-100 text-amber-800" },
  created: { label: "Being packed", color: "bg-amber-100 text-amber-800" },
  booked: { label: "Ready to ship", color: "bg-blue-100 text-blue-800" },
  in_transit: { label: "In transit", color: "bg-indigo-100 text-indigo-800" },
  out_for_delivery: { label: "Out for delivery", color: "bg-purple-100 text-purple-800" },
  delivered: { label: "Delivered", color: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", color: "bg-red-100 text-red-800" },
  rto: { label: "Returned", color: "bg-red-100 text-red-800" },
  failed: { label: "Failed", color: "bg-red-100 text-red-800" },
};

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Statuses an admin can still push forward by booking the courier. */
function canBook(s: Shipment): boolean {
  if (s.status === "pending" || s.status === "created" || s.status === "failed") return true;
  if (s.status === "booked" && (!s.awb || !s.labelUrl)) return true; // resume a partial booking
  return false;
}

/** A package can be cancelled + refunded only before the courier picks it up. */
function canCancel(s: Shipment): boolean {
  return (["pending", "created", "booked", "failed"] as ShipmentStatus[]).includes(s.status);
}

/**
 * Cancel + refund is built and tested but hidden for now — refunds are handled
 * manually at this stage of the business. Set ENABLE_CANCEL_REFUND_UI="true"
 * to show the admin button when you're ready to use it.
 */
const SHOW_CANCEL_REFUND = process.env.ENABLE_CANCEL_REFUND_UI === "true";

function StatusPill({ status }: { status: ShipmentStatus }) {
  const info = SHIPMENT_LABEL[status] ?? SHIPMENT_LABEL.pending;
  return (
    <span className={`text-[10px] tracking-wide uppercase font-semibold px-2 py-0.5 rounded-full ${info.color}`}>
      {info.label}
    </span>
  );
}

/** Label-over-value cell used across the shipping facts grid. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-[0.12em] text-ink/40">{label}</span>
      <span className="text-sm text-ink/80">{children}</span>
    </div>
  );
}

function PackageCard({ shipment, index, total }: { shipment: Shipment; index: number; total: number }) {
  const s = shipment;

  return (
    <div className="rounded-lg border border-ink/10 bg-salt/50 px-4 py-4">
      {/* Package header */}
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] uppercase tracking-[0.12em] text-ink/50 font-medium">
            {total > 1 ? (
              <>
                Package <span className="font-numeric">{index + 1}</span>/
                <span className="font-numeric">{total}</span>
              </>
            ) : (
              "Package"
            )}
          </span>
          <StatusPill status={s.status} />
          <span className="text-[11px] text-ink/50">
            <span className="font-numeric">{s.items?.length ?? 0}</span> item
            {(s.items?.length ?? 0) !== 1 ? "s" : ""} · vendor{" "}
            <span className="font-numeric">{s.vendorId || "—"}</span>
          </span>
        </div>
        <div className="flex items-start gap-2">
          {canBook(s) && (
            <RetryBookingButton
              shipmentId={s.id}
              label={s.status === "failed" ? "Retry booking" : "Book courier"}
            />
          )}
          {SHOW_CANCEL_REFUND && canCancel(s) && (
            <CancelShipmentButton shipmentId={s.id} invoice={s.invoiceNumber} />
          )}
        </div>
      </div>

      {/* Shipping facts */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-ink/10 pt-3 sm:grid-cols-4">
        <Field label="AWB">
          {s.awb ? (
            <a
              href={trackingUrl(s.awb)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-numeric text-cacao underline underline-offset-2 hover:text-sage"
            >
              {s.awb} ↗
            </a>
          ) : (
            <span className="text-ink/30">—</span>
          )}
        </Field>
        <Field label="Courier">{s.courierName ?? <span className="text-ink/30">—</span>}</Field>
        <Field label="Freight (vendor)">
          {s.shippingCharge != null ? (
            <span className="font-numeric text-cacao font-medium">{money(s.shippingCharge)}</span>
          ) : (
            <span className="text-ink/30">—</span>
          )}
        </Field>
        <Field label="Label">
          {s.labelUrl ? (
            <a
              href={s.labelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-cacao underline underline-offset-2 hover:text-sage"
            >
              Download ↗
            </a>
          ) : (
            <span className="text-ink/30">—</span>
          )}
        </Field>
      </div>

      {s.note && (
        <p className="mt-3 text-[11px] text-ink/50 leading-relaxed">
          <span className="text-ink/40 uppercase tracking-wider text-[10px]">Note: </span>
          {s.note}
        </p>
      )}

      {s.status === "cancelled" && s.refundStatus && (
        <p
          className={`mt-2 text-[11px] leading-relaxed ${
            s.refundStatus === "failed" ? "text-rose font-medium" : "text-ink/60"
          }`}
        >
          {s.refundStatus === "processed" && (
            <>
              Refunded <span className="font-numeric">{money(s.refundAmount ?? 0)}</span>
              {s.refundId ? <span className="font-numeric"> · {s.refundId}</span> : ""}
            </>
          )}
          {s.refundStatus === "manual_pending" && (
            <>
              Refund <span className="font-numeric">{money(s.refundAmount ?? 0)}</span> to be issued manually
            </>
          )}
          {s.refundStatus === "failed" && (
            <>
              Auto-refund failed — refund <span className="font-numeric">{money(s.refundAmount ?? 0)}</span>{" "}
              manually
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** Sum of booked packages' freight; `pending` true if any package isn't booked yet. */
function orderFreight(packages: Shipment[]): { total: number; pending: boolean } {
  const active = packages.filter((p) => p.status !== "cancelled");
  const total = active.reduce((sum, p) => sum + (p.shippingCharge ?? 0), 0);
  const pending = active.some((p) => p.shippingCharge == null);
  return { total, pending };
}

export default async function AdminOrdersPage() {
  await verifyAdmin();
  const [orders, shipmentsByOrder] = await Promise.all([getAllOrders(), getShipmentsByOrder()]);

  // Total freight the platform has paid Shiprocket across all booked packages.
  const totalFreight = [...shipmentsByOrder.values()]
    .flat()
    .filter((p) => p.status !== "cancelled")
    .reduce((sum, p) => sum + (p.shippingCharge ?? 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between">
        <h1 className="font-heading text-cacao text-3xl">Orders</h1>
        <div className="text-right">
          <p className="text-ink/50 text-sm">
            <span className="font-numeric">{orders.length}</span> total
          </p>
          {totalFreight > 0 && (
            <p className="text-xs text-ink/50 mt-1">
              Freight paid to Shiprocket:{" "}
              <span className="font-numeric text-cacao font-medium">{money(totalFreight)}</span>
            </p>
          )}
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink/10 px-6 py-16 text-center">
          <p className="text-ink/50 text-sm">No orders yet</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {orders.map((order) => {
            const packages = shipmentsByOrder.get(order.id) ?? [];
            const { total: freightTotal, pending: freightPending } = orderFreight(packages);
            return (
              <div key={order.id} className="bg-white rounded-xl border border-ink/10 p-5 shadow-sm">
                {/* Order header */}
                <div className="flex items-start justify-between gap-4 flex-wrap pb-4 border-b border-ink/10">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-heading text-cacao text-base font-numeric">{order.invoiceNumber}</p>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full capitalize font-medium ${
                          order.status === "paid"
                            ? "bg-sage/20 text-sage"
                            : order.status === "failed"
                              ? "bg-rose/20 text-rose"
                              : "bg-sand text-cacao"
                        }`}
                      >
                        {order.status}
                      </span>
                      {order.shipmentStatus && <StatusPill status={order.shipmentStatus} />}
                    </div>
                    <p className="text-sm text-ink/60 mt-1.5">
                      {order.userName} · {order.userEmail}
                    </p>
                    <p className="text-xs text-ink/40 mt-0.5 font-numeric">
                      {new Date(order.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-heading text-cacao text-lg font-numeric">{money(order.total)}</p>
                    <p className="text-[10px] uppercase tracking-wider text-ink/40">paid by customer</p>
                    {packages.length > 0 && (
                      <p className="text-xs text-ink/60 mt-2">
                        Shipping (vendor):{" "}
                        <span className="font-numeric text-cacao font-medium">
                          {freightTotal > 0 ? money(freightTotal) : "—"}
                        </span>
                        {freightPending && (
                          <span className="block text-[10px] text-ink/40">set at booking</span>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {/* Delivery address */}
                {order.shippingAddress && (
                  <p className="text-xs text-ink/50 mt-3 leading-relaxed">
                    <span className="uppercase tracking-wider text-[10px] text-ink/40">Ship to: </span>
                    {order.shippingAddress.name}, {order.shippingAddress.line1}
                    {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ""},{" "}
                    {order.shippingAddress.city}, {order.shippingAddress.state} —{" "}
                    <span className="font-numeric">{order.shippingAddress.pincode}</span>
                  </p>
                )}

                {/* Packages */}
                <div className="mt-4">
                  {order.status !== "paid" ? null : packages.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-4 py-3 text-xs text-amber-800">
                      No shipment records for this order (placed before per-vendor shipments, or shipment
                      creation failed). Needs backfill.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {packages
                        .sort((a, b) => a.createdAt - b.createdAt)
                        .map((p, i) => (
                          <PackageCard key={p.id} shipment={p} index={i} total={packages.length} />
                        ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
