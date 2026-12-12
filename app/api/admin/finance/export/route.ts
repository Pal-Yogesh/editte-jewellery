import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { formatDateTime, getFinanceData, parseRange, STATUS_LABEL } from "@/lib/finance";

/** Text cell: quoted, and guarded so Excel never runs it as a formula. */
function text(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** GET /api/admin/finance/export?from=YYYY-MM-DD&to=YYYY-MM-DD → CSV (opens in Excel). */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.uid || session.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const range = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
  const { summary, transactions } = await getFinanceData(range);

  const lines: string[] = [
    [text("Sales statement"), text(`${range.from} to ${range.to}`)].join(","),
    "",
    [text("Gross sales"), summary.grossSales].join(","),
    [text("Paid orders"), summary.paidOrders].join(","),
    [text("Failed payments"), summary.failedPayments].join(","),
    [text("Average order value"), summary.averageOrderValue].join(","),
    "",
    ["Date", "Invoice", "Customer", "Email", "Amount (INR)", "GST (INR)", "Status", "Reference"]
      .map(text)
      .join(","),
    ...transactions.map((t) =>
      [
        text(formatDateTime(t.at)),
        text(t.invoiceNumber),
        text(t.customerName),
        text(t.customerEmail),
        t.amount,
        t.gst,
        text(STATUS_LABEL[t.status] ?? t.status),
        text(t.reference),
      ].join(",")
    ),
  ];

  // BOM so Excel reads ₹ and names correctly; CRLF line endings for Excel.
  const body = "﻿" + lines.join("\r\n");
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-statement-${range.from}-to-${range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
