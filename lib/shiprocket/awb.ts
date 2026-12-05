import "server-only";
import { shiprocketPost } from "./client";
import type { AssignAwbResponse, GeneratePickupResponse } from "./types";

/**
 * Assigns a courier to a shipment and returns its AWB (tracking number).
 * This is the step that actually books the courier and debits the
 * Shiprocket wallet.
 */
export async function assignAwb(
  shipmentId: number,
  courierId?: number
): Promise<AssignAwbResponse> {
  return shiprocketPost<AssignAwbResponse>("courier/assign/awb", {
    shipment_id: shipmentId,
    ...(courierId ? { courier_id: courierId } : {}),
  });
}

/** Asks the assigned courier to come and collect the package from the vendor. */
export async function generatePickup(
  shipmentId: number
): Promise<GeneratePickupResponse> {
  return shiprocketPost<GeneratePickupResponse>("courier/generate/pickup", {
    shipment_id: [shipmentId],
  });
}
