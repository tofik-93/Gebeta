"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, enc, type Order, type OrderStatus } from "@/lib/api";
import { birr } from "@/lib/money";
import { forgetOrders, savedOrderIds } from "@/lib/my-orders";

const BADGE: Record<OrderStatus, { label: string; tone: string }> = {
  new: { label: "Sent", tone: "bg-sky-100 text-sky-900" },
  accepted: { label: "Being prepared", tone: "bg-amber-100 text-amber-900" },
  rejected: { label: "Rejected", tone: "bg-red-100 text-red-900" },
  served: { label: "Served", tone: "bg-emerald-100 text-emerald-900" },
};

const OPEN: OrderStatus[] = ["new", "accepted"];

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });

/** The orders this phone sent from this table, with their status, linking back to each status page. */
export function MyOrders({ shop, table }: { shop: string; table: string }) {
  const [orders, setOrders] = useState<Order[]>([]);

  const refresh = useCallback(async () => {
    const ids = savedOrderIds(shop, table);
    if (ids.length === 0) return;
    const gone: string[] = [];
    const found = await Promise.all(
      ids.map((id) =>
        api<Order>(`/orders/${enc(id)}`).catch((e) => {
          if (e instanceof ApiError && e.status === 404) gone.push(id);
          return null;
        }),
      ),
    );
    if (gone.length) forgetOrders(shop, table, gone);
    // A network error keeps the last known state of that order rather than hiding it.
    setOrders((prev) =>
      found.flatMap((o, i) => o ?? prev.find((p) => p.public_id === ids[i]) ?? []),
    );
  }, [shop, table]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // While an order is still open, check now and then so its badge moves along.
  const anyOpen = orders.some((o) => OPEN.includes(o.status));
  useEffect(() => {
    if (!anyOpen) return;
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [anyOpen, refresh]);

  if (orders.length === 0) return null;

  return (
    <section className="mt-4" aria-label="Your orders">
      <h2 className="mb-2 text-sm font-semibold text-stone-700">Your orders</h2>
      <ul className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {orders.map((o) => {
            const badge = BADGE[o.status];
            const items = o.lines.reduce((n, l) => n + l.quantity, 0);
            return (
              <motion.li key={o.public_id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                <Link href={`/order/${enc(o.public_id)}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3 text-sm transition-colors hover:border-stone-300 active:bg-stone-50">
                  <span className="min-w-0">
                    <span className="block font-medium tabular-nums">
                      {clock(o.created_at)} · {items} {items === 1 ? "item" : "items"} · {birr(o.total_cents)}
                    </span>
                    <span className="block truncate text-stone-500">
                      {o.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${badge.tone}`}>
                    {badge.label}
                  </span>
                </Link>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </section>
  );
}
