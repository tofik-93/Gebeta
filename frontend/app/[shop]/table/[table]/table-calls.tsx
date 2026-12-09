"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { buzz, useFeedback } from "@/components/feedback";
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
  const { toast } = useFeedback();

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
      buzz([15, 60, 15]);
      toast(kind === "bill" ? "The bill is on its way" : "A waiter is coming");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not reach the café. Try again.");
      buzz([40, 40, 40]);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-2">
      <div className="flex gap-2">
        {(Object.keys(LABEL) as CallKind[]).map((kind) => (
          <AnimatePresence key={kind} mode="popLayout" initial={false}>
            {open.has(kind) ? (
              <motion.span key="sent" role="status"
                initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
                className="flex h-9 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-sm font-medium text-emerald-800">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                {LABEL[kind].sent}
              </motion.span>
            ) : (
              <motion.button key="ask" type="button" disabled={busy !== null} onClick={() => call(kind)}
                initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }}
                whileTap={{ scale: 0.92 }}
                className="h-9 rounded-full border border-stone-300 bg-white px-3 text-sm font-medium disabled:opacity-50">
                {busy === kind ? "Sending…" : LABEL[kind].ask}
              </motion.button>
            )}
          </AnimatePresence>
        ))}
      </div>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className="mt-1 text-sm text-red-700"
            initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }} exit={{ opacity: 0 }}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
