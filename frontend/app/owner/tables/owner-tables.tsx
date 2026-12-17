"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminHeader } from "@/components/admin-header";
import { Button, buttonClass } from "@/components/ui/button";
import { api, ApiError, type Me } from "@/lib/api";

export type OwnerTable = { number: number; url: string };

const input =
  "h-10 w-24 rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export const qrSrc = (n: number, download = false) => `/api/owner/tables/${n}/qr.svg${download ? "?download=1" : ""}`;

export function OwnerTables({ me, initial }: { me: Me; initial: OwnerTable[] }) {
  const [tables, setTables] = useState(initial);
  const next = (tables.at(-1)?.number ?? 0) + 1;
  const [first, setFirst] = useState(String(next));
  const [last, setLast] = useState(String(next));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const a = Number(first);
    const b = Number(last || first);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) {
      return setError("Enter whole table numbers, the second not below the first.");
    }
    setBusy(true);
    setError(null);
    try {
      const list = a === b
        ? [...tables, await api<OwnerTable>("/owner/tables", { method: "POST", body: JSON.stringify({ number: a }) })]
            .sort((x, y) => x.number - y.number)
        : await api<OwnerTable[]>("/owner/tables/range", { method: "POST", body: JSON.stringify({ first: a, last: b }) });
      setTables(list);
      const n = (list.at(-1)?.number ?? 0) + 1;
      setFirst(String(n));
      setLast(String(n));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Check the connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <AdminHeader me={me} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Tables</h1>
        {tables.length > 0 && (
          <Link href="/owner/tables/print" className={buttonClass("primary", "h-10")}>Print all codes</Link>
        )}
      </div>

      <form onSubmit={add} className="mb-6 flex flex-wrap items-end gap-2 rounded-xl border border-stone-200 bg-white p-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Table
          <input className={input} inputMode="numeric" value={first} onChange={(e) => setFirst(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          to (optional)
          <input className={input} inputMode="numeric" value={last} onChange={(e) => setLast(e.target.value)} />
        </label>
        <Button type="submit" variant="outline" className="h-10" disabled={busy}>Add</Button>
        <p className="w-full text-xs text-stone-500">Each table number can be used once. Add 1 to 12 to create twelve tables.</p>
        {error && <p role="alert" className="w-full rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      </form>

      {tables.length === 0 ? (
        <p className="py-10 text-center text-stone-500">No tables yet. Add your first one above.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {tables.map((t) => (
            <li key={t.number} className="flex flex-col items-center gap-2 rounded-xl border border-stone-200 bg-white p-3">
              <p className="font-semibold">Table {t.number}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- served by the API with the session cookie */}
              <img src={qrSrc(t.number)} alt={`QR code for table ${t.number}`} className="aspect-square w-full max-w-40" loading="lazy" />
              <a href={t.url} target="_blank" rel="noreferrer" className="max-w-full truncate text-xs text-stone-500 underline" title={t.url}>
                {t.url.replace(/^https?:\/\//, "")}
              </a>
              <a href={qrSrc(t.number, true)} download className={buttonClass("outline", "h-9 w-full")}>Download</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
