import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { applyTrackingUpdate } from "@/lib/shipments";
import type { ShiprocketWebhookPayload } from "@/lib/shiprocket/types";

/**
 * Shiprocket tracking webhook. Configure it in Shiprocket →
 * Settings → API → Webhooks with this URL and the same token as
 * SHIPPING_WEBHOOK_TOKEN; Shiprocket sends the token in `x-api-key`.
 *
 * (Shiprocket refuses webhook URLs containing "shiprocket", "kartrocket",
 * "sr" or "kr", hence the neutral /webhooks/shipping path.)
 */
export async function POST(req: NextRequest) {
  const expected = process.env.SHIPPING_WEBHOOK_TOKEN ?? "";
  const received = req.headers.get("x-api-key") ?? "";
  if (
    !expected ||
    expected.length !== received.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: ShiprocketWebhookPayload;
  try {
    body = (await req.json()) as ShiprocketWebhookPayload;
  } catch {
    return NextResponse.json({ ok: true, ignored: "invalid body" });
  }

  const awb = body.awb != null ? String(body.awb).trim() : "";
  const statusLabel = (body.current_status ?? body.shipment_status ?? "").trim();
  if (!awb || !statusLabel) {
    return NextResponse.json({ ok: true, ignored: "missing awb or status" });
  }

  try {
    const matched = await applyTrackingUpdate({
      awb,
      channelOrderId: body.order_id,
      statusLabel,
    });
    // Always 200 so Shiprocket doesn't retry scans for AWBs that aren't ours.
    return NextResponse.json({ ok: true, matched });
  } catch (err) {
    console.error("Shipping webhook failed:", err);
    // 500 lets Shiprocket retry this scan later.
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}
