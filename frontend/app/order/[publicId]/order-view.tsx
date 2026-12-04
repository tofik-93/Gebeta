"use client";

import Link from "next/link";
import { useState } from "react";
import { enc, type Order, type OrderStatus } from "@/lib/api";
import { useLiveFeed } from "@/lib/live";
import { birr } from "@/lib/money";

const STATUS: Record<OrderStatus, { label: string; note: string; tone: string }> = {
  new: { label: "Sent", note: "Waiting for the staff to accept your order.", tone: "bg-sky-50 text-sky-900" },
  accepted: { label: "Accepted", note: "Your order is being prepared.", tone: "bg-amber-50 text-amber-900" },
  rejected: { label: "Rejected", note: "Sorry, the café could not take this order. Please ask a member of staff.", tone: "bg-red-50 text-red-900" },
  served: { label: "Served", note: "Enjoy! Please pay at the counter.", tone: "bg-emerald-50 text-emerald-900" },
};

const FINAL: OrderStatus[] = ["rejected", "served"];

export function OrderView({ initial }: { initial: Order }) {
  const [order, setOrder] = useState(initial);

  // Live updates (FR5). The feed sends the current state on every (re)connect.
  const done = FINAL.includes(order.status);
  const live = useLiveFeed(done ? null : `/ws/orders/${enc(order.public_id)}`, (msg) => {
    if (msg.type === "order") setOrder(msg.order);
  });

  const s = STATUS[order.status];
  const time = new Date(order.created_at).toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa",
  });

  return (
    <main className="py-6">
      <p className="text-sm text-stone-600">{order.shop.name} · Table {order.table_number} · {time}</p>
      <h1 className="mb-4 text-xl font-semibold">Your order</h1>

      <div className={`mb-6 rounded-xl p-4 ${s.tone}`} role="status" aria-live="polite">
        <p className="text-lg font-semibold">{s.label}</p>
        <p className="text-sm">{s.note}</p>
      </div>

      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {order.lines.map((line, i) => (
          <li key={i} className="flex justify-between gap-3 p-3">
            <span>
              {line.quantity} × {line.name}
              {line.note && <span className="block text-sm text-stone-500">{line.note}</span>}
            </span>
            <span className="tabular-nums">{birr(line.line_total_cents)}</span>
          </li>
        ))}
        <li className="flex justify-between p-3 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{birr(order.total_cents)}</span>
        </li>
      </ul>

      <p className="mt-6 text-center text-sm text-stone-600">
        {!done && live === "offline" && "Reconnecting… "}
        Keep this page open to follow your order.{" "}
        <Link href={`/${enc(order.shop.slug)}/table/${order.table_number}`} className="text-brand underline">
          Order more
        </Link>
      </p>
    </main>
  );
}
