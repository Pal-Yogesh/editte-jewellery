import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { createOrder } from "@/lib/shiprocket/order";
import { assignAwb, generatePickup } from "@/lib/shiprocket/awb";
import { generateLabel } from "@/lib/shiprocket/label";
import { checkServiceability } from "@/lib/shiprocket/rate";
import { cancelOrder } from "@/lib/shiprocket/cancel";
import { refundPayment } from "@/lib/razorpay";
import { notifyShipmentBooked } from "@/lib/emails/shipping";
import { cartShipmentWeightKg, DEFAULT_PACKAGE_CM, calcGst } from "@/lib/pricing";
import type { CourierRate, CreateOrderPayload } from "@/lib/shiprocket/types";
import type {
  Order,
  OrderItem,
  Shipment,
  ShipmentEvent,
  ShipmentStatus,
  ShippingAddress,
} from "@/lib/types";

const SHIPMENTS = "shipments";

/** Public tracking page Shiprocket hosts for every AWB. */
export function trackingUrl(awb: string): string {
  return `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    // Razorpay SDK errors look like { statusCode, error: { description, ... } }.
    const e = err as {
      error?: { description?: string; reason?: string };
      description?: string;
      message?: string;
    };
    const desc = e.error?.description || e.description || e.message;
    if (desc) return String(desc);
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

/** Shiprocket rejects anything that isn't a 10-digit Indian mobile number. */
function tenDigitPhone(raw: string): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.slice(-10);
}

function event(status: ShipmentStatus, note?: string, label?: string): ShipmentEvent {
  return {
    status,
    at: Date.now(),
    ...(note ? { note } : {}),
    ...(label ? { label } : {}),
  };
}

async function getVendorPickup(vendorId: string) {
  if (!vendorId) return { location: "", pincode: "" };
  const snap = await adminDb.collection("vendors").doc(vendorId).get();
  const data = snap.data() ?? {};
  return {
    location: (data.shipping?.shiprocketPickupLocation as string) ?? "",
    pincode: (data.pickupAddress?.pincode as string) ?? "",
  };
}

/**
 * Picks the courier for a package. Shipping is paid by the vendor, so price
 * matters — but jewellery is high value, so we take the cheapest courier
 * among the well-rated ones (rating ≥ 3 of 5), and fall back to the cheapest
 * overall when Shiprocket returns no ratings for the lane.
 */
export function pickCourier(couriers: CourierRate[]): CourierRate | null {
  const usable = couriers.filter((c) => !c.blocked && c.rate != null && c.rate > 0);
  if (usable.length === 0) return null;
  const wellRated = usable.filter((c) => (c.rating ?? 0) >= 3);
  const pool = wellRated.length > 0 ? wellRated : usable;
  return [...pool].sort(
    (a, b) => a.rate - b.rate || (b.rating ?? 0) - (a.rating ?? 0)
  )[0];
}

// ─── Status ordering ───────────────────────────────────────────────────────

const RANK: Record<ShipmentStatus, number> = {
  pending: 0,
  failed: 0,
  created: 1,
  booked: 2,
  in_transit: 3,
  out_for_delivery: 4,
  delivered: 5,
  rto: 5,
  cancelled: 6,
};

/** The order shows its least-progressed active package. */
export function aggregateStatus(statuses: ShipmentStatus[]): ShipmentStatus {
  const active = statuses.filter((s) => s !== "cancelled");
  if (active.length === 0) return statuses.length ? "cancelled" : "pending";
  return active.reduce((min, s) => (RANK[s] < RANK[min] ? s : min));
}

export async function refreshOrderShipmentStatus(orderId: string): Promise<void> {
  const snap = await adminDb.collection(SHIPMENTS).where("orderId", "==", orderId).get();
  const status = aggregateStatus(snap.docs.map((d) => d.data().status as ShipmentStatus));
  await adminDb.collection("orders").doc(orderId).update({ shipmentStatus: status });
}

// ─── 1. At payment: split the order into one shipment per vendor ───────────

export type ShipmentLineInput = OrderItem & { weightGrams: number };

/**
 * Creates one `shipments` doc per vendor and pushes each to Shiprocket as a
 * new order (no courier yet). The courier is booked later, when the vendor
 * marks the package "Ready to ship". Never throws: a failure leaves the
 * shipment `pending` with a note so it can be retried.
 */
export async function createShipmentsForOrder(input: {
  orderId: string;
  invoiceNumber: string;
  uid: string;
  customerEmail: string;
  shippingAddress: ShippingAddress | null;
  items: ShipmentLineInput[];
}): Promise<{ shipmentIds: string[]; status: ShipmentStatus }> {
  const byVendor = new Map<string, ShipmentLineInput[]>();
  for (const item of input.items) {
    const key = item.vendorId ?? "";
    byVendor.set(key, [...(byVendor.get(key) ?? []), item]);
  }

  const shipmentIds: string[] = [];
  const statuses: ShipmentStatus[] = [];

  for (const [vendorId, lines] of byVendor) {
    const ref = adminDb.collection(SHIPMENTS).doc();
    const now = Date.now();
    const items: OrderItem[] = lines.map((line) => {
      const item: Partial<ShipmentLineInput> = { ...line };
      delete item.weightGrams;
      return item as OrderItem;
    });

    const shipment: Omit<Shipment, "id"> = {
      orderId: input.orderId,
      invoiceNumber: input.invoiceNumber,
      uid: input.uid,
      vendorId,
      items,
      subtotal: lines.reduce((acc, i) => acc + i.price * i.quantity, 0),
      weightKg: cartShipmentWeightKg(lines),
      dimensionsCm: { ...DEFAULT_PACKAGE_CM },
      shippingAddress: input.shippingAddress ?? {
        name: "",
        phone: "",
        line1: "",
        city: "",
        state: "",
        pincode: "",
      },
      customerEmail: input.customerEmail,
      pickupLocation: "",
      // Shiprocket needs a unique order_id per package.
      channelOrderId: `${input.invoiceNumber}-${ref.id.slice(0, 5)}`,
      status: "pending",
      shippingChargePaidBy: "vendor",
      history: [event("pending", "Order paid")],
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(shipment);
    shipmentIds.push(ref.id);

    const result = input.shippingAddress
      ? await pushToShiprocket(ref.id)
      : await markShipment(ref.id, "pending", "No delivery address on the order.");
    statuses.push(result);
  }

  return { shipmentIds, status: aggregateStatus(statuses) };
}

async function markShipment(
  shipmentId: string,
  status: ShipmentStatus,
  note: string,
  extra: Record<string, unknown> = {}
): Promise<ShipmentStatus> {
  await adminDb.collection(SHIPMENTS).doc(shipmentId).update({
    status,
    note,
    ...extra,
    updatedAt: Date.now(),
    history: FieldValue.arrayUnion(event(status, note)),
  });
  return status;
}

/**
 * Sends a shipment to Shiprocket as an order (status NEW there). Safe to call
 * again: does nothing if the Shiprocket order already exists.
 */
export async function pushToShiprocket(shipmentId: string): Promise<ShipmentStatus> {
  const ref = adminDb.collection(SHIPMENTS).doc(shipmentId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Shipment not found.");
  const s = snap.data() as Omit<Shipment, "id">;
  if (s.shiprocketShipmentId) return s.status;

  const pickup = await getVendorPickup(s.vendorId);
  if (!pickup.location) {
    return markShipment(
      shipmentId,
      "pending",
      "Vendor pickup address is not registered with Shiprocket yet."
    );
  }

  const [firstName, ...rest] = (s.shippingAddress.name || "Customer").trim().split(/\s+/);
  const payload: CreateOrderPayload = {
    order_id: s.channelOrderId,
    order_date: new Date(s.createdAt).toISOString().slice(0, 10),
    pickup_location: pickup.location,
    billing_customer_name: firstName,
    billing_last_name: rest.join(" "),
    billing_address: s.shippingAddress.line1,
    billing_address_2: s.shippingAddress.line2 ?? "",
    billing_city: s.shippingAddress.city,
    billing_pincode: s.shippingAddress.pincode,
    billing_state: s.shippingAddress.state,
    billing_country: "India",
    billing_email: s.customerEmail,
    billing_phone: tenDigitPhone(s.shippingAddress.phone),
    shipping_is_billing: true,
    order_items: s.items.map((item) => ({
      name: item.name,
      sku: item.sku || item.productId,
      units: item.quantity,
      selling_price: item.price,
    })),
    payment_method: "Prepaid",
    sub_total: s.subtotal,
    length: s.dimensionsCm.length,
    breadth: s.dimensionsCm.breadth,
    height: s.dimensionsCm.height,
    weight: s.weightKg,
  };

  try {
    const res = await createOrder(payload);
    if (!res.shipment_id) {
      return markShipment(shipmentId, "pending", "Shiprocket did not return a shipment id.");
    }
    return markShipment(shipmentId, "created", "Sent to Shiprocket — waiting for vendor to pack.", {
      pickupLocation: pickup.location,
      shiprocketOrderId: res.order_id,
      shiprocketShipmentId: res.shipment_id,
    });
  } catch (err) {
    console.error("Shiprocket order creation failed:", shipmentId, err);
    return markShipment(shipmentId, "pending", `Shiprocket order failed: ${errorMessage(err)}`);
  }
}

// ─── 2. Vendor clicks "Ready to ship": courier + AWB + pickup + label ──────

export type BookResult =
  | { ok: true; shipment: Shipment }
  | { ok: false; error: string; shipment?: Shipment };

const BOOKABLE: ShipmentStatus[] = ["pending", "created", "failed", "booked"];
const BOOKING_LOCK_MS = 60_000;

/**
 * Books the courier for one shipment. Each step is skipped if already done,
 * so calling it again after a partial failure resumes where it stopped.
 */
export async function bookShipment(shipmentId: string): Promise<BookResult> {
  const ref = adminDb.collection(SHIPMENTS).doc(shipmentId);

  // Guard against double clicks: only one booking attempt per minute.
  const locked = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "missing";
    const data = snap.data()!;
    if (!BOOKABLE.includes(data.status)) return "not_bookable";
    if ((data.bookingStartedAt ?? 0) > Date.now() - BOOKING_LOCK_MS) return "busy";
    tx.update(ref, { bookingStartedAt: Date.now() });
    return "ok";
  });
  if (locked === "missing") return { ok: false, error: "Shipment not found." };
  if (locked === "not_bookable") {
    return { ok: false, error: "This package has already been shipped.", shipment: await load(shipmentId) };
  }
  if (locked === "busy") {
    return { ok: false, error: "Booking is already in progress. Try again in a minute." };
  }

  try {
    // a. Make sure the Shiprocket order exists.
    await pushToShiprocket(shipmentId);
    let s = await load(shipmentId);
    if (!s.shiprocketShipmentId) {
      return { ok: false, error: s.note ?? "Could not create the Shiprocket order.", shipment: s };
    }

    // b. Choose the courier and assign the AWB.
    if (!s.awb) {
      const pickup = await getVendorPickup(s.vendorId);
      const rates = await checkServiceability({
        pickup_postcode: pickup.pincode,
        delivery_postcode: s.shippingAddress.pincode,
        weight: s.weightKg,
        cod: 0,
        length: s.dimensionsCm.length,
        breadth: s.dimensionsCm.breadth,
        height: s.dimensionsCm.height,
        declared_value: s.subtotal,
      });
      const courier = pickCourier(rates.data?.available_courier_companies ?? []);
      if (!courier) {
        await markShipment(shipmentId, "failed", "No courier serves this pincode pair.");
        return { ok: false, error: "No courier available for this delivery pincode.", shipment: await load(shipmentId) };
      }

      const awbRes = await assignAwb(s.shiprocketShipmentId, courier.courier_company_id);
      const data = awbRes.response?.data;
      if (awbRes.awb_assign_status !== 1 || !data?.awb_code) {
        const reason = data?.awb_assign_error || awbRes.message || "AWB not assigned.";
        await markShipment(shipmentId, "failed", `Courier booking failed: ${reason}`);
        return { ok: false, error: reason, shipment: await load(shipmentId) };
      }

      await markShipment(shipmentId, "booked", `Courier assigned: ${data.courier_name ?? courier.courier_name}`, {
        awb: String(data.awb_code),
        courierId: data.courier_company_id ?? courier.courier_company_id,
        courierName: data.courier_name ?? courier.courier_name,
        shippingCharge: courier.rate,
        bookedAt: Date.now(),
      });
      s = await load(shipmentId);
    }

    // c. Schedule the pickup. "Already in pickup queue" means it's done.
    if (!s.pickupScheduledDate) {
      try {
        const p = await generatePickup(s.shiprocketShipmentId!);
        await ref.update({
          pickupScheduledDate: p.response?.pickup_scheduled_date ?? new Date().toISOString(),
          updatedAt: Date.now(),
        });
      } catch (err) {
        const msg = errorMessage(err);
        if (/already/i.test(msg)) {
          await ref.update({ pickupScheduledDate: new Date().toISOString(), updatedAt: Date.now() });
        } else {
          await ref.update({ note: `Pickup not scheduled yet: ${msg}`, updatedAt: Date.now() });
        }
      }
    }

    // d. Shipping label PDF for the vendor to print.
    if (!s.labelUrl) {
      try {
        const label = await generateLabel([s.shiprocketShipmentId!]);
        if (label.label_url) {
          await ref.update({ labelUrl: label.label_url, updatedAt: Date.now() });
        }
      } catch (err) {
        console.error("Label generation failed:", shipmentId, err);
      }
    }

    await refreshOrderShipmentStatus(s.orderId);
    const booked = await load(shipmentId);
    await notifyCustomer(booked, "booked");
    await notifyShipmentBooked(booked); // email customer + vendor + admin
    return { ok: true, shipment: booked };
  } catch (err) {
    console.error("Shipment booking failed:", shipmentId, err);
    await markShipment(shipmentId, "failed", `Booking error: ${errorMessage(err)}`).catch(() => {});
    return { ok: false, error: errorMessage(err) };
  } finally {
    await ref.update({ bookingStartedAt: 0 }).catch(() => {});
  }
}

async function load(shipmentId: string): Promise<Shipment> {
  const snap = await adminDb.collection(SHIPMENTS).doc(shipmentId).get();
  return { id: snap.id, ...(snap.data() as Omit<Shipment, "id">) };
}

// ─── 2b. Cancel before pickup, with refund ─────────────────────────────────

export type CancelResult =
  | { ok: true; shipment: Shipment; refund?: { id: string; amount: number } }
  | { ok: false; error: string; shipment?: Shipment };

/** A package can only be cancelled before the courier picks it up. */
const CANCELLABLE: ShipmentStatus[] = ["pending", "created", "booked", "failed"];
const CANCEL_LOCK_MS = 60_000;

/**
 * Cancels one package before pickup and refunds the customer their share of
 * the payment (package subtotal + 3% GST). Idempotent: a package already
 * cancelled returns ok without refunding again. The refund is capped to what
 * is still unrefunded on the order, so repeated or parallel cancels can never
 * refund more than was paid.
 */
export async function cancelShipment(
  shipmentId: string,
  opts: { reason?: string } = {}
): Promise<CancelResult> {
  const ref = adminDb.collection(SHIPMENTS).doc(shipmentId);

  const locked = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "missing";
    const data = snap.data()!;
    if (data.status === "cancelled") return "already";
    if (!CANCELLABLE.includes(data.status)) return "not_cancellable";
    if ((data.cancelStartedAt ?? 0) > Date.now() - CANCEL_LOCK_MS) return "busy";
    tx.update(ref, { cancelStartedAt: Date.now() });
    return "ok";
  });
  if (locked === "missing") return { ok: false, error: "Shipment not found." };
  if (locked === "already") return { ok: true, shipment: await load(shipmentId) };
  if (locked === "not_cancellable") {
    return {
      ok: false,
      error: "This package can no longer be cancelled (already picked up, in transit or delivered).",
      shipment: await load(shipmentId),
    };
  }
  if (locked === "busy") return { ok: false, error: "A cancellation is already in progress." };

  try {
    const s = await load(shipmentId);

    // 1. Cancel the Shiprocket order (before pickup). Tolerate already-cancelled.
    //    This is the point of no return for shipping; a hard failure aborts.
    if (s.shiprocketOrderId) {
      try {
        await cancelOrder([s.shiprocketOrderId]);
      } catch (err) {
        const msg = errorMessage(err);
        if (!/cancel|already/i.test(msg)) {
          return { ok: false, error: `Shiprocket cancel failed: ${msg}`, shipment: s };
        }
      }
    }

    // 2. Return the items to stock — once (guarded for retries).
    if (!s.restocked) await restockItems(s.items);

    // 3. Mark the package cancelled now, before the refund, so the state is
    //    consistent even if the refund step later fails. The lock + the
    //    "already cancelled" guard stop any of this re-running.
    await markShipment(shipmentId, "cancelled", opts.reason ?? "Cancelled", {
      cancelledAt: Date.now(),
      restocked: true,
    });

    // 4. Roll the order's aggregate status forward (→ cancelled if all are).
    await finalizeOrderAfterCancel(s.orderId);

    // 5. Settle the refund. Never throws — records the outcome on the shipment.
    //    Auto-refund runs only in UAT (AUTO_REFUND_ENABLED=true); on live the
    //    refund is recorded as manual_pending and handled by hand.
    const refund = await settleRefund(shipmentId, opts.reason);

    // 6. Notify the customer.
    await notifyCustomer(await load(shipmentId), "cancelled");

    return {
      ok: true,
      shipment: await load(shipmentId),
      refund: refund.status === "processed" ? { id: refund.id, amount: refund.amount } : undefined,
    };
  } catch (err) {
    console.error("Shipment cancel failed:", shipmentId, err);
    return { ok: false, error: errorMessage(err) };
  } finally {
    await ref.update({ cancelStartedAt: 0 }).catch(() => {});
  }
}

async function restockItems(items: OrderItem[]): Promise<void> {
  const batch = adminDb.batch();
  for (const item of items) {
    if (!item.productId) continue;
    batch.update(adminDb.collection("products").doc(item.productId), {
      quantity: FieldValue.increment(item.quantity),
      soldCount: FieldValue.increment(-item.quantity),
      updatedAt: new Date().toISOString(),
    });
  }
  await batch.commit().catch((err) => console.error("Restock failed:", err));
}

/** Auto Razorpay refunds run only where explicitly enabled (UAT), never on live. */
function autoRefundEnabled(): boolean {
  return process.env.AUTO_REFUND_ENABLED === "true";
}

type RefundOutcome =
  | { status: "processed"; id: string; amount: number }
  | { status: "manual_pending"; amount: number }
  | { status: "failed"; amount: number; error: string };

/**
 * Works out this package's refundable share (subtotal + 3% GST, capped by what
 * is still unrefunded on the order) and settles it. In UAT it calls Razorpay,
 * reserving the amount in a transaction first so parallel cancels can't
 * double-refund and releasing it if the call fails. On live it records
 * `manual_pending`. Always records the outcome on the shipment; never throws.
 */
async function settleRefund(shipmentId: string, reason?: string): Promise<RefundOutcome> {
  const s = await load(shipmentId);
  const shipRef = adminDb.collection(SHIPMENTS).doc(shipmentId);
  const orderRef = adminDb.collection("orders").doc(s.orderId);

  const orderSnap = await orderRef.get();
  const o = orderSnap.data() as Omit<Order, "id"> | undefined;
  const share = s.subtotal + calcGst(s.subtotal);
  const remaining = Math.max(0, (o?.total ?? 0) - (o?.refundedAmount ?? 0));
  const owed = Math.min(share, remaining);

  // Nothing left to refund (e.g. already fully refunded elsewhere).
  if (owed <= 0) {
    await shipRef.update({ refundAmount: 0, refundStatus: "manual_pending", updatedAt: Date.now() });
    return { status: "manual_pending", amount: 0 };
  }

  const paymentId = o?.razorpayPaymentId as string | undefined;

  if (!autoRefundEnabled() || !paymentId) {
    await shipRef.update({ refundAmount: owed, refundStatus: "manual_pending", updatedAt: Date.now() });
    return { status: "manual_pending", amount: owed };
  }

  // Reserve against the order so a parallel cancel can't over-refund.
  const reserved = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    const data = snap.data() as Omit<Order, "id"> | undefined;
    const already = data?.refundedAmount ?? 0;
    const left = Math.max(0, (data?.total ?? 0) - already);
    const amt = Math.min(share, left);
    if (amt <= 0) return 0;
    tx.update(orderRef, { refundedAmount: already + amt });
    return amt;
  });
  if (reserved <= 0) {
    await shipRef.update({ refundAmount: 0, refundStatus: "manual_pending", updatedAt: Date.now() });
    return { status: "manual_pending", amount: 0 };
  }

  try {
    const refund = await refundPayment(paymentId, reserved, {
      shipmentId: s.id,
      invoice: s.invoiceNumber,
      reason: reason ?? "order_cancelled",
    });
    await shipRef.update({
      refundId: refund.id,
      refundAmount: reserved,
      refundStatus: "processed",
      updatedAt: Date.now(),
    });
    return { status: "processed", id: refund.id, amount: reserved };
  } catch (err) {
    // Release the reservation so it can be refunded manually or retried.
    await orderRef.update({ refundedAmount: FieldValue.increment(-reserved) }).catch(() => {});
    const msg = errorMessage(err);
    console.error("Auto-refund failed:", shipmentId, msg);
    await shipRef.update({
      refundAmount: reserved,
      refundStatus: "failed",
      note: `Auto-refund failed — refund manually: ${msg}`,
      updatedAt: Date.now(),
    });
    return { status: "failed", amount: reserved, error: msg };
  }
}

async function finalizeOrderAfterCancel(orderId: string): Promise<void> {
  const snap = await adminDb.collection(SHIPMENTS).where("orderId", "==", orderId).get();
  const statuses = snap.docs.map((d) => d.data().status as ShipmentStatus);
  const update: Record<string, unknown> = { shipmentStatus: aggregateStatus(statuses) };
  if (statuses.length > 0 && statuses.every((st) => st === "cancelled")) {
    update.status = "cancelled";
  }
  await adminDb.collection("orders").doc(orderId).update(update);
}

// ─── 3. Shiprocket webhook: tracking updates ───────────────────────────────

/** Maps Shiprocket's courier status text to our lifecycle, or null to keep ours. */
export function mapShiprocketStatus(raw: string): ShipmentStatus | null {
  const s = raw.toUpperCase();
  if (s.includes("RTO")) return "rto";
  if (s.includes("CANCEL")) return "cancelled";
  if (s.includes("UNDELIVERED")) return null; // failed attempt; courier retries
  if (s.includes("OUT FOR DELIVERY")) return "out_for_delivery";
  if (s.includes("DELIVERED")) return "delivered";
  if (s.includes("LOST") || s.includes("DAMAGED") || s.includes("DESTROYED")) return "failed";
  if (
    s.includes("PICKED UP") ||
    s.includes("SHIPPED") ||
    s.includes("IN TRANSIT") ||
    s.includes("REACHED") ||
    s.includes("HUB")
  ) {
    return "in_transit";
  }
  if (s.includes("PICKUP") || s.includes("AWB ASSIGNED") || s.includes("MANIFEST")) return "booked";
  return null;
}

/**
 * Applies one webhook scan. Returns false when the AWB isn't ours (still
 * acknowledged so Shiprocket doesn't keep retrying).
 */
export async function applyTrackingUpdate(input: {
  awb: string;
  channelOrderId?: string;
  statusLabel: string;
}): Promise<boolean> {
  let snap = await adminDb.collection(SHIPMENTS).where("awb", "==", input.awb).limit(1).get();
  if (snap.empty && input.channelOrderId) {
    snap = await adminDb
      .collection(SHIPMENTS)
      .where("channelOrderId", "==", input.channelOrderId)
      .limit(1)
      .get();
  }
  if (snap.empty) return false;

  const doc = snap.docs[0];
  const current = doc.data() as Omit<Shipment, "id">;
  const last = current.history?.[current.history.length - 1];
  if (last?.label === input.statusLabel) return true; // duplicate scan

  const mapped = mapShiprocketStatus(input.statusLabel);
  const terminal: ShipmentStatus[] = ["rto", "cancelled", "failed"];
  // Scans can arrive out of order — never move a package backwards.
  const next =
    mapped && (terminal.includes(mapped) || RANK[mapped] > RANK[current.status])
      ? mapped
      : current.status;

  await doc.ref.update({
    status: next,
    updatedAt: Date.now(),
    ...(next === "delivered" && !current.deliveredAt ? { deliveredAt: Date.now() } : {}),
    history: FieldValue.arrayUnion(event(next, undefined, input.statusLabel)),
  });

  if (next !== current.status) {
    await refreshOrderShipmentStatus(current.orderId);
    await notifyCustomer({ id: doc.id, ...current, status: next }, next);
  }
  return true;
}

// ─── Customer notifications ────────────────────────────────────────────────

const NOTIFY: Partial<Record<ShipmentStatus, (s: Shipment) => { title: string; message: string }>> = {
  booked: (s) => ({
    title: `Order ${s.invoiceNumber} is packed`,
    message: `Your package is ready and will be picked up by ${s.courierName ?? "the courier"}. AWB ${s.awb}.`,
  }),
  in_transit: (s) => ({
    title: `Order ${s.invoiceNumber} has shipped`,
    message: `Your package is on its way with ${s.courierName ?? "the courier"}.`,
  }),
  out_for_delivery: (s) => ({
    title: `Order ${s.invoiceNumber} is out for delivery`,
    message: "Your package will reach you today.",
  }),
  delivered: (s) => ({
    title: `Order ${s.invoiceNumber} delivered`,
    message: "Your package has been delivered. We hope you love it.",
  }),
  cancelled: (s) => ({
    title: `Order ${s.invoiceNumber} cancelled`,
    message:
      s.refundStatus === "processed" && s.refundAmount
        ? `Your package was cancelled and ₹${s.refundAmount.toLocaleString("en-IN")} refunded to your original payment method. It may take 5–7 working days to reflect.`
        : "Your package was cancelled. Any refund due will be processed to your original payment method.",
  }),
};

async function notifyCustomer(s: Shipment, status: ShipmentStatus): Promise<void> {
  const build = NOTIFY[status];
  if (!build || !s.uid) return;
  const { title, message } = build(s);
  await adminDb
    .collection("notifications")
    .doc(s.uid)
    .collection("items")
    .add({ title, message, type: "order", read: false, link: "/dashboard/orders", createdAt: Date.now() })
    .catch((err) => console.error("Shipment notification failed:", err));
}
