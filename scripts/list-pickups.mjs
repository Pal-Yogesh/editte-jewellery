// List all Shiprocket pickup locations (name, pincode, phone, verified).
//   node --env-file=.env scripts/list-pickups.mjs
const BASE = "https://apiv2.shiprocket.in/v1/external";

const login = await fetch(`${BASE}/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    email: process.env.SHIPROCKET_EMAIL,
    password: process.env.SHIPROCKET_PASSWORD,
  }),
});
const auth = await login.json();
if (!auth.token) {
  console.error("Login failed:", auth);
  process.exit(1);
}

const res = await fetch(`${BASE}/settings/company/pickup`, {
  headers: { Authorization: `Bearer ${auth.token}` },
});
const data = await res.json();
const list = data?.data?.shipping_address ?? [];

console.log(`\nPickup locations: ${list.length}\n`);
for (const p of list) {
  const verified = p.phone_verified === 1 || p.phone_verified === true ? "✅ verified" : "❌ unverified";
  console.log(
    `${verified}  name="${p.pickup_location}"  pin=${p.pin_code}  phone=${p.phone}  city=${p.city}`
  );
}
console.log("");
process.exit(0);
