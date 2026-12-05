import { NextResponse } from "next/server";
import { getSessionVendor } from "@/lib/vendor/session";

type Params = { params: Promise<{ id: string }> };

/**
 * Vendor clicks "Ready to ship". Courier booking (AWB, pickup, label) runs on
 * the storefront, which owns the order data, so we forward the request there
 * server-to-server with the shared INTERNAL_API_KEY. The storefront checks
 * the shipment belongs to this vendor.
 */
export async function POST(_request: Request, { params }: Params) {
  const vendor = await getSessionVendor();
  if (!vendor) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }
  if (vendor.status !== "approved") {
    return NextResponse.json({ message: "Your account is not approved yet." }, { status: 403 });
  }

  const storefront = process.env.STOREFRONT_URL;
  const key = process.env.INTERNAL_API_KEY;
  if (!storefront || !key) {
    console.error("STOREFRONT_URL or INTERNAL_API_KEY is not set.");
    return NextResponse.json({ message: "Shipping is not configured. Contact support." }, { status: 500 });
  }

  const { id } = await params;
  try {
    const res = await fetch(
      `${storefront.replace(/\/$/, "")}/api/shipments/${encodeURIComponent(id)}/book`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-key": key },
        body: JSON.stringify({ vendorId: vendor.vendorId }),
        cache: "no-store",
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { message: data.error ?? "Could not book the courier." },
        { status: res.status }
      );
    }
    return NextResponse.json({ message: "Courier booked. Print the label and pack the parcel." });
  } catch (err) {
    console.error("Ready-to-ship forward failed:", err);
    return NextResponse.json({ message: "Could not reach the store. Try again." }, { status: 502 });
  }
}
