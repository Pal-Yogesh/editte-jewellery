# Shipping (Shiprocket) — project memory

Read this first when resuming shipping work. It records what is built, why,
and what is left. Update the "Status" and "Left to do" sections as work lands.

## Two apps, two folders

| Folder | Branch | Port | What |
|---|---|---|---|
| `jewellery-testing/new-jewellery` | `main` | 3000 | Customer storefront + `/admin` orders panel |
| `jewellery-testing/new-jewellery-vendor` | `admin-vendor` | 3001 | Vendor portal + vendor-approval admin |

- Same GitHub repo (`Pal-Yogesh/editta-jewellery`), but the two branches share
  **no history**. They are separate apps. Never merge one into the other.
- `new-jewellery-vendor` is a `git worktree` of the same repo. Switch apps by
  changing folder, not by `git checkout`.
- `new-jewellery-vendor/.env` is a symlink to `new-jewellery/.env` (one env file).
- Both apps use the **same Firebase project**. The `shipments` collection is
  written by the storefront and read by the vendor app.
- Old copy `jewellery-testing/admin-vendor/editte-jewellery` is outdated. Ignore it.
- Shipping provider is **Shiprocket only**. iThink was removed from both apps.
- Next.js 16: route handler `params` is a Promise (`await params`). Read
  `node_modules/next/dist/docs/` before writing routes (AGENTS.md rule).

## Business decisions (agreed with client)

- **Courier booking:** standard marketplace flow. At payment the package is
  only *created* in Shiprocket; the courier is booked when the vendor clicks
  **Ready to ship**.
- **Shipping charge:** always free for the customer. The freight is paid by the
  **vendor** to the platform (deducted from payout). Stored per package as
  `shippingCharge` + `shippingChargePaidBy: "vendor"`. Razorpay charges
  products + GST only (`calcPayableTotal`).
- **Courier choice:** cheapest courier with Shiprocket rating ≥ 3/5; if no
  courier on the lane has a rating, the cheapest overall (`pickCourier`).
- **One package per vendor:** a multi-vendor cart becomes one Shiprocket order
  per vendor, each picked up from that vendor's address.

## End-to-end flow

