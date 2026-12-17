import Link from "next/link";
import { AdminHeader } from "@/components/admin-header";
import { buttonClass } from "@/components/ui/button";
import type { Me, Order } from "@/lib/api";
import { birr } from "@/lib/money";
import { loadAuthed } from "@/lib/server";

export const metadata = { title: "Sales · QR Menu" };

type ItemSales = { item_id: number | null; name: string; quantity: number; total_cents: number };
type Sales = { day: string; order_count: number; total_cents: number; items: ItemSales[]; orders: Order[] };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

const longDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { day } = await searchParams;
  const query = day && ISO_DAY.test(day) ? `?day=${day}` : "";
  const [me, sales, todaySales] = await Promise.all([
    loadAuthed<Me>("/auth/me", "/owner/sales"),
    loadAuthed<Sales>(`/owner/sales${query}`, "/owner/sales"),
    // Without a day the API answers for today in Addis Ababa; ask only when another day is shown.
    query ? loadAuthed<Sales>("/owner/sales", "/owner/sales") : null,
  ]);
  const today = (todaySales ?? sales).day;
  const isToday = sales.day === today;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <AdminHeader me={me} />
      <h1 className="mb-1 text-xl font-semibold">Sales</h1>
      <p className="mb-4 text-sm text-stone-600">Served orders only, by Ethiopian local time (UTC+3).</p>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/owner/sales?day=${shiftDay(sales.day, -1)}`} className={buttonClass("outline", "h-10")}>← Previous</Link>
        <form className="flex gap-2" action="/owner/sales">
          <input type="date" name="day" defaultValue={sales.day} max={today} aria-label="Day"
            className="h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm" />
          <button type="submit" className={buttonClass("outline", "h-10")}>Show</button>
        </form>
        {!isToday && (
          <>
            <Link href={`/owner/sales?day=${shiftDay(sales.day, 1)}`} className={buttonClass("outline", "h-10")}>Next →</Link>
            <Link href="/owner/sales" className={buttonClass("ghost", "h-10")}>Today</Link>
          </>
        )}
      </div>

      <h2 className="mb-3 font-semibold text-stone-700">{isToday ? "Today, " : ""}{longDate(sales.day)}</h2>
      <div className="mb-6 grid grid-cols-2 gap-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-sm text-stone-600">Orders served</p>
          <p className="text-3xl font-bold tabular-nums">{sales.order_count}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-sm text-stone-600">Total</p>
          <p className="text-3xl font-bold tabular-nums">{birr(sales.total_cents)}</p>
        </div>
      </div>

      {sales.items.length > 0 && (
        <section className="mb-6">
          <h3 className="mb-2 font-semibold text-stone-700">What sold</h3>
          <table className="w-full overflow-hidden rounded-xl border border-stone-200 bg-white text-sm">
            <thead className="bg-stone-100 text-left text-stone-600">
              <tr>
                <th className="p-3 font-medium">Item</th>
                <th className="p-3 text-right font-medium">Sold</th>
                <th className="p-3 text-right font-medium">Total</th>
                <th className="hidden p-3 text-right font-medium sm:table-cell">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {sales.items.map((i) => {
                const share = sales.total_cents ? Math.round((i.total_cents / sales.total_cents) * 100) : 0;
                return (
                  <tr key={i.item_id ?? `name:${i.name}`}>
                    <td className="p-3">
                      {i.name}
                      {i.item_id === null && <span className="ml-2 text-xs text-stone-500">(no longer on menu)</span>}
                    </td>
                    <td className="p-3 text-right tabular-nums">{i.quantity}</td>
                    <td className="p-3 text-right tabular-nums">{birr(i.total_cents)}</td>
                    <td className="hidden p-3 text-right sm:table-cell">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-stone-100" aria-hidden>
                          <div className="h-full rounded-full bg-stone-700" style={{ width: `${share}%` }} />
                        </div>
                        <span className="w-9 tabular-nums text-stone-600">{share}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {sales.orders.length > 0 && <h3 className="mb-2 font-semibold text-stone-700">Orders</h3>}
      {sales.orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-stone-500">
          No served orders on this day.
        </p>
      ) : (
        <table className="w-full overflow-hidden rounded-xl border border-stone-200 bg-white text-sm">
          <thead className="bg-stone-100 text-left text-stone-600">
            <tr>
              <th className="p-3 font-medium">Time</th>
              <th className="p-3 font-medium">Table</th>
              <th className="p-3 font-medium">Items</th>
              <th className="p-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {sales.orders.map((o) => (
              <tr key={o.public_id}>
                <td className="p-3 tabular-nums">{clock(o.created_at)}</td>
                <td className="p-3">{o.table_number}</td>
                <td className="p-3 text-stone-600">{o.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}</td>
                <td className="p-3 text-right tabular-nums">{birr(o.total_cents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-stone-300 font-semibold">
              <td className="p-3" colSpan={3}>Total</td>
              <td className="p-3 text-right tabular-nums">{birr(sales.total_cents)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
}
