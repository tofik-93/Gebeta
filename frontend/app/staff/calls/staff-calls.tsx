"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminHeader } from "@/components/admin-header";
import { ConnectionBadge } from "@/components/connection-badge";
import { Button } from "@/components/ui/button";
import { api, type Me, type TableCall } from "@/lib/api";
import { callText, minutesAgo, useTableCalls } from "@/lib/calls";
import { useLiveFeed, type LiveMessage } from "@/lib/live";

// A table waiting longer than this is shown in red.
const LONG_WAIT_MS = 5 * 60_000;

/** Waiter and bill calls only, in large print: for a tablet at the waiters' station. */
export function StaffCalls({ me, initial }: { me: Me; initial: TableCall[] }) {
  const [error, setError] = useState<string | null>(null);
  const { open, take, finish } = useTableCalls(setError, initial);
  const [now, setNow] = useState(() => Date.now());

  // Reload on every (re)connect, so calls made while offline are not missed.
  const reload = useCallback(async () => {
    try {
      take(await api<TableCall[]>("/staff/calls"), true);
    } catch {}
  }, [take]);

  const onMessage = useCallback((msg: LiveMessage) => {
    if (msg.type === "call") take([msg.call], false);
  }, [take]);

  const live = useLiveFeed("/ws/staff", onMessage, reload);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.title = open.length ? `(${open.length}) Calls · QR Menu` : "Calls · QR Menu";
  }, [open.length]);

  async function done(call: TableCall) {
    setError(null);
    await finish(call);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <AdminHeader me={me}>
        <ConnectionBadge state={live} />
      </AdminHeader>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {open.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 p-12 text-center text-xl text-stone-500">
          No tables are calling.
        </p>
      ) : (
        <ul aria-label="Tables calling" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((c) => {
            const long = now - new Date(c.created_at).getTime() >= LONG_WAIT_MS;
            const bill = c.kind === "bill";
            return (
              <li key={c.id}
                className={`flex flex-col gap-3 rounded-2xl border-2 p-5 ${
                  bill ? "border-emerald-300 bg-emerald-50" : "border-sky-300 bg-sky-50"
                } ${long ? "ring-4 ring-red-300" : ""}`}>
                <p className="text-4xl font-bold">Table {c.table_number}</p>
                <p className={`text-xl font-semibold ${bill ? "text-emerald-900" : "text-sky-900"}`}>
                  {callText(c)}
                </p>
                <p className={`text-sm ${long ? "font-semibold text-red-700" : "text-stone-500"}`}
                  suppressHydrationWarning>
                  {minutesAgo(c.created_at, now)}
                </p>
                <Button className="h-12 text-lg" onClick={() => done(c)}>Done</Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