1. **Vendor approved** (vendor app admin) → `registerVendorWarehouse` adds the
   vendor's pickup address in Shiprocket (`settings/company/addpickup`). Name
   `v_<vendorId>_<pincode>` (max 36 chars), saved on the vendor as
   `shipping.shiprocketPickupLocation`. Changed address → new name (Shiprocket
   pickups can't be edited). Failure → `registrationFailed: true` +
   `registrationError`; admin sees a **Register pickup with Shiprocket** button.
2. **Cart** → shipping estimate per vendor via `courier/serviceability`
   (shown only; not charged).
3. **Payment** (Razorpay) → `POST /api/checkout/verify`:
   - order doc id = Razorpay payment id → retries/refreshes don't duplicate
     orders or stock decrements (`create()` + "already exists" check);
   - stock decremented, cart cleared;
   - `createShipmentsForOrder` → one `shipments` doc per vendor, each pushed
     to Shiprocket `orders/create/adhoc` → status `created`
     (or `pending` + `note` if vendor pickup missing / API error).
4. **Vendor clicks Ready to ship** (vendor app Orders tab) →
   `POST /api/vendor/shipments/[id]/ready` (vendor app) forwards
   server-to-server to storefront `POST /api/shipments/[id]/book` with header
   `x-internal-key: INTERNAL_API_KEY` and `{ vendorId }`. `bookShipment`:
   serviceability → `pickCourier` → `courier/assign/awb` → `courier/generate/pickup`
   → `courier/generate/label`. Saves `awb`, `courierName`, `shippingCharge`,
   `pickupScheduledDate`, `labelUrl` → status `booked`. Each step is skipped if
   already done, so retry resumes. 60 s lock against double clicks.
   **This debits the Shiprocket wallet.**
5. **Tracking** → Shiprocket POSTs every scan to `/api/webhooks/shipping`
   (token in `x-api-key` = `SHIPPING_WEBHOOK_TOKEN`). `applyTrackingUpdate`
   maps status (`mapShiprocketStatus`), never moves a package backwards,
   ignores duplicate scans, updates the order's aggregate `shipmentStatus`,
   and adds a customer notification. Unknown AWBs → 200 `matched:false`.
   URL must not contain "shiprocket"/"sr"/"kr" (Shiprocket rejects it).
6. **Customer My Orders** → one status block per package, AWB + tracking link
   (`https://shiprocket.co/tracking/<awb>`); live tracking API only for moving
   packages (max 5).

Shipment statuses: `pending → created → booked → in_transit → out_for_delivery
→ delivered`, plus `failed` (retry), `cancelled`, `rto` (returned to vendor).
Order `shipmentStatus` = least-progressed non-cancelled package.

## Files

**Storefront (`new-jewellery`, main)**
- `lib/shipments.ts` — all shipment logic (create, push, book, webhook update,
  status mapping, courier pick, notifications)
- `lib/shiprocket/` — API client: `client.ts` (token cached 9 days),
  `order.ts`, `awb.ts` (assign AWB, generate pickup), `label.ts`, `rate.ts`,
  `tracking.ts`, `manifest.ts`, `cancel.ts`, `pickup.ts`, `types.ts`
- `app/api/checkout/verify/route.ts` — payment → order → shipments
- `app/api/shipments/[id]/book/route.ts` — book courier (internal key or admin session)
- `app/api/shipments/[id]/cancel/route.ts` — cancel + refund one package (admin session only)
- `app/api/webhooks/shipping/route.ts` — Shiprocket tracking webhook
- `app/(dashboard)/dashboard/orders/page.tsx` — customer per-package status (font-numeric, cleaned)
- `app/admin/(panel)/orders/page.tsx` — admin per-order packages: status, AWB, courier,
  **freight per order + total**, label, Book/Retry button, Cancel button (flag-gated)
- `app/admin/(panel)/orders/RetryBookingButton.tsx`, `CancelShipmentButton.tsx` — client actions
- `app/admin/(panel)/page.tsx` — admin home: Quick Access removed; Recent Orders now shows
  fulfilment (shipment) status, not just payment
- `lib/razorpay.ts` — shared Razorpay client + `refundPayment`
- `lib/emails/shipping.ts` — `notifyNewOrder` (vendor-of-the-product + admin, per-vendor items only)
  and `notifyShipmentBooked` (customer + vendor + admin)
- `lib/types.ts` — `Shipment`, `ShipmentStatus`, `ShipmentEvent`, `ShippingAddress`,
  cancel/refund fields (`cancelledAt`, `restocked`, `refundId`, `refundAmount`, `refundStatus`),
  order `refundedAmount`
- `lib/pricing.ts` — GST 3%, min weight 0.5 kg, default box 15×12×8 cm
- `scripts/*.mjs` — ops/test helpers (run with `node --env-file=.env`): `list-pickups`,
  `check-vendor-pickups`, `check-payment`, `set-vendor-pickup`, `delete-order`,
  `delete-legacy-orders`. Vendor app: `set-vendor-password`.

**Vendor app (`new-jewellery-vendor`, admin-vendor)**
- `lib/vendor/shipping.ts` — pickup registration (reuses existing location)
- `lib/shiprocket/client.ts` — adds `shiprocketGet`, real Shiprocket error text
- `lib/shiprocket/pickup.ts` — add + list pickup locations
- `app/api/vendor/shipments/route.ts` — vendor's package list + summary
- `app/api/vendor/shipments/[id]/ready/route.ts` — Ready to ship → storefront
- `app/vendor/dashboard/orders-panel.tsx` — Orders tab UI
- `app/api/admin/vendors/[id]/route.ts` — `action: "register_shipping"`
- `app/_admin/admin-dashboard.tsx` — pickup status + register button

## Env (`new-jewellery/.env`, shared by both apps)

| Key | Purpose |
|---|---|
| `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD` | Shiprocket API user (login verified working) |
| `SHIPPING_WEBHOOK_TOKEN` | Same value set in Shiprocket → Settings → API → Webhooks |
| `INTERNAL_API_KEY` | Vendor app → storefront booking calls |
| `STOREFRONT_URL` | Storefront base URL for the vendor app (`http://localhost:3000` locally) |
| `RAZORPAY_KEY_ID_TEST`, `RAZORPAY_KEY_SECRET_TEST` | Razorpay test keys (server) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | **Must equal `RAZORPAY_KEY_ID_TEST`** — the browser opens the modal with this; a mismatch gives "Something went wrong". |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook secret (not used yet) |
| `AUTO_REFUND_ENABLED` | `"true"` only in UAT → cancel issues a real Razorpay refund. Leave UNSET on live → refund recorded `manual_pending`, handled by hand. |
| `ENABLE_CANCEL_REFUND_UI` | `"true"` shows the admin "Cancel + refund" button. Default hidden; cancel/refund flow is fully built but shelved. |
| `ADMIN_NOTIFY_EMAIL` | Optional. Comma-separated admin inbox(es) for order/shipping emails. If unset, all `role==admin` users are emailed. |

Never commit `.env` (gitignored). `.env` is shared by both apps.

## Status

- [x] Storefront: per-vendor shipments, idempotent verify, booking endpoint,
      webhook, customer per-package view
- [x] Vendor app: Orders tab + Ready to ship, pickup registration fix, admin
      register-pickup button, env-example updated
- [x] iThink removed from both apps
- [x] Both apps `next build` pass
- [x] Admin `/admin/orders`: per-package view, AWB/courier/label, freight per order + total,
      Book/Retry. Admin home cleaned (Quick Access removed, fulfilment status in Recent Orders).
- [x] Cancel + refund flow built (Shiprocket cancel → restock → capped refund → status → notify),
      refund non-fatal, UAT-gated (`AUTO_REFUND_ENABLED`), button hidden (`ENABLE_CANCEL_REFUND_UI`).
- [x] Email notifications: new order → vendor (own items only) + admin; booked → customer + vendor + admin.
- [x] `font-numeric` + readability pass on admin orders, admin home, customer orders.
- [x] **Tested end-to-end with a REAL order + REAL booking** (AWB 1319462703996, Xpressbees,
      freight ₹57.72) and faked webhook scans in_transit → out_for_delivery → delivered.
- [x] Committed (this session).

### Session 2 notes
- Razorpay modal "Something went wrong" was a wrong `NEXT_PUBLIC_RAZORPAY_KEY_ID` (must equal the
  server key id). Domestic test card `5267 3181 8797 5449` works; `4111…` is flagged international.
- Deleted 5 legacy test orders (no shipments docs) instead of backfilling.
- Created a verified Shiprocket pickup **`Home` / 244105**; repointed test vendors
  `ZK3FoDwj…` and `RKJZxYm…` (Aurelia) to it via `set-vendor-pickup.mjs` so booking works.
  The 3 original vendor pickups are still phone-unverified.
- Fake webhook scans only update OUR DB/notifications; Shiprocket's public page reflects real
  scans only. In prod, real courier scans drive the webhook automatically.

## Left to do

1. ~~Admin `/admin/orders` page~~ — DONE.
2. ~~Backfill old orders~~ — resolved by deleting the 5 legacy test orders.
3. ~~Cancel flow~~ — DONE (built, UAT-gated, button hidden).
4. **Vendor payout ledger (step 4, next):** per delivered package, net = subtotal − `shippingCharge`
   − commission. Accrue on `delivered`; vendor + admin views; manual "mark paid". Open decisions:
   commission rate (none stored yet), GST ownership (assume platform), manual payouts.
5. **OTP-based delivery (go-live):** enable in the Shiprocket panel (or via support) — works for
   prepaid, order value > ₹500, couriers Xpressbees/Delhivery/Bluedart/Amazon only. Nothing to
   build (we already pass the customer phone). If OTP must be guaranteed, change `pickCourier` to
   prefer those couriers.
6. Vendor data fixes: `VJNiShWX` approved but never registered; `rAa0qbJf` stale pincode;
   original 3 pickups phone-unverified. (Test vendors now use the verified `Home` pickup.)
7. Production: set the Shiprocket webhook URL to the live domain; on live leave `AUTO_REFUND_ENABLED`
   and `ENABLE_CANCEL_REFUND_UI` unset.
8. Optional: per-product dimensions (now fixed 15×12×8 cm); manifest for bulk handover.
9. Customer orders page still has a pre-existing `<img>` lint warning (not an error).

## Testing with ngrok

1. `ngrok http 3000`; set Shiprocket webhook URL to
   `https://<ngrok>/api/webhooks/shipping` + token. Update it whenever the
   free ngrok URL changes.
2. Register vendor pickups (admin, port 3001); verify phones in Shiprocket.
3. Buy a product → vendor Orders tab shows "To pack".
4. Ready to ship → AWB + label (~₹137 real wallet debit). Cancel in Shiprocket
   before pickup. Shiprocket has no sandbox.
5. Fake a scan:
   `curl -X POST https://<ngrok>/api/webhooks/shipping -H "x-api-key: <token>" -H "Content-Type: application/json" -d '{"awb":"<AWB>","current_status":"IN TRANSIT"}'`
