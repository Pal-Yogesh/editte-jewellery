// One-off: delete paid orders that have NO docs in the `shipments` collection
// (legacy test orders from before per-vendor shipments existed).
//
// Run with env loaded:
//   node --env-file=.env scripts/delete-legacy-orders.mjs            # list only
//   node --env-file=.env scripts/delete-legacy-orders.mjs --confirm  # delete
//
// Deletion is irreversible. Review the list before using --confirm.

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

const confirm = process.argv.includes("--confirm");

const [ordersSnap, shipmentsSnap] = await Promise.all([
  db.collection("orders").where("status", "==", "paid").get(),
  db.collection("shipments").get(),
]);

const haveShipments = new Set(shipmentsSnap.docs.map((d) => d.data().orderId));
const legacy = ordersSnap.docs
  .filter((d) => !haveShipments.has(d.id))
  .sort((a, b) => (a.data().createdAt ?? 0) - (b.data().createdAt ?? 0));

console.log(`\nPaid orders with NO shipments docs: ${legacy.length}\n`);
for (const d of legacy) {
  const o = d.data();
  const when = o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : "?";
  console.log(
    `  ${o.invoiceNumber ?? "(no invoice)"}  ${when}  ₹${o.total ?? "?"}  ${o.userEmail ?? ""}  [${d.id}]`
  );
}

if (!confirm) {
  console.log(`\nList only. Nothing deleted. Re-run with --confirm to delete these ${legacy.length} orders.\n`);
  process.exit(0);
}

if (legacy.length === 0) {
  console.log("\nNothing to delete.\n");
  process.exit(0);
}

const batch = db.batch();
legacy.forEach((d) => batch.delete(d.ref));
await batch.commit();
console.log(`\nDeleted ${legacy.length} legacy orders.\n`);
process.exit(0);
