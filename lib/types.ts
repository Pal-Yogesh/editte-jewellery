// ─── Shared domain types ──────────────────────────────────────────────────────

export interface Address {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  isDefault: boolean;
  createdAt: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  image: string;
  description?: string;
  inStock: boolean;
}

export interface WishlistItem {
  id: string;
  productId: string;
  name: string;
  image: string;
  price: number;
  category: string;
  addedAt: number;
}

export interface CartItem {
  id: string;
  productId: string;
  name: string;
  image: string;
  price: number;
  quantity: number;
  category: string;
  addedAt: number;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: "order" | "wishlist" | "promo" | "account";
  read: boolean;
  createdAt: number;
  link?: string;
}

export interface SupportTicket {
  id: string;
  uid: string;
  userEmail: string;
  userName: string;
  subject: string;
  message: string;
  category: "order" | "return" | "payment" | "other";
  status: "open" | "in_progress" | "closed";
  attachmentURLs: string[];
  createdAt: number;
  updatedAt: number;
  adminNote?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  image: string;
  price: number;
  quantity: number;
  category: string;
  /** Vendor who owns this line item — set at checkout for sales reporting. */
  vendorId?: string;
  sku?: string;
}

export interface Order {
  id: string;
  uid: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  items: OrderItem[];
  subtotal: number;
  /** GST amount included in total (3% of subtotal). */
  gst?: number;
  /** Amount paid via Razorpay = subtotal + gst. Shipping is not charged. */
  total: number;
  currency: string;
  status: "paid" | "failed" | "pending";
  userEmail: string;
  userName: string;
  address?: string;
  createdAt: number;
  invoiceNumber: string;
  /** One shipment per vendor in the order — docs in the `shipments` collection. */
  shipmentIds?: string[];
  /** Least-progressed status across this order's shipments. */
  shipmentStatus?: ShipmentStatus;
  /** Total already refunded for this order (rupees). Caps further refunds. */
  refundedAmount?: number;
  // Legacy single-shipment fields (orders placed before per-vendor shipments)
  awb?: string;
  courierName?: string;
  shiprocketOrderId?: number;
  shiprocketShipmentId?: number;
  shippingAddress?: ShippingAddress;
}

export interface ShippingAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

/**
 * Lifecycle of one vendor package:
 *  pending   → couldn't be sent to Shiprocket yet (no vendor pickup, API error)
 *  created   → Shiprocket order exists; waiting for the vendor to pack
 *  booked    → vendor clicked "Ready to ship": courier assigned, AWB + pickup + label
 *  in_transit / out_for_delivery / delivered → updated by the Shiprocket webhook
 *  cancelled, rto (returned to vendor), failed (booking error — retry from admin)
 */
export type ShipmentStatus =
  | "pending"
  | "created"
  | "booked"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rto"
  | "failed";

export interface ShipmentEvent {
  status: ShipmentStatus;
  /** Raw courier status from Shiprocket, e.g. "REACHED AT DESTINATION HUB". */
  label?: string;
  note?: string;
  at: number;
}

export interface Shipment {
  id: string;
  orderId: string;
  invoiceNumber: string;
  uid: string;
  vendorId: string;
  items: OrderItem[];
  /** Value of this vendor's items — sent to Shiprocket as the declared value. */
  subtotal: number;
  weightKg: number;
  dimensionsCm: { length: number; breadth: number; height: number };
  shippingAddress: ShippingAddress;
  customerEmail: string;
  /** Shiprocket pickup location name of the vendor, empty if not registered. */
  pickupLocation: string;
  /** The `order_id` we send Shiprocket; unique per shipment. */
  channelOrderId: string;
  status: ShipmentStatus;
  note?: string;
  shiprocketOrderId?: number;
  shiprocketShipmentId?: number;
  awb?: string;
  courierId?: number;
  courierName?: string;
  labelUrl?: string;
  pickupScheduledDate?: string;
  /**
   * Freight Shiprocket charges for this package. Shipping is free for the
   * customer, so the vendor owes this amount to the platform.
   */
  shippingCharge?: number;
  shippingChargePaidBy: "vendor";
  history: ShipmentEvent[];
  createdAt: number;
  updatedAt: number;
  bookedAt?: number;
  deliveredAt?: number;
  cancelledAt?: number;
  /** True once the package's items have been returned to stock. */
  restocked?: boolean;
  /** Razorpay refund id issued when this package was auto-refunded. */
  refundId?: string;
  /** Amount owed/refunded for this package (rupees). */
  refundAmount?: number;
  /**
   * processed      — Razorpay refund issued (UAT auto-refund).
   * manual_pending — cancelled; refund to be issued manually (default on live).
   * failed         — auto-refund attempt failed; handle manually.
   */
  refundStatus?: "processed" | "manual_pending" | "failed";
}

// ─── CMS Content types ────────────────────────────────────────────────────────

export type ItemStatus = "published" | "draft";

export interface HeroSlide {
  id: string;
  url: string;
  alt: string;
  order: number;
  status: ItemStatus;
}

export interface HeroContent {
  slides: HeroSlide[];
  intervalMs: number;
  status: "published" | "draft";
  updatedAt: number;
  updatedBy: string;
}

export interface NewArrivalItem {
  id: string;
  name: string;
  price: number;
  category: string;
  image: string;
  order: number;
  status: ItemStatus;
}

export interface NewArrivalsContent {
  items: NewArrivalItem[];
  status: "published" | "draft";
  updatedAt: number;
  updatedBy: string;
}

export interface SponsoredSlide {
  id: string;
  title: string;
  image: string;
  order: number;
  status: ItemStatus;
}

export interface SponsoredContent {
  slides: SponsoredSlide[];
  status: "published" | "draft";
  updatedAt: number;
  updatedBy: string;
}

export interface MediaFile {
  id: string;
  filename: string;
  url: string;
  storagePath: string;
  type: string;
  size: number;
  uploadedBy: string;
  createdAt: number;
}
