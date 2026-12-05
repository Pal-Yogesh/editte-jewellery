import "server-only";
import Razorpay from "razorpay";

/**
 * Shared Razorpay client. Built lazily so the env vars are read at request
 * time (not at build), matching the checkout routes.
 */
let client: Razorpay | null = null;

export function razorpay(): Razorpay {
  if (!client) {
    client = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID_TEST!,
      key_secret: process.env.RAZORPAY_KEY_SECRET_TEST!,
    });
  }
  return client;
}

export interface RefundResult {
  id: string;
  amount: number; // paise
  status: string;
}

/**
 * Refunds `amountRupees` against a captured payment. Razorpay is the source of
 * truth for how much is refundable, so an over-refund throws here rather than
 * silently succeeding.
 */
export async function refundPayment(
  paymentId: string,
  amountRupees: number,
  notes: Record<string, string> = {}
): Promise<RefundResult> {
  const amountPaise = Math.round(amountRupees * 100);
  const refund = await razorpay().payments.refund(paymentId, {
    amount: amountPaise,
    speed: "normal",
    notes,
  });
  return {
    id: refund.id as string,
    amount: Number(refund.amount),
    status: refund.status as string,
  };
}
