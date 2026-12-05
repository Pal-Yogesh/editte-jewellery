import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSession } from "@/lib/session";
import { adminDb } from "@/lib/firebase/admin";
import { bookShipment } from "@/lib/shipments";

function internalKeyMatches(received: string): boolean {
  const expected = process.env.INTERNAL_API_KEY ?? "";
  return (
    !!expected &&
    expected.length === received.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  );
}

/**
 * Books the courier for one shipment (assign AWB → schedule pickup → label).
 *
 * Callers:
 *  - Vendor app ("Ready to ship"): server-to-server with `x-internal-key`
 *    and the vendor's id in the body; the shipment must belong to them.
 *  - Admin panel on this site: admin session cookie, any shipment.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const internalKey = req.headers.get("x-internal-key") ?? "";
  let isAllowed = false;

  if (internalKey) {
    if (!internalKeyMatches(internalKey)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await req.json().catch(() => ({}))) as { vendorId?: string };
    const snap = await adminDb.collection("shipments").doc(id).get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Shipment not found." }, { status: 404 });
    }
    isAllowed = !!body.vendorId && snap.data()?.vendorId === body.vendorId;
  } else {
    const session = await getSession();
    isAllowed = session?.role === "admin";
  }

  if (!isAllowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await bookShipment(id);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, shipment: result.shipment ?? null },
      { status: 422 }
    );
  }
  return NextResponse.json({ ok: true, shipment: result.shipment });
}
