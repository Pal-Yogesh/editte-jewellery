import { NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { getAdminSession } from "@/lib/auth/admin";
import { VENDOR_COLLECTION, getVendorById } from "@/lib/auth/vendor";
import { serializeVendor } from "@/lib/vendor/serialize";
import { registerVendorWarehouse } from "@/lib/vendor/shipping";
import { sendVendorRejectionEmail } from "@/lib/resend";

type Params = { params: Promise<{ id: string }> };

type PatchBody = {
  action?: "approve" | "reject" | "register_shipping";
  reason?: string;
};

export async function GET(_request: Request, { params }: Params) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const { id } = await params;
  const vendor = await getVendorById(id);
  if (!vendor) {
    return NextResponse.json({ message: "Vendor not found." }, { status: 404 });
  }

  return NextResponse.json({ vendor: await serializeVendor(vendor) }, { status: 200 });
}

export async function PATCH(request: Request, { params }: Params) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const { id } = await params;

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ message: "Invalid request body." }, { status: 400 });
  }

  const vendor = await getVendorById(id);
  if (!vendor) {
    return NextResponse.json({ message: "Vendor not found." }, { status: 404 });
  }

  const now = new Date().toISOString();

  if (body.action === "approve") {
    // Register the vendor's pickup address with Shiprocket so their orders
    // can be shipped. Best-effort: approval succeeds even if Shiprocket is
    // down — shipping.registrationFailed flags it for retry.
    const shipping = await registerVendorWarehouse(
      vendor.vendorId,
      vendor.profile.brandName || "Vendor",
      vendor.pickupAddress
    );

    await db.collection(VENDOR_COLLECTION).doc(id).update({
      status: "approved",
      rejectionReason: null,
      approvedAt: now,
      approvedBy: admin.adminId,
      shipping,
      updatedAt: now,
    });
  } else if (body.action === "register_shipping") {
    // Retry Shiprocket pickup registration (e.g. after fixing the address).
    if (vendor.status !== "approved") {
      return NextResponse.json(
        { message: "Only approved vendors can be registered for shipping." },
        { status: 400 }
      );
    }
    const shipping = await registerVendorWarehouse(
      vendor.vendorId,
      vendor.profile.brandName || "Vendor",
      vendor.pickupAddress
    );
    await db.collection(VENDOR_COLLECTION).doc(id).update({ shipping, updatedAt: now });
    const updated = await getVendorById(id);
    return NextResponse.json(
      {
        message: shipping.registrationFailed
          ? `Shiprocket registration failed: ${shipping.registrationError ?? "unknown error"}`
          : "Pickup address registered with Shiprocket.",
        vendor: updated ? await serializeVendor(updated) : null,
      },
      { status: shipping.registrationFailed ? 502 : 200 }
    );
  } else if (body.action === "reject") {
    const reason = body.reason?.trim() || "Not specified.";
    await db.collection(VENDOR_COLLECTION).doc(id).update({
      status: "rejected",
      rejectionReason: reason,
      approvedAt: null,
      approvedBy: null,
      updatedAt: now,
    });

    // Send rejection email to vendor (best-effort)
    try {
      await sendVendorRejectionEmail(
        vendor.email,
        vendor.profile.brandName || "Vendor",
        reason
      );
    } catch {
      // Email failure should not block the rejection
    }
  } else {
    return NextResponse.json(
      { message: "action must be 'approve', 'reject' or 'register_shipping'." },
      { status: 400 }
    );
  }

  const updated = await getVendorById(id);
  return NextResponse.json(
    {
      message: `Vendor ${body.action}d.`,
      vendor: updated ? await serializeVendor(updated) : null,
    },
    { status: 200 }
  );
}
