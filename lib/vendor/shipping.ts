import "server-only";

import { addPickupLocation, listPickupLocations } from "@/lib/shiprocket/pickup";
import type { VendorPickupAddress, VendorShipping } from "@/lib/vendor/types";

/**
 * Shiprocket pickup names must be unique and can't be edited or reused for a
 * different address. Including the pincode gives a changed address a new
 * name, and re-registering the same address finds the existing one.
 * Max length on Shiprocket is 36 characters.
 */
function pickupName(vendorId: string, pincode: string): string {
  return `v_${vendorId}_${pincode}`.slice(0, 36);
}

/**
 * Registers (or re-registers) a vendor's pickup address with Shiprocket.
 * Best-effort: never throws. On failure it returns `registrationFailed: true`
 * with Shiprocket's reason so the admin can fix the address and retry.
 */
export async function registerVendorWarehouse(
  vendorId: string,
  brandName: string,
  pickupAddress: VendorPickupAddress,
): Promise<VendorShipping> {
  const locationName = pickupName(vendorId, pickupAddress.pincode);

  const success = (): VendorShipping => ({
    shiprocketPickupLocation: locationName,
    registeredAt: new Date().toISOString(),
    registrationFailed: false,
    registrationError: null,
  });

  try {
    const existing = await listPickupLocations();
    if (existing.some((p) => p.pickup_location === locationName)) {
      return success();
    }

    const response = await addPickupLocation({
      pickup_location: locationName,
      name: brandName,
      email: "noreply@editte.in",
      phone: pickupAddress.phone.replace(/\D/g, "").slice(-10),
      address: pickupAddress.line1,
      address_2: pickupAddress.line2 || "",
      city: pickupAddress.city,
      state: pickupAddress.state,
      country: "India",
      pin_code: pickupAddress.pincode,
    });

    if (!response.success && !response.pickup_id) {
      throw new Error("Shiprocket did not confirm pickup location creation.");
    }
    return success();
  } catch (err) {
    console.error("Shiprocket pickup registration failed:", err);
    return {
      shiprocketPickupLocation: null,
      registeredAt: null,
      registrationFailed: true,
      registrationError: err instanceof Error ? err.message : "Unknown error",
    };
  }
}
