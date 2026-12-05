import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { cancelShipment } from "@/lib/shipments";

/**
 * Cancels one package before pickup and refunds the customer their share.
 * Admin session only — this moves real money (Razorpay refund).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const session = await getSession();
  if (session?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { reason?: string };
  const result = await cancelShipment(id, { reason: body.reason });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, shipment: result.shipment ?? null },
      { status: 422 }
    );
  }
  return NextResponse.json({ ok: true, shipment: result.shipment, refund: result.refund ?? null });
}
