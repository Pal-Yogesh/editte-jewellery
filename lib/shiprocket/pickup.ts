import "server-only";
import { shiprocketGet, shiprocketPost } from "./client";
import type { AddPickupPayload, AddPickupResponse } from "./types";

export async function addPickupLocation(
  payload: AddPickupPayload
): Promise<AddPickupResponse> {
  return shiprocketPost<AddPickupResponse>(
    "settings/company/addpickup",
    payload
  );
}

export type PickupLocation = {
  pickup_location: string;
  pin_code: string;
  /** 1 = phone number verified in the Shiprocket panel. */
  phone_verified: number;
};

/** Every pickup location on the Shiprocket account. */
export async function listPickupLocations(): Promise<PickupLocation[]> {
  const res = await shiprocketGet<{ data?: { shipping_address?: PickupLocation[] } }>(
    "settings/company/pickup"
  );
  return res.data?.shipping_address ?? [];
}
