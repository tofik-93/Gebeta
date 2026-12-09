"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { api, ApiError, type TableCall } from "./api";

/** A short two-tone chime. Browsers only allow sound after the page has been tapped once. */
export function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.3);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {}
}

export function minutesAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return m === 0 ? "just now" : `${m} min ago`;
}

export const callText = (call: TableCall) => (call.kind === "bill" ? "wants the bill" : "is calling a waiter");

/**
 * The shop's open waiter and bill calls, oldest first. `take` adds calls from a load or the
 * live feed and chimes for ones this screen has not seen; `finish` marks one done.
 * `initial` is the list the server already loaded, if any.
 */
export function useTableCalls(onError: (message: string) => void, initial?: TableCall[]) {
  const [calls, setCalls] = useState(() => new Map((initial ?? []).map((c) => [c.id, c])));
  // null until the first load, so calls already open when the screen opens do not chime
  const known = useRef<Set<number> | null>(initial ? new Set(initial.map((c) => c.id)) : null);

  const take = useCallback((list: TableCall[], replace: boolean) => {
    const first = known.current === null;
    const seen = (known.current ??= new Set());
    if (!first && list.some((c) => !c.done && !seen.has(c.id))) chime();
    list.forEach((c) => seen.add(c.id));
    setCalls((prev) => {
      const next = replace ? new Map<number, TableCall>() : new Map(prev);
      for (const c of list) {
        if (c.done) next.delete(c.id);
        else next.set(c.id, c);
      }
      return next;
    });
  }, []);

  const finish = useCallback(async (call: TableCall) => {
    setCalls((prev) => {
      const next = new Map(prev);
      next.delete(call.id);
      return next;
    });
    try {
      await api<TableCall>(`/staff/calls/${call.id}/done`, { method: "POST" });
    } catch (e) {
      onError(e instanceof ApiError ? e.message : "Could not save. Check the connection.");
      api<TableCall[]>("/staff/calls").then((open) => take(open, true), () => {});
    }
  }, [onError, take]);

  const open = useMemo(
    () => [...calls.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [calls],
  );

  return { open, take, finish };
}
