// One-off: show which vendors have a Shiprocket pickup registered, and which
// products belong to them — so a test order can be placed against a vendor
// whose shipment will reach `created` (not `pending`).
//   node --env-file=.env scripts/check-vendor-pickups.mjs

import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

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

const [vendorsSnap, productsSnap] = await Promise.all([
  db.collection("vendors").get(),
  db.collection("products").get(),
]);

const productsByVendor = new Map();
for (const d of productsSnap.docs) {
  const p = d.data();
  const vid = p.vendorId ?? "";
  if (!vid) continue;
  productsByVendor.set(vid, [...(productsByVendor.get(vid) ?? []), {
    id: d.id,
    name: p.name,
    stock: p.quantity ?? 0,
    weightGrams: p.weightGrams ?? 0,
  }]);
}

console.log(`\nVendors: ${vendorsSnap.size}\n`);
for (const d of vendorsSnap.docs) {
  const v = d.data();
  const loc = v.shipping?.shiprocketPickupLocation;
  const pin = v.pickupAddress?.pincode ?? "?";
  const prods = productsByVendor.get(d.id) ?? [];
  console.log(`${loc ? "✅" : "❌"} ${d.id}  pickup=${loc ?? "(none)"}  pincode=${pin}  products=${prods.length}`);
  if (v.shipping?.registrationFailed) console.log(`     ⚠ registrationFailed: ${v.shipping.registrationError ?? ""}`);
  for (const p of prods.slice(0, 5)) {
    console.log(`     • ${p.name}  stock=${p.stock}  wt=${p.weightGrams}g  [${p.id}]`);
  }
}
console.log("");
process.exit(0);
