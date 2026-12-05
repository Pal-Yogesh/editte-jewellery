import { NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { getSessionVendor } from "@/lib/vendor/session";

/** One package as the vendor sees it (no customer email/phone). */
export type VendorShipmentRow = {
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

/**
 * Lists the logged-in vendor's packages. Shipments are created by the
 * storefront at payment — one per vendor per order — in the shared
 * `shipments` collection.
 */
export async function GET() {
  const vendor = await getSessionVendor();
  if (!vendor) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const snap = await db
    .collection("shipments")
    .where("vendorId", "==", vendor.vendorId)
    .get();

  const shipments: VendorShipmentRow[] = snap.docs
    .map((doc) => {
      const s = doc.data();
      const addr = s.shippingAddress ?? {};
      const items = Array.isArray(s.items) ? s.items : [];
      return {
        id: doc.id,
        invoiceNumber: s.invoiceNumber ?? "",
        status: s.status ?? "pending",
        note: s.note ?? "",
        items: items.map((i: Record<string, unknown>) => ({
          name: String(i.name ?? ""),
          sku: String(i.sku ?? ""),
          quantity: Number(i.quantity) || 0,
          price: Number(i.price) || 0,
        })),
        subtotal: Number(s.subtotal) || 0,
        weightKg: Number(s.weightKg) || 0,
        customerName: addr.name ?? "",
        deliverTo: [addr.city, addr.state, addr.pincode].filter(Boolean).join(", "),
        awb: s.awb ?? "",
        courierName: s.courierName ?? "",
        labelUrl: s.labelUrl ?? "",
        pickupScheduledDate: s.pickupScheduledDate ?? "",
        shippingCharge: Number(s.shippingCharge) || 0,
        createdAt: Number(s.createdAt) || 0,
        bookedAt: Number(s.bookedAt) || 0,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const toShip = shipments.filter((s) => ["pending", "created", "failed"].includes(s.status));
  const shippingChargesTotal =
    Math.round(shipments.reduce((acc, s) => acc + s.shippingCharge, 0) * 100) / 100;

  return NextResponse.json({
    summary: {
      toShip: toShip.length,
      inTransit: shipments.filter((s) => ["booked", "in_transit", "out_for_delivery"].includes(s.status)).length,
      delivered: shipments.filter((s) => s.status === "delivered").length,
      shippingChargesTotal,
    },
    shipments,
  });
}
