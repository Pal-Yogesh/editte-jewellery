// Point a vendor at an existing (verified) Shiprocket pickup — for testing.
//   node --env-file=.env scripts/set-vendor-pickup.mjs <vendorId> <pickupName> <pincode>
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

const [vendorId, pickupName, pincode] = process.argv.slice(2);
if (!vendorId || !pickupName || !pincode) {
  console.error("Usage: set-vendor-pickup.mjs <vendorId> <pickupName> <pincode>");
  process.exit(1);
}

const ref = db.collection("vendors").doc(vendorId);
const snap = await ref.get();
if (!snap.exists) {
  console.error("Vendor not found:", vendorId);
  process.exit(1);
}

await ref.update({
  "shipping.shiprocketPickupLocation": pickupName,
  "shipping.registeredAt": new Date().toISOString(),
  "shipping.registrationFailed": false,
  "shipping.registrationError": null,
  "pickupAddress.pincode": pincode,
  updatedAt: new Date().toISOString(),
});

const after = (await ref.get()).data();
console.log(`\nVendor ${vendorId} updated:`);
console.log(`  shipping.shiprocketPickupLocation = ${after.shipping?.shiprocketPickupLocation}`);
console.log(`  pickupAddress.pincode             = ${after.pickupAddress?.pincode}\n`);
process.exit(0);
