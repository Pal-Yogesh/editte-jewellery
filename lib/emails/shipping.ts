import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { resend, FROM } from "@/lib/resend";
import type { OrderItem, Shipment } from "@/lib/types";

const money = (n: number) => `₹${(n ?? 0).toLocaleString("en-IN")}`;

/** Shiprocket's public tracking page (kept local to avoid an import cycle). */
const trackingUrl = (awb: string) => `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;

function layout(title: string, inner: string): string {
  return `<div style="font-family:Georgia,'Times New Roman',serif;max-width:600px;margin:0 auto;background:#f9f5f1;padding:40px 24px;color:#361515;">
    <h1 style="font-size:26px;margin:0 0 2px;">editte</h1>
    <p style="color:#888;font-size:12px;margin:0 0 28px;">Fine Jewellery Collective</p>
    <h2 style="font-size:19px;margin:0 0 14px;">${title}</h2>
    ${inner}
    <p style="font-size:11px;color:#bbb;margin-top:28px;border-top:1px solid #ede2c3;padding-top:14px;">editte — India&rsquo;s first jewellery makers collective</p>
  </div>`;
}

function itemsTable(items: OrderItem[]): string {
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:7px 0;border-bottom:1px solid #ede2c3;">${i.name}</td>
        <td style="padding:7px 0;border-bottom:1px solid #ede2c3;text-align:center;">${i.quantity}</td>
        <td style="padding:7px 0;border-bottom:1px solid #ede2c3;text-align:right;">${money(i.price * i.quantity)}</td>
      </tr>`
    )
    .join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:6px 0 18px;">
    <tr style="border-bottom:2px solid #361515;">
      <td style="padding:6px 0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#888;">Item</td>
      <td style="padding:6px 0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#888;text-align:center;">Qty</td>
      <td style="padding:6px 0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#888;text-align:right;">Total</td>
    </tr>
    ${rows}
  </table>`;
}

/** Admin recipients: ADMIN_NOTIFY_EMAIL (comma-separated) or all role=admin users. */
async function adminEmails(): Promise<string[]> {
  const override = (process.env.ADMIN_NOTIFY_EMAIL ?? "").trim();
  if (override) return override.split(",").map((s) => s.trim()).filter(Boolean);
  const snap = await adminDb.collection("users").where("role", "==", "admin").get();
  return [...new Set(snap.docs.map((d) => (d.data().email as string) ?? "").filter(Boolean))];
}

async function vendorContact(vendorId: string): Promise<{ email: string; name: string } | null> {
  if (!vendorId) return null;
  const d = (await adminDb.collection("vendors").doc(vendorId).get()).data();
  const email = (d?.email as string) ?? "";
  if (!email) return null;
  return { email, name: (d?.profile?.brandName as string) || email };
}

async function send(to: string | string[], subject: string, html: string): Promise<void> {
  await resend.emails.send({ from: FROM, to, subject, html }).catch((err) =>
    console.error("Email send failed:", subject, err)
  );
}

/**
 * After a successful payment: tell each vendor they have a package to pack, and
 * tell the admin a new order came in. (The customer already gets the order
 * confirmation email from the checkout route.) Never throws.
 */
export async function notifyNewOrder(input: {
  invoiceNumber: string;
  customerName: string;
  total: number;
  items: OrderItem[];
}): Promise<void> {
  try {
    const byVendor = new Map<string, OrderItem[]>();
    for (const it of input.items) {
      const key = it.vendorId ?? "";
      byVendor.set(key, [...(byVendor.get(key) ?? []), it]);
    }

    await Promise.all(
      [...byVendor.entries()].map(async ([vendorId, items]) => {
        const v = await vendorContact(vendorId);
        if (!v) return;
        const body = `<p style="font-size:14px;color:#555;line-height:1.6;">Hi ${v.name}, you have a new order <strong>${input.invoiceNumber}</strong> to pack and ship.</p>
          ${itemsTable(items)}
          <p style="font-size:13px;color:#555;line-height:1.6;">Log in to your vendor dashboard, review the order, and click <strong>Ready to ship</strong> to book the courier and print the label.</p>`;
        await send(v.email, `New order to pack — ${input.invoiceNumber} | editte`, layout("You have a new order ✦", body));
      })
    );

    const admins = await adminEmails();
    if (admins.length) {
      const body = `<p style="font-size:14px;color:#555;line-height:1.6;">A new order <strong>${input.invoiceNumber}</strong> was placed by ${input.customerName} for <strong>${money(input.total)}</strong>.</p>
        ${itemsTable(input.items)}
        <p style="font-size:13px;color:#555;line-height:1.6;">${byVendor.size} vendor package(s) created and sent to Shiprocket. Vendors have been notified to pack.</p>`;
      await send(admins, `New order — ${input.invoiceNumber} | editte admin`, layout("New order placed", body));
    }
  } catch (err) {
    console.error("notifyNewOrder failed:", err);
  }
}

/**
 * After a package is booked ("Ready to ship"): email the customer, the vendor,
 * and the admin with courier / AWB / label details. Never throws.
 */
export async function notifyShipmentBooked(s: Shipment): Promise<void> {
  try {
    const track = s.awb ? trackingUrl(s.awb) : "";
    const facts = `<table style="width:100%;font-size:13px;color:#555;border-collapse:collapse;margin:6px 0 18px;">
      <tr><td style="padding:4px 0;color:#888;">Courier</td><td style="padding:4px 0;text-align:right;">${s.courierName ?? "—"}</td></tr>
      <tr><td style="padding:4px 0;color:#888;">AWB / Tracking</td><td style="padding:4px 0;text-align:right;">${s.awb ?? "—"}</td></tr>
    </table>`;

    // Customer
    if (s.customerEmail) {
      const body = `<p style="font-size:14px;color:#555;line-height:1.6;">Good news — your order <strong>${s.invoiceNumber}</strong> is packed and handed to the courier.</p>
        ${facts}
        ${track ? `<p style="font-size:13px;"><a href="${track}" style="color:#361515;">Track your shipment →</a></p>` : ""}`;
      await send(s.customerEmail, `Your order ${s.invoiceNumber} has shipped | editte`, layout("Your order is on its way ✦", body));
    }

    // Vendor
    const v = await vendorContact(s.vendorId);
    if (v) {
      const body = `<p style="font-size:14px;color:#555;line-height:1.6;">Order <strong>${s.invoiceNumber}</strong> is booked. Print the label and hand the parcel to ${s.courierName ?? "the courier"} at pickup.</p>
        ${facts}
        ${s.labelUrl ? `<p style="font-size:13px;"><a href="${s.labelUrl}" style="color:#361515;">Download shipping label →</a></p>` : ""}
        <p style="font-size:12px;color:#888;line-height:1.6;">Freight ${money(s.shippingCharge ?? 0)} will be deducted from your payout.</p>`;
      await send(v.email, `Order ${s.invoiceNumber} booked — print label | editte`, layout("Courier booked ✦", body));
    }

    // Admin
    const admins = await adminEmails();
    if (admins.length) {
      const body = `<p style="font-size:14px;color:#555;line-height:1.6;">Order <strong>${s.invoiceNumber}</strong> has been booked with a courier.</p>
        ${facts}
        <p style="font-size:13px;color:#555;">Freight (vendor): <strong>${money(s.shippingCharge ?? 0)}</strong></p>`;
      await send(admins, `Order ${s.invoiceNumber} booked | editte admin`, layout("Order booked", body));
    }
  } catch (err) {
    console.error("notifyShipmentBooked failed:", err);
  }
}
