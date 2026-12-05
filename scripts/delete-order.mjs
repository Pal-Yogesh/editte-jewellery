// Delete one order and all its shipments (test-data cleanup).
//   node --env-file=.env scripts/delete-order.mjs <orderId>            # list
//   node --env-file=.env scripts/delete-order.mjs <orderId> --confirm # delete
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

const orderId = process.argv[2];
const confirm = process.argv.includes("--confirm");
if (!orderId) {
  console.error("Usage: node --env-file=.env scripts/delete-order.mjs <orderId> [--confirm]");
  process.exit(1);
}

const order = await db.collection("orders").doc(orderId).get();
const ships = await db.collection("shipments").where("orderId", "==", orderId).get();
console.log(`\nOrder ${orderId}: exists=${order.exists} status=${order.data()?.status ?? "-"}`);
console.log(`Shipments: ${ships.size} [${ships.docs.map((d) => d.id).join(", ")}]`);

if (!confirm) {
  console.log("\nList only. Re-run with --confirm to delete.\n");
  process.exit(0);
}

const batch = db.batch();
if (order.exists) batch.delete(order.ref);
ships.docs.forEach((d) => batch.delete(d.ref));
await batch.commit();
console.log(`\nDeleted order + ${ships.size} shipment(s).\n`);
process.exit(0);
