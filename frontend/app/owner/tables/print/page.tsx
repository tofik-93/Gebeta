import type { Me } from "@/lib/api";
import { loadAuthed } from "@/lib/server";
import type { OwnerTable } from "../owner-tables";
import { PrintButton } from "./print-button";

export const metadata = { title: "Print table codes · QR Menu" };

/** One card per table, sized to cut out: shop name, table number, QR code. */
export default async function PrintTablesPage() {
  const me = await loadAuthed<Me>("/auth/me", "/owner/tables/print");
  const tables = await loadAuthed<OwnerTable[]>("/owner/tables", "/owner/tables/print");

  return (
    <div className="mx-auto max-w-4xl p-6 print:max-w-none print:p-0">
      <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
        <a href="/owner/tables" className="text-sm text-brand underline">← Tables</a>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 print:grid-cols-3 print:gap-4">
        {tables.map((t) => (
          <section key={t.number}
            className="flex break-inside-avoid flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white p-5 text-center">
            <p className="text-sm text-stone-600">{me.shop_name}</p>
            <p className="text-3xl font-bold">Table {t.number}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG from the API */}
            <img src={`/api/owner/tables/${t.number}/qr.svg`} alt={`QR code for table ${t.number}`}
              className="aspect-square w-full max-w-48" />
            <p className="text-sm font-medium">Scan to see the menu and order</p>
            <p className="text-xs text-stone-500">Pay at the counter</p>
          </section>
        ))}
      </div>
    </div>
  );
}
