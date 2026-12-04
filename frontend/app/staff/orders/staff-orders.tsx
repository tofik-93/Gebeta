"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminHeader } from "@/components/admin-header";
import { Button } from "@/components/ui/button";
import { api, ApiError, enc, type Me, type Order, type OrderStatus, type TableCall } from "@/lib/api";
import { useLiveFeed, type LiveMessage } from "@/lib/live";
import { birr } from "@/lib/money";

const HIGHLIGHT_MS = 15_000;

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });

function minutesAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return m === 0 ? "just now" : `${m} min ago`;
}

/** A short two-tone chime. Browsers only allow sound after the page has been tapped once. */
function chime() {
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

export function StaffOrders({ me, initial }: { me: Me; initial: Order[] }) {
  const [orders, setOrders] = useState(() => new Map(initial.map((o) => [o.public_id, o])));
  const [calls, setCalls] = useState<Map<number, TableCall>>(new Map());
  const knownCalls = useRef<Set<number> | null>(null); // null until the first load, so old calls do not chime
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const markFresh = useCallback((id: string) => {
    setFresh((prev) => new Set(prev).add(id));
    setTimeout(() => setFresh((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    }), HIGHLIGHT_MS);
  }, []);

  const known = useRef(new Set(initial.map((o) => o.public_id)));

  /** Highlight and chime for new orders this screen has not seen before. */
  const announce = useCallback((list: Order[]) => {
    let any = false;
    for (const o of list) {
      if (!known.current.has(o.public_id) && o.status === "new") {
        markFresh(o.public_id);
        any = true;
      }
      known.current.add(o.public_id);
    }
    if (any) chime();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- markFresh is stable

  const upsert = useCallback((order: Order) => {
    setOrders((prev) => new Map(prev).set(order.public_id, order));
  }, []);

  /** Keep open calls; chime for ones this screen has not seen before. */
  const takeCalls = useCallback((list: TableCall[], replace: boolean) => {
    const first = knownCalls.current === null;
    const known = (knownCalls.current ??= new Set());
    if (!first && list.some((c) => !c.done && !known.has(c.id))) chime();
    list.forEach((c) => known.add(c.id));
    setCalls((prev) => {
      const next = replace ? new Map<number, TableCall>() : new Map(prev);
      for (const c of list) {
        if (c.done) next.delete(c.id);
        else next.set(c.id, c);
      }
      return next;
    });
  }, []);

  const reload = useCallback(async () => {
    try {
      const [list, open] = await Promise.all([api<Order[]>("/staff/orders"), api<TableCall[]>("/staff/calls")]);
      announce(list);
      setOrders(new Map(list.map((o) => [o.public_id, o])));
      takeCalls(open, true);
    } catch {}
  }, [announce, takeCalls]);

  const onMessage = useCallback((msg: LiveMessage) => {
    if (msg.type === "call") {
      takeCalls([msg.call], false);
      return;
    }
    if (msg.type !== "order") return;
    announce([msg.order]);
    upsert(msg.order);
  }, [announce, upsert, takeCalls]);

  async function finishCall(call: TableCall) {
    setCalls((prev) => {
      const next = new Map(prev);
      next.delete(call.id);
      return next;
    });
    try {
      await api<TableCall>(`/staff/calls/${call.id}/done`, { method: "POST" });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save. Check the connection.");
      reload();
    }
  }

  // Reload the whole list on every (re)connect, so nothing sent while offline is missed.
  const live = useLiveFeed("/ws/staff", onMessage, reload);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const groups = useMemo(() => {
    const all = [...orders.values()];
    const by = (s: OrderStatus[]) => all.filter((o) => s.includes(o.status));
    const oldestFirst = (a: Order, b: Order) => a.created_at.localeCompare(b.created_at);
    const newestFirst = (a: Order, b: Order) => b.created_at.localeCompare(a.created_at);
    return {
      new: by(["new"]).sort(oldestFirst),
      accepted: by(["accepted"]).sort(oldestFirst),
      done: by(["served", "rejected"]).sort(newestFirst).slice(0, 30),
    };
  }, [orders]);

  const openCalls = useMemo(
    () => [...calls.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [calls],
  );

  useEffect(() => {
    const n = groups.new.length + openCalls.length;
    document.title = n ? `(${n}) New orders · QR Menu` : "Orders · QR Menu";
  }, [groups.new.length, openCalls.length]);

  async function setStatus(order: Order, status: OrderStatus) {
    if (status === "rejected" && !confirm(`Reject the order for table ${order.table_number}?`)) return;
    setBusy(order.public_id);
    setError(null);
    try {
      upsert(await api<Order>(`/staff/orders/${enc(order.public_id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save. Check the connection.");
      reload(); // someone else may have changed it first
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <AdminHeader me={me}>
        <ConnectionBadge state={live} />
      </AdminHeader>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {openCalls.length > 0 && (
        <section aria-label="Tables calling" className="mb-6 flex flex-col gap-2">
          {openCalls.map((c) => (
            <div key={c.id}
              className="flex items-center gap-3 rounded-xl border border-sky-300 bg-sky-50 p-3 ring-2 ring-sky-100">
              <span className="text-lg font-bold">Table {c.table_number}</span>
              <span className="font-medium text-sky-900">
                {c.kind === "bill" ? "wants the bill" : "is calling a waiter"}
              </span>
              <span className="text-sm text-stone-500" suppressHydrationWarning>{minutesAgo(c.created_at, now)}</span>
              <Button variant="outline" className="ml-auto h-9" onClick={() => finishCall(c)}>Done</Button>
            </div>
          ))}
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Column title="New" count={groups.new.length} empty="No new orders.">
          {groups.new.map((o) => (
            <OrderCard key={o.public_id} order={o} now={now} fresh={fresh.has(o.public_id)}>
              <Button className="flex-1" disabled={busy === o.public_id} onClick={() => setStatus(o, "accepted")}>
                Accept
              </Button>
              <Button variant="outline" disabled={busy === o.public_id} onClick={() => setStatus(o, "rejected")}>
                Reject
              </Button>
            </OrderCard>
          ))}
        </Column>
        <Column title="Accepted" count={groups.accepted.length} empty="Nothing being prepared.">
          {groups.accepted.map((o) => (
            <OrderCard key={o.public_id} order={o} now={now}>
              <Button className="flex-1" disabled={busy === o.public_id} onClick={() => setStatus(o, "served")}>
                Mark served
              </Button>
            </OrderCard>
          ))}
        </Column>
      </div>

      {groups.done.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold text-stone-700">Finished</h2>
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white text-sm">
            {groups.done.map((o) => (
              <li key={o.public_id} className="flex items-center gap-3 p-3">
                <span className="w-16 font-medium">Table {o.table_number}</span>
                <span className="text-stone-500">{clock(o.created_at)}</span>
                <span className="flex-1 truncate text-stone-600">
                  {o.lines.map((l) => `${l.quantity} × ${l.name}${l.note ? ` (${l.note})` : ""}`).join(", ")}
                </span>
                <span className={o.status === "served" ? "text-emerald-700" : "text-red-700"}>
                  {o.status === "served" ? "Served" : "Rejected"}
                </span>
                <span className="w-20 text-right tabular-nums">{birr(o.total_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ConnectionBadge({ state }: { state: "connecting" | "live" | "offline" }) {
  const look = {
    live: ["bg-emerald-500", "Live"],
    connecting: ["bg-amber-400", "Connecting…"],
    offline: ["bg-red-500", "Offline – reconnecting"],
  }[state];
  return (
    <span className="flex items-center gap-2 text-sm text-stone-600" role="status">
      <span className={`size-2.5 rounded-full ${look[0]}`} />
      {look[1]}
    </span>
  );
}

function Column({ title, count, empty, children }: {
  title: string; count: number; empty: string; children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 font-semibold text-stone-700">
        {title} <span className="text-stone-400">({count})</span>
      </h2>
      <div className="flex flex-col gap-3">
        {count === 0 ? <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-stone-500">{empty}</p> : children}
      </div>
    </section>
  );
}

function OrderCard({ order, now, fresh = false, children }: {
  order: Order; now: number; fresh?: boolean; children: React.ReactNode;
}) {
  const isNew = order.status === "new";
  return (
    <article
      className={`rounded-xl border bg-white p-4 transition-shadow ${
        isNew ? "border-amber-400 ring-2 ring-amber-200" : "border-stone-200"
      } ${fresh ? "animate-pulse shadow-lg" : ""}`}
    >
      <div className="mb-2 flex items-baseline gap-2">
        <h3 className="text-xl font-bold">Table {order.table_number}</h3>
        {isNew && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-amber-950">NEW</span>}
        <span className="ml-auto text-sm text-stone-500" suppressHydrationWarning>
          {clock(order.created_at)} · {minutesAgo(order.created_at, now)}
        </span>
      </div>
      <ul className="mb-3 text-base">
        {order.lines.map((l, i) => (
          <li key={i}>
            <div className="flex justify-between">
              <span><strong>{l.quantity}</strong> × {l.name}</span>
              <span className="tabular-nums text-stone-500">{birr(l.line_total_cents)}</span>
            </div>
            {l.note && (
              <p className="ml-5 rounded bg-amber-50 px-2 py-0.5 text-sm font-medium text-amber-900">“{l.note}”</p>
            )}
          </li>
        ))}
      </ul>
      <div className="mb-3 flex justify-between border-t border-stone-100 pt-2 font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{birr(order.total_cents)}</span>
      </div>
      <div className="flex gap-2">{children}</div>
    </article>
  );
}
