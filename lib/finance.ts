import "server-only";
import { adminDb } from "@/lib/firebase/admin";

/**
 * Admin finance data: sales totals and a list of customer payments for a
 * date range. Shared by the Finance page and its Excel export so
 * both always show the same numbers.
 *
 * Dates are calendar days in India time (IST, UTC+05:30).
 */

const IST = "+05:30";
const DAY_MS = 24 * 60 * 60 * 1000;

export type DateRange = { from: string; to: string }; // YYYY-MM-DD, inclusive

export type Transaction = {
  id: string;
  at: number;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  /** Rupees. */
  amount: number;
  /** GST included in the payment. */
  gst: number;
  status: string;
  /** Razorpay payment id (or order id if the payment never completed). */
  reference: string;
};

export type FinanceSummary = {
  grossSales: number;
  paidOrders: number;
  failedPayments: number;
  averageOrderValue: number;
};

export type FinanceData = {
  range: DateRange;
  summary: FinanceSummary;
  transactions: Transaction[];
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date (YYYY-MM-DD) in India time. */
export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function startOfDay(day: string): number {
  return new Date(`${day}T00:00:00${IST}`).getTime();
}

function shiftDay(day: string, days: number): string {
  return new Date(startOfDay(day) + days * DAY_MS + 5.5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** Preset ranges shown as quick links on the Finance page. */
export function presetRanges(): { label: string; range: DateRange }[] {
  const today = todayIST();
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastMonthEnd = shiftDay(monthStart, -1);
  const lastMonthStart = `${lastMonthEnd.slice(0, 7)}-01`;
  return [
    { label: "Today", range: { from: today, to: today } },
    { label: "Last 7 days", range: { from: shiftDay(today, -6), to: today } },
    { label: "This month", range: { from: monthStart, to: today } },
    { label: "Last month", range: { from: lastMonthStart, to: lastMonthEnd } },
    { label: "Last 12 months", range: { from: shiftDay(today, -364), to: today } },
  ];
}

/** Reads ?from=&to= (YYYY-MM-DD). Defaults to this month; swaps if reversed. */
export function parseRange(from?: string | null, to?: string | null): DateRange {
  const today = todayIST();
  const fallbackFrom = `${today.slice(0, 7)}-01`;
  let f = from && ISO_DAY.test(from) ? from : fallbackFrom;
  let t = to && ISO_DAY.test(to) ? to : today;
  if (f > t) [f, t] = [t, f];
  return { from: f, to: t };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getFinanceData(range: DateRange): Promise<FinanceData> {
  const start = startOfDay(range.from);
  const end = startOfDay(range.to) + DAY_MS; // exclusive

  const ordersSnap = await adminDb
    .collection("orders")
    .where("createdAt", ">=", start)
    .where("createdAt", "<", end)
    .get();

  const transactions: Transaction[] = [];
  let grossSales = 0;
  let paidOrders = 0;
  let failedPayments = 0;

  for (const doc of ordersSnap.docs) {
    const o = doc.data();
    const status = (o.status as string) ?? "pending";
    const total = Number(o.total) || 0;
    const gst = Number(o.gst) || 0;

    if (status === "paid") {
      grossSales += total;
      paidOrders += 1;
    } else if (status === "failed") {
      failedPayments += 1;
    }

    transactions.push({
      id: doc.id,
      at: Number(o.createdAt) || 0,
      invoiceNumber: (o.invoiceNumber as string) || doc.id,
      customerName: (o.userName as string) || "—",
      customerEmail: (o.userEmail as string) || "",
      amount: total,
      gst,
      status,
      reference: (o.razorpayPaymentId as string) || (o.razorpayOrderId as string) || "",
    });
  }

  transactions.sort((a, b) => b.at - a.at);

  return {
    range,
    summary: {
      grossSales: round2(grossSales),
      paidOrders,
      failedPayments,
      averageOrderValue: paidOrders ? round2(grossSales / paidOrders) : 0,
    },
    transactions,
  };
}

export const STATUS_LABEL: Record<string, string> = {
  paid: "Paid",
  failed: "Failed",
  pending: "Pending",
};

/** IST date-time string for tables and exports. */
export function formatDateTime(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
