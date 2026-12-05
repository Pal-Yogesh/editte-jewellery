// Inspect a shipment's order + its Razorpay payment status (why a refund failed).
//   node --env-file=.env scripts/check-payment.mjs <shipmentId>

import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import Razorpay from "razorpay";

function parsePrivateKey(raw) {
  return raw.includes("\n") ? raw : raw.replace(/\\n/g, "\n");
}

const app = initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: parsePrivateKey(process.env.FIREBASE_PRIVATE_KEY ?? ""),
  }),
});
const db = getFirestore(app);

const shipmentId = process.argv[2];
if (!shipmentId) {
  console.error("Usage: node --env-file=.env scripts/check-payment.mjs <shipmentId>");
  process.exit(1);
}

const ship = await db.collection("shipments").doc(shipmentId).get();
if (!ship.exists) {
  console.error("Shipment not found");
  process.exit(1);
}
const s = ship.data();
console.log(`\nShipment ${shipmentId}: status=${s.status} order=${s.orderId} subtotal=${s.subtotal}`);

const order = await db.collection("orders").doc(s.orderId).get();
const o = order.data();
console.log(`Order ${s.orderId}: status=${o.status} total=${o.total} refundedAmount=${o.refundedAmount ?? 0}`);
console.log(`razorpayPaymentId=${o.razorpayPaymentId}`);

const rzp = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID_TEST,
  key_secret: process.env.RAZORPAY_KEY_SECRET_TEST,
});

try {
  const p = await rzp.payments.fetch(o.razorpayPaymentId);
  console.log("\n── Razorpay payment ──");
  console.log(`status          : ${p.status}`);
  console.log(`captured        : ${p.captured}`);
  console.log(`amount          : ${p.amount} paise`);
  console.log(`amount_refunded : ${p.amount_refunded} paise`);
  console.log(`method          : ${p.method}`);
  console.log(`\nRefundable only when status=captured. authorized → not refundable until captured.`);
} catch (err) {
  console.error("\nRazorpay fetch failed:", err?.error?.description ?? err?.message ?? err);
}
process.exit(0);
