import { getCurrentUser, verifySession } from "@/lib/dal";
import { adminDb } from "@/lib/firebase/admin";
import Link from "next/link";

async function getCounts(uid: string) {
  const [wishlistSnap, cartSnap, notifSnap] = await Promise.all([
    adminDb.collection("wishlist").doc(uid).collection("items").count().get(),
    adminDb.collection("carts").doc(uid).collection("items").count().get(),
    adminDb.collection("notifications").doc(uid).collection("items").where("read", "==", false).count().get(),
  ]);
  return {
    wishlist: wishlistSnap.data().count,
    cart: cartSnap.data().count,
    unreadNotifications: notifSnap.data().count,
  };
}

export default async function DashboardHome() {
  const session = await verifySession();
  const [user, counts] = await Promise.all([
    getCurrentUser(),
    getCounts(session.uid),
  ]);


  return (
    <div className="flex flex-col gap-10">
      {/* Welcome banner — sage gradient instead of pure cacao */}
      <div className="rounded-2xl px-8 py-10 text-white relative overflow-hidden bg-cacao"
        // style={{ background: "linear-gradient(135deg, #361515 0%, #4a2c17 50%, #5a3f1e 100%)" }}
        >
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "url('/line.png')", backgroundSize: "cover" }} />
        <div className="absolute top-0 right-0 w-32 h-32 bg-sage/10 rounded-full blur-3xl" />
        <h1 className="font-heading text-3xl md:text-4xl relative z-10">
          Hi, {user?.name?.split(" ")[0] ?? "there"} 
        </h1>
        <p className="text-white/50 text-sm mt-2 relative z-10">Welcome to your editte account</p>
        {!user?.emailVerified && (
          <div className="mt-5 inline-flex items-center gap-2 bg-rose/20 border border-rose/30 text-rose text-xs px-4 py-2 rounded-full relative z-10">
            ⚠ Email not verified
          </div>
        )}
      </div>

      {/* Summary cards — sage accents on count numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Link href="/dashboard/wishlist" className="bg-white rounded-xl border border-ink/5 p-5 hover:border-sage/30 hover:shadow-sm transition-all group text-center">
          <p className="text-2xl mb-2">♡</p>
          <p className="font-heading text-sage text-2xl font-numeric">{counts.wishlist}</p>
          <p className="text-xs text-ink/40 mt-1">Wishlist items</p>
        </Link>
        <Link href="/dashboard/cart" className="bg-white rounded-xl border border-ink/5 p-5 hover:border-sage/30 hover:shadow-sm transition-all text-center">
          <p className="text-2xl mb-2">◻</p>
          <p className="font-heading text-sage text-2xl font-numeric">{counts.cart}</p>
          <p className="text-xs text-ink/40 mt-1">Cart items</p>
        </Link>
        <Link href="/dashboard/orders" className="bg-white rounded-xl border border-ink/5 p-5 hover:border-sage/30 hover:shadow-sm transition-all text-center">
          <p className="text-2xl mb-2">📦</p>
          <p className="font-heading text-cacao text-2xl font-numeric">0</p>
          <p className="text-xs text-ink/40 mt-1">Active orders</p>
        </Link>
        <Link href="/dashboard/notifications" className="bg-white rounded-xl border border-ink/5 p-5 hover:border-sage/30 hover:shadow-sm transition-all text-center">
          <p className="text-2xl mb-2">🔔</p>
          <p className="font-heading text-sage text-2xl font-numeric">{counts.unreadNotifications}</p>
          <p className="text-xs text-ink/40 mt-1">Unread</p>
        </Link>
      </div>

      {/* Profile completion — sage button instead of cacao */}
      {(!user?.phone || !user?.dob) && (
        <div className="rounded-xl border border-sage/20 bg-sage/5 px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="font-heading text-cacao text-base">Complete your profile</p>
            <p className="text-ink/50 text-sm mt-1">Add your phone number and date of birth for a better experience</p>
          </div>
          <Link href="/dashboard/settings" className="shrink-0 bg-sage text-cacao text-xs tracking-[0.15em] uppercase px-6 py-3 hover:bg-cacao hover:text-white transition-colors">
            Update Profile
          </Link>
        </div>
      )}
    </div>
  );
}
