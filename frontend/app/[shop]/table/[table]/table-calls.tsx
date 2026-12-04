"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, enc, type CallKind, type TableCall } from "@/lib/api";

const LABEL: Record<CallKind, { ask: string; sent: string }> = {
  waiter: { ask: "Call waiter", sent: "Waiter called" },
  bill: { ask: "Ask for the bill", sent: "Bill requested" },
};

/** Buttons to call a waiter or ask for the bill. Staff see the call live on their screen. */
export function TableCalls({ shop, table }: { shop: string; table: string }) {
  const path = `/shops/${enc(shop)}/tables/${enc(table)}/calls`;
  const [open, setOpen] = useState<Set<CallKind>>(new Set());
  const [busy, setBusy] = useState<CallKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const calls = await api<TableCall[]>(path);
      setOpen(new Set(calls.map((c) => c.kind)));
    } catch {}
  }, [path]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // While a call is open, check now and then so the button comes back once staff have answered it.
  useEffect(() => {
    if (open.size === 0) return;
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, [open.size, refresh]);

  async function call(kind: CallKind) {
    setBusy(kind);
    setError(null);
    try {
      await api<TableCall>(path, { method: "POST", body: JSON.stringify({ kind }) });
      setOpen((prev) => new Set(prev).add(kind));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not reach the café. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-2">
      <div className="flex gap-2">
        {(Object.keys(LABEL) as CallKind[]).map((kind) =>
          open.has(kind) ? (
            <span key={kind} role="status"
              className="flex h-9 items-center gap-1 rounded-full bg-emerald-50 px-3 text-sm font-medium text-emerald-800">
              ✓ {LABEL[kind].sent}
            </span>
          ) : (
            <button key={kind} type="button" disabled={busy !== null} onClick={() => call(kind)}
              className="h-9 rounded-full border border-stone-300 bg-white px-3 text-sm font-medium disabled:opacity-50">
              {busy === kind ? "Sending…" : LABEL[kind].ask}
            </button>
          ),
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}
