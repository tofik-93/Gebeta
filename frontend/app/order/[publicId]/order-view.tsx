"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { buzz, useFeedback } from "@/components/feedback";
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

/** The happy path, in order. A rejected order leaves it and shows only the red card. */
const STEPS: { status: OrderStatus; label: string }[] = [
  { status: "new", label: "Sent" },
  { status: "accepted", label: "Being prepared" },
  { status: "served", label: "Served" },
];

const ANNOUNCE: Partial<Record<OrderStatus, string>> = {
  accepted: "Your order was accepted",
  served: "Your order has been served",
  rejected: "The café could not take this order",
};

export function OrderView({ initial }: { initial: Order }) {
  const [order, setOrder] = useState(initial);
  const { toast } = useFeedback();

  // Live updates (FR5). The feed sends the current state on every (re)connect.
  const done = FINAL.includes(order.status);
  const live = useLiveFeed(done ? null : `/ws/orders/${enc(order.public_id)}`, (msg) => {
    if (msg.type !== "order") return;
    // The feed keeps the latest callback, so `order` here is the current state.
    const text = ANNOUNCE[msg.order.status];
    if (msg.order.status !== order.status && text) {
      buzz(msg.order.status === "rejected" ? [60, 60, 60] : [30, 80, 30]);
      toast(text, msg.order.status === "rejected" ? "error" : "success");
    }
    setOrder(msg.order);
  });

  const s = STATUS[order.status];
  const time = new Date(order.created_at).toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa",
  });

  return (
    <main className="py-6">
      <p className="text-sm text-stone-600">{order.shop.name} · Table {order.table_number} · {time}</p>
      <h1 className="mb-4 text-xl font-semibold">Your order</h1>

      {order.status !== "rejected" && <Progress status={order.status} />}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={order.status} className={`mb-6 rounded-xl p-4 ${s.tone}`} role="status" aria-live="polite"
          initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", stiffness: 400, damping: 30 }}>
          <p className="text-lg font-semibold">{s.label}</p>
          <p className="text-sm">{s.note}</p>
        </motion.div>
      </AnimatePresence>

      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {order.lines.map((line, i) => (
          <motion.li key={i} className="flex justify-between gap-3 p-3"
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + Math.min(i, 8) * 0.04 }}>
            <span>
              {line.quantity} × {line.name}
              {line.note && <span className="block text-sm text-stone-500">{line.note}</span>}
            </span>
            <span className="tabular-nums">{birr(line.line_total_cents)}</span>
          </motion.li>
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

/** Sent → Being prepared → Served, with the line filling up as staff move the order on. */
function Progress({ status }: { status: OrderStatus }) {
  const at = STEPS.findIndex((st) => st.status === status);
  return (
    <ol className="relative mb-6 flex justify-between" aria-label="Order progress">
      <div aria-hidden className="absolute inset-x-[16.6%] top-4 h-1 -translate-y-1/2 rounded-full bg-stone-200">
        <motion.div className="h-full origin-left rounded-full bg-brand"
          initial={false} animate={{ scaleX: at / (STEPS.length - 1) }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }} />
      </div>
      {STEPS.map((step, i) => {
        const done = i < at || (i === at && status === "served");
        const current = i === at && !done;
        return (
          <li key={step.status} className="relative z-10 flex flex-1 flex-col items-center gap-1.5"
            aria-current={current ? "step" : undefined}>
            <motion.span
              initial={false}
              animate={{
                backgroundColor: i <= at ? "var(--color-brand)" : "#ffffff",
                borderColor: i <= at ? "var(--color-brand)" : "#d6d3d1",
                scale: current ? 1.1 : 1,
              }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className="relative flex size-8 items-center justify-center rounded-full border-2 text-sm font-semibold">
              {current && (
                <motion.span aria-hidden className="absolute inset-0 rounded-full bg-brand"
                  animate={{ scale: [1, 1.7], opacity: [0.35, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }} />
              )}
              <AnimatePresence mode="wait" initial={false}>
                {done ? (
                  <motion.svg key="tick" viewBox="0 0 16 16" className="size-4 text-white" fill="none"
                    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                    initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 20 }}>
                    <motion.path d="M3.5 8.5 6.5 11.5 12.5 4.5"
                      initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, delay: 0.1 }} />
                  </motion.svg>
                ) : (
                  <motion.span key="num" className={i <= at ? "text-white" : "text-stone-400"}>{i + 1}</motion.span>
                )}
              </AnimatePresence>
            </motion.span>
            <span className={`text-center text-xs ${i <= at ? "font-medium text-stone-900" : "text-stone-500"}`}>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
