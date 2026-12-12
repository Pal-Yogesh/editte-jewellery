import { verifySession } from "@/lib/dal";
import { adminDb } from "@/lib/firebase/admin";
import type { Address } from "@/lib/types";
import AddressCard from "./AddressCard";
import AddAddressButton from "./AddAddressButton";

async function getAddresses(uid: string): Promise<Address[]> {
  const snap = await adminDb
    .collection("addresses")
    .doc(uid)
    .collection("items")
    .orderBy("createdAt")
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, "id">) }));
}

export default async function AddressesPage() {
  const session = await verifySession();
  const addresses = await getAddresses(session.uid);

  return (
    <div className="flex flex-col gap-8 max-w-2xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-cacao text-3xl">Addresses</h1>
          <span className="text-ink/40 text-sm">{addresses.length} saved</span>
        </div>
        <AddAddressButton />
      </div>

      {/* Existing addresses */}
      {addresses.length > 0 && (
        <div className="flex flex-col gap-4">
          {addresses.map((addr) => (
            <AddressCard key={addr.id} address={addr} />
          ))}
        </div>
      )}

      {addresses.length === 0 && (
        <div className="bg-white rounded-xl border border-dashed border-ink/15 px-6 py-12 text-center">
          <p className="font-heading text-cacao text-base">No saved addresses yet</p>
          <p className="text-ink/50 text-sm mt-1">Add an address to speed up checkout.</p>
        </div>
      )}
    </div>
  );
}
