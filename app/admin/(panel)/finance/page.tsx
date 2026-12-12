import Link from "next/link";
import { verifyAdmin } from "@/lib/dal";
import {
  formatDateTime,
  getFinanceData,
  parseRange,
  presetRanges,
  STATUS_LABEL,
  type DateRange,
} from "@/lib/finance";

export const metadata = { title: "Finance — editte Admin" };

const PAGE_SIZE = 50;

function money(n: number) {
  const sign = n < 0 ? "−" : "";
  return `${sign}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function rangeQuery(range: DateRange, extra: Record<string, string> = {}) {
  return new URLSearchParams({ from: range.from, to: range.to, ...extra }).toString();
}

const STATUS_STYLE: Record<string, string> = {
  paid: "bg-sage/20 text-sage",
  failed: "bg-rose/20 text-rose",
  pending: "bg-sand text-cacao",
};

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  await verifyAdmin();
  const params = await searchParams;
  const range = parseRange(params.from, params.to);

  const { summary, transactions } = await getFinanceData(range);

  const pageCount = Math.max(1, Math.ceil(transactions.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pageCount);
  const rows = transactions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const presets = presetRanges();
  const listQuery = (extra: Record<string, string>) => `?${rangeQuery(range, extra)}`;

  const stats = [
    { label: "Total sales", value: money(summary.grossSales), note: "Paid orders, incl. GST", strong: true },
    { label: "Paid orders", value: summary.paidOrders.toLocaleString("en-IN") },
    { label: "Average order", value: money(summary.averageOrderValue) },
    { label: "Failed payments", value: summary.failedPayments.toLocaleString("en-IN") },
  ];

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-heading text-cacao text-3xl">Finance</h1>
          <p className="text-ink/50 text-sm mt-1 font-numeric">
            {range.from === range.to ? range.from : `${range.from} → ${range.to}`}
          </p>
        </div>
        <a
          href={`/api/admin/finance/export?${rangeQuery(range)}`}
          className="bg-cacao text-white text-xs tracking-[0.18em] uppercase px-5 py-3 hover:bg-sage hover:text-cacao transition-colors"
        >
          ↓ Download Excel
        </a>
      </div>

      {/* Date range */}
      <div className="bg-white rounded-xl border border-ink/10 p-5 flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => {
            const active = p.range.from === range.from && p.range.to === range.to;
            return (
              <Link
                key={p.label}
                href={`?${rangeQuery(p.range)}`}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  active
                    ? "bg-cacao text-white border-cacao"
                    : "border-ink/15 text-ink/60 hover:border-cacao hover:text-cacao"
                }`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] uppercase tracking-[0.12em] text-ink/50">
            From
            <input
              type="date"
              name="from"
              defaultValue={range.from}
              className="border border-ink/15 rounded-lg px-3 py-2 text-sm text-ink/80 normal-case tracking-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] uppercase tracking-[0.12em] text-ink/50">
            To
            <input
              type="date"
              name="to"
              defaultValue={range.to}
              className="border border-ink/15 rounded-lg px-3 py-2 text-sm text-ink/80 normal-case tracking-normal"
            />
          </label>
          <button
            type="submit"
            className="text-xs tracking-[0.15em] uppercase px-5 py-2.5 border border-cacao text-cacao hover:bg-cacao hover:text-white transition-colors"
          >
            Apply
          </button>
        </form>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`rounded-xl border p-5 ${s.strong ? "bg-cacao text-white border-cacao" : "bg-white border-ink/10"}`}
          >
            <p className={`text-xs ${s.strong ? "text-white/60" : "text-ink/40"}`}>{s.label}</p>
            <p className={`font-heading text-2xl font-numeric mt-1 ${s.strong ? "text-white" : "text-cacao"}`}>
              {s.value}
            </p>
            {s.note && (
              <p className={`text-[11px] mt-1 ${s.strong ? "text-white/50" : "text-ink/40"}`}>{s.note}</p>
            )}
          </div>
        ))}
      </div>

      {/* Payment history */}
      <div className="flex flex-col gap-4">
        <h2 className="font-heading text-cacao text-xl">
          Payment history{" "}
          <span className="text-ink/40 text-sm font-numeric">({transactions.length})</span>
        </h2>

        {rows.length === 0 ? (
          <div className="bg-white rounded-xl border border-ink/10 px-6 py-16 text-center">
            <p className="text-ink/50 text-sm">No transactions in this period</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-ink/10 overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-[0.1em] text-ink/40 border-b border-ink/10">
                  <th className="px-4 py-3 font-normal">Date</th>
                  <th className="px-4 py-3 font-normal">Invoice</th>
                  <th className="px-4 py-3 font-normal">Customer</th>
                  <th className="px-4 py-3 font-normal text-right">Amount</th>
                  <th className="px-4 py-3 font-normal">Status</th>
                  <th className="px-4 py-3 font-normal">Reference</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-ink/5 last:border-0">
                    <td className="px-4 py-3 text-ink/60 whitespace-nowrap font-numeric">{formatDateTime(t.at)}</td>
                    <td className="px-4 py-3 text-cacao font-numeric">{t.invoiceNumber}</td>
                    <td className="px-4 py-3">
                      <p className="text-ink/80">{t.customerName}</p>
                      {t.customerEmail && <p className="text-xs text-ink/40">{t.customerEmail}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-numeric whitespace-nowrap text-cacao">
                      {money(t.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${
                          STATUS_STYLE[t.status] ?? "bg-sand text-cacao"
                        }`}
                      >
                        {STATUS_LABEL[t.status] ?? t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink/40 font-mono break-all">{t.reference || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pageCount > 1 && (
          <div className="flex items-center justify-between text-sm text-ink/50">
            <span className="font-numeric">
              Page {page} of {pageCount}
            </span>
            <div className="flex gap-2">
              {page > 1 && (
                <Link href={listQuery({ page: String(page - 1) })} className="px-3 py-1.5 border border-ink/15 hover:border-cacao hover:text-cacao">
                  ← Previous
                </Link>
              )}
              {page < pageCount && (
                <Link href={listQuery({ page: String(page + 1) })} className="px-3 py-1.5 border border-ink/15 hover:border-cacao hover:text-cacao">
                  Next →
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
