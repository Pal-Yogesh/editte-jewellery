import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSession } from "@/lib/session";
import { adminDb } from "@/lib/firebase/admin";
import { resend, FROM } from "@/lib/resend";
import { calcGst, calcPayableTotal } from "@/lib/pricing";
import { createShipmentsForOrder } from "@/lib/shipments";
import { notifyNewOrder } from "@/lib/emails/shipping";
import type { CartItem, OrderItem, ShippingAddress } from "@/lib/types";

function generateInvoiceNumber(): string {
  const date = new Date();
  const yy = date.getFullYear().toString().slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `EDT-${yy}${mm}-${rand}`;
}

function formatCurrency(amount: number) {
  return `₹${amount.toLocaleString("en-IN")}`;
}

/** Firestore's "document already exists" error from `create()`. */
function isAlreadyExists(err: unknown): boolean {
  return (err as { code?: number })?.code === 6;
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.uid) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

  // ── 1. Verify signature ──────────────────────────────────────────────────
  const expectedSig = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET_TEST!)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  if (
    typeof razorpay_signature !== "string" ||
    expectedSig.length !== razorpay_signature.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(razorpay_signature))
  ) {
    return NextResponse.json({ error: "Invalid payment signature" }, { status: 400 });
  }

  // ── 2. Idempotency: one order per payment ────────────────────────────────
  // The order doc id is the Razorpay payment id, so a retried or refreshed
  // verify call returns the existing order instead of charging stock twice.
  const orderRef = adminDb.collection("orders").doc(razorpay_payment_id);
  const existing = await orderRef.get();
  if (existing.exists) {
    return NextResponse.json({
      success: true,
      orderId: existing.id,
      invoiceNumber: existing.data()?.invoiceNumber,
    });
  }

  // ── 3. Fetch cart, user & delivery address ───────────────────────────────
  const [cartSnap, userSnap, addressSnap] = await Promise.all([
    adminDb.collection("carts").doc(session.uid).collection("items").get(),
    adminDb.collection("users").doc(session.uid).get(),
    adminDb
      .collection("addresses")
      .doc(session.uid)
      .collection("items")
      .where("isDefault", "==", true)
      .limit(1)
      .get(),
  ]);

  if (cartSnap.empty) {
    return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
  }

  const cartItems = cartSnap.docs.map((d) => d.data() as CartItem);
  const userData = userSnap.data() ?? {};
  const userName: string = userData.name ?? "Customer";
  const userEmail: string = session.email;
  const deliveryAddress = addressSnap.empty ? null : addressSnap.docs[0].data();

  const shippingAddress: ShippingAddress | null = deliveryAddress
    ? {
        name: (deliveryAddress.name as string) ?? userName,
        phone: (deliveryAddress.phone as string) ?? "",
        line1: (deliveryAddress.line1 as string) ?? "",
        line2: (deliveryAddress.line2 as string) ?? "",
        city: (deliveryAddress.city as string) ?? "",
        state: (deliveryAddress.state as string) ?? "",
        pincode: (deliveryAddress.pincode as string) ?? "",
      }
    : null;

  // Enrich line items with vendor, SKU and weight from the product docs
  const productSnaps = await Promise.all(
    cartItems.map((i) => adminDb.collection("products").doc(i.productId).get())
  );

  const orderItems: OrderItem[] = cartItems.map((i, idx) => {
    const pdata = productSnaps[idx]?.data();
    return {
      productId: i.productId,
      name: i.name,
      image: i.image,
      price: i.price,
      quantity: i.quantity,
      category: i.category,
      vendorId: (pdata?.vendorId as string) ?? "",
      sku: (pdata?.sku as string) ?? "",
    };
  });

  const subtotal = orderItems.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const gst = calcGst(subtotal);
  const total = calcPayableTotal(subtotal);
  const invoiceNumber = generateInvoiceNumber();
  const createdAt = Date.now();

  // ── 4. Save order (create() fails if a parallel call got here first) ─────
  const orderData: Record<string, unknown> = {
    uid: session.uid,
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
    items: orderItems,
    subtotal,
    gst,
    total,
    currency: "INR",
    status: "paid",
    userEmail,
    userName,
    invoiceNumber,
    createdAt,
    shipmentStatus: "pending",
    ...(shippingAddress ? { shippingAddress } : {}),
  };

  try {
    await orderRef.create(orderData);
  } catch (err) {
    if (isAlreadyExists(err)) {
      const again = await orderRef.get();
      return NextResponse.json({
        success: true,
        orderId: again.id,
        invoiceNumber: again.data()?.invoiceNumber,
      });
    }
    throw err;
  }

  // ── 5. Decrement stock & clear cart ──────────────────────────────────────
  const batch = adminDb.batch();
  cartItems.forEach((item, idx) => {
    const snap = productSnaps[idx];
    if (!snap?.exists) return;
    const data = snap.data()!;
    batch.update(snap.ref, {
      quantity: Math.max(0, ((data.quantity as number) ?? 0) - item.quantity),
      soldCount: ((data.soldCount as number) ?? 0) + item.quantity,
      updatedAt: new Date().toISOString(),
    });
  });
  cartSnap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();

  // ── 6. One shipment per vendor, each sent to Shiprocket ──────────────────
  // The courier is booked later, when the vendor clicks "Ready to ship".
  // Shipping is free for the customer; the vendor pays the freight.
  try {
    const { shipmentIds, status } = await createShipmentsForOrder({
      orderId: orderRef.id,
      invoiceNumber,
      uid: session.uid,
      customerEmail: userEmail,
      shippingAddress,
      items: orderItems.map((item, idx) => ({
        ...item,
        weightGrams: (productSnaps[idx]?.data()?.weightGrams as number) ?? 0,
      })),
    });
    await orderRef.update({ shipmentIds, shipmentStatus: status });
  } catch (err) {
    // The order is paid and saved; shipments can be created again from admin.
    console.error("Shipment creation failed:", orderRef.id, err);
  }

  // Notify vendors (new package to pack) and admin (new order). Never throws.
  await notifyNewOrder({ invoiceNumber, customerName: userName, total, items: orderItems });

  // ── 7. Send confirmation email ───────────────────────────────────────────
  const itemsHtml = orderItems
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #ede2c3;">${item.name}</td>
        <td style="padding:10px 0;border-bottom:1px solid #ede2c3;text-align:center;">${item.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #ede2c3;text-align:right;">${formatCurrency(item.price)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #ede2c3;text-align:right;">${formatCurrency(item.price * item.quantity)}</td>
      </tr>`
    )
    .join("");

  await resend.emails.send({
    from: FROM,
    to: userEmail,
    subject: `Order Confirmed — ${invoiceNumber} | editte`,
    html: `
      <div style="font-family:'Goudy Old Style',Georgia,serif;max-width:600px;margin:0 auto;background:#f9f5f1;padding:40px 24px;color:#361515;">
        <h1 style="font-size:28px;margin:0 0 4px;">editte</h1>
        <p style="color:#888;font-size:13px;margin:0 0 32px;">Fine Jewellery Collective</p>

        <h2 style="font-size:20px;margin:0 0 8px;">Order Confirmed ✦</h2>
        <p style="font-size:14px;color:#555;margin:0 0 24px;">
          Hi ${userName}, your payment was successful. Here are your order details.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
          <tr style="border-bottom:2px solid #361515;">
            <td style="padding:8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;color:#888;">Product</td>
            <td style="padding:8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;color:#888;text-align:center;">Qty</td>
            <td style="padding:8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;color:#888;text-align:right;">Price</td>
            <td style="padding:8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;color:#888;text-align:right;">Total</td>
          </tr>
          ${itemsHtml}
        </table>

        <div style="text-align:right;padding-top:8px;border-top:2px solid #361515;margin-bottom:32px;">
          <p style="font-size:13px;color:#555;margin:0 0 4px;">Subtotal: ${formatCurrency(subtotal)}</p>
          <p style="font-size:13px;color:#555;margin:0 0 8px;">GST (3%): ${formatCurrency(gst)}</p>
          <span style="font-size:16px;font-weight:700;">Total Paid: ${formatCurrency(total)}</span>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;color:#555;margin-bottom:32px;">
          <tr>
            <td style="padding:4px 0;color:#888;">Invoice No.</td>
            <td style="padding:4px 0;text-align:right;">${invoiceNumber}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#888;">Order ID</td>
            <td style="padding:4px 0;text-align:right;">${razorpay_order_id}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#888;">Payment ID</td>
            <td style="padding:4px 0;text-align:right;">${razorpay_payment_id}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#888;">Date</td>
            <td style="padding:4px 0;text-align:right;">${new Date(createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</td>
          </tr>
        </table>

        <p style="font-size:13px;color:#888;">
          You can download your invoice from your <strong>editte Dashboard → My Orders</strong>.
          For any queries, reply to this email or contact support.
        </p>

        <p style="font-size:12px;color:#bbb;margin-top:32px;border-top:1px solid #ede2c3;padding-top:16px;">
          editte — India's first jewellery makers collective
        </p>
      </div>`,
  });

  // ── 8. Add in-app notification ───────────────────────────────────────────
  await adminDb
    .collection("notifications")
    .doc(session.uid)
    .collection("items")
    .add({
      title: `Order ${invoiceNumber} confirmed`,
      message: `Payment of ${formatCurrency(total)} received. Check My Orders for details.`,
      type: "order",
      read: false,
      link: `/dashboard/orders`,
      createdAt,
    });

  return NextResponse.json({ success: true, orderId: orderRef.id, invoiceNumber });
}
