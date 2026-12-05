import { verifyAdmin, getAdminUser } from "@/lib/dal";
import { adminDb } from "@/lib/firebase/admin";
import Link from "next/link";

async function getStats() {
  const [usersSnap, ordersSnap, ticketsSnap, openTicketsSnap] = await Promise.all([
    adminDb.collection("users").count().get(),
    adminDb.collection("orders").count().get(),
    adminDb.collection("supportTickets").count().get(),
    adminDb.collection("supportTickets").where("status", "==", "open").count().get(),
  ]);

  // Recent orders (last 5)
  const recentOrdersSnap = await adminDb
    .collection("orders")
    .orderBy("createdAt", "desc")
    .limit(5)
    .get();

  const recentOrders = recentOrdersSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      invoiceNumber: data.invoiceNumber as string,
      userName: data.userName as string,
      total: data.total as number,
      status: data.status as string,
      shipmentStatus: (data.shipmentStatus as string) ?? null,
      createdAt: data.createdAt as number,
    };
  });

  return {
    totalUsers: usersSnap.data().count,
    totalOrders: ordersSnap.data().count,
    totalTickets: ticketsSnap.data().count,
    openTickets: openTicketsSnap.data().count,
    recentOrders,
  };
}

const STATUS_DISPLAY: Record<string, { label: string; color: string }> = {
  paid: { label: "Paid", color: "bg-sage/20 text-sage" },
  failed: { label: "Failed", color: "bg-rose/20 text-rose" },
  pending: { label: "Pending", color: "bg-sand text-cacao" },
  created: { label: "Being packed", color: "bg-amber-100 text-amber-800" },
  booked: { label: "Ready to ship", color: "bg-blue-100 text-blue-800" },
  in_transit: { label: "In transit", color: "bg-indigo-100 text-indigo-800" },
  out_for_delivery: { label: "Out for delivery", color: "bg-purple-100 text-purple-800" },
  delivered: { label: "Delivered", color: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", color: "bg-red-100 text-red-800" },
  rto: { label: "Returned", color: "bg-red-100 text-red-800" },
};

/** Payment issues take priority; otherwise show the fulfilment (shipment) status. */
function displayStatus(order: { status: string; shipmentStatus: string | null }): string {
  if (order.status !== "paid") return order.status;
  return order.shipmentStatus ?? "paid";
}

export default async function AdminHome() {
  await verifyAdmin();
  const [user, stats] = await Promise.all([getAdminUser(), getStats()]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex flex-col gap-8">
      {/* Welcome */}
      <div className="rounded-2xl bg-cacao px-8 py-9 text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "url('/line.png')", backgroundSize: "cover" }} />
        <p className="text-white/50 text-xs tracking-[0.25em] uppercase mb-1 relative z-10">{greeting}</p>
        <h1 className="font-heading text-3xl md:text-4xl relative z-10">
          {user?.name?.split(" ")[0] ?? "Admin"} ✦
        </h1>
        <p className="text-white/50 text-sm mt-1 relative z-10">editte Admin Panel</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Users",     value: stats.totalUsers,   href: "/admin/users",   icon: "👤" },
          { label: "Total Orders",    value: stats.totalOrders,  href: "/admin/orders",  icon: "📦" },
          { label: "All Tickets",     value: stats.totalTickets, href: "/admin/support", icon: "◎" },
          { label: "Open Tickets",    value: stats.openTickets,  href: "/admin/support", icon: "⚠",
            highlight: stats.openTickets > 0 },
        ].map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className={`bg-white rounded-xl border p-5 text-center hover:shadow-sm transition-all
              ${stat.highlight ? "border-rose/30 bg-rose/5" : "border-ink/5 hover:border-cacao/20"}`}
          >
            <p className="text-2xl mb-2">{stat.icon}</p>
            <p className={`font-heading text-2xl font-numeric ${stat.highlight ? "text-rose" : "text-cacao"}`}>
              {stat.value}
            </p>
            <p className="text-xs text-ink/40 mt-1">{stat.label}</p>
          </Link>
        ))}
      </div>

      {/* Recent orders */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-heading text-cacao text-xl">Recent Orders</h2>
          <Link href="/admin/orders" className="text-xs text-ink/40 hover:text-cacao transition-colors">
            View all →
          </Link>
        </div>

        {stats.recentOrders.length === 0 ? (
          <div className="bg-white rounded-xl border border-ink/5 px-6 py-10 text-center">
            <p className="text-ink/40 text-sm">No orders yet</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-ink/5 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/5 bg-salt">
                  <th className="text-left px-5 py-3 text-xs text-ink/40 tracking-[0.12em] uppercase font-normal">Invoice</th>
                  <th className="text-left px-5 py-3 text-xs text-ink/40 tracking-[0.12em] uppercase font-normal">Customer</th>
                  <th className="text-right px-5 py-3 text-xs text-ink/40 tracking-[0.12em] uppercase font-normal">Amount</th>
                  <th className="text-center px-5 py-3 text-xs text-ink/40 tracking-[0.12em] uppercase font-normal">Status</th>
                  <th className="text-right px-5 py-3 text-xs text-ink/40 tracking-[0.12em] uppercase font-normal">Date</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentOrders.map((order, i) => {
                  const key = displayStatus(order);
                  const info = STATUS_DISPLAY[key] ?? { label: key, color: "bg-sand text-cacao" };
                  return (
                    <tr key={order.id} className={`border-b border-ink/5 last:border-0 ${i % 2 === 1 ? "bg-salt/50" : ""}`}>
                      <td className="px-5 py-3 font-numeric text-cacao text-xs">{order.invoiceNumber}</td>
                      <td className="px-5 py-3 text-ink/70">{order.userName}</td>
                      <td className="px-5 py-3 text-right font-numeric text-cacao">₹{order.total.toLocaleString("en-IN")}</td>
                      <td className="px-5 py-3 text-center">
                        <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${info.color}`}>
                          {info.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-ink/40 font-numeric">
                        {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
