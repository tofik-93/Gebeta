"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, ApiError, enc, type Me, type Order, type OrderStatus } from "@/lib/api";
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

  const reload = useCallback(async () => {
    try {
      const list = await api<Order[]>("/staff/orders");
      announce(list);
      setOrders(new Map(list.map((o) => [o.public_id, o])));
    } catch {}
  }, [announce]);

  const onMessage = useCallback((msg: LiveMessage) => {
    if (msg.type !== "order") return;
    announce([msg.order]);
    upsert(msg.order);
  }, [announce, upsert]);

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

  useEffect(() => {
    const n = groups.new.length;
    document.title = n ? `(${n}) New orders · QR Menu` : "Orders · QR Menu";
  }, [groups.new.length]);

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

  async function signOut() {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    location.assign("/login");
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <header className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b border-stone-200 bg-stone-50/95 px-4 py-3 backdrop-blur">
        <div className="flex-1">
          <h1 className="text-lg font-semibold">{me.shop_name} · Orders</h1>
          <p className="text-sm text-stone-600">Signed in as {me.username}</p>
        </div>
        <ConnectionBadge state={live} />
        <Button variant="outline" className="h-9" onClick={signOut}>Sign out</Button>
      </header>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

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
                  {o.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}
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
          <li key={i} className="flex justify-between">
            <span><strong>{l.quantity}</strong> × {l.name}</span>
            <span className="tabular-nums text-stone-500">{birr(l.line_total_cents)}</span>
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
