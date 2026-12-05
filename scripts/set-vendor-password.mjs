// Set a known password for a vendor (testing).
//   node --env-file=.env scripts/set-vendor-password.mjs <vendorId> <password>
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import bcrypt from "bcryptjs";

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

const [vendorId, password] = process.argv.slice(2);
if (!vendorId || !password) {
  console.error("Usage: set-vendor-password.mjs <vendorId> <password>");
  process.exit(1);
}
const hash = await bcrypt.hash(password, 10);
await db.collection("vendors").doc(vendorId).update({ passwordHash: hash, updatedAt: new Date().toISOString() });
console.log(`\nPassword set for ${vendorId}.\n`);
process.exit(0);
