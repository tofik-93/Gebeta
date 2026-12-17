"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buzz, useFeedback } from "@/components/feedback";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonClass } from "@/components/ui/button";
import { api, ApiError, enc, NOTE_MAX, type Order, type Quote } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { birr } from "@/lib/money";
import { rememberOrder } from "@/lib/my-orders";

export function CartView({ shop, table, menuHref }: { shop: string; table: string; menuHref: string }) {
  const router = useRouter();
  const cart = useCart(shop, table);
  const { toast } = useFeedback();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false); // blocks a second tap before React re-renders
  const linesJson = JSON.stringify(cart.lines);

  // Ask the server for prices and the total after every change (FR3).
  useEffect(() => {
    if (!cart.loaded) return;
    const lines = JSON.parse(linesJson);
    let stale = false;
    setQuoting(true);
    setError(null);
    api<Quote>(`/shops/${enc(shop)}/cart/quote`, { method: "POST", body: JSON.stringify({ lines }) })
      .then((q) => {
        if (stale) return;
        setQuote(q);
        if (q.missing_item_ids.length) cart.remove(...q.missing_item_ids);
      })
      .catch((e) => !stale && setError(e instanceof ApiError ? e.message : "Could not load prices."))
      .finally(() => !stale && setQuoting(false));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-quote only when the lines change
  }, [shop, linesJson, cart.loaded]);

  async function send() {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const { key, lines } = cart.snapshot(); // includes a note saved by this very tap
      const order = await api<Order>(`/shops/${enc(shop)}/tables/${table}/orders`, {
        method: "POST",
        body: JSON.stringify({ client_key: key, lines }),
      });
      rememberOrder(shop, table, order.public_id); // so the menu can link back to it
      buzz([20, 50, 30]);
      router.replace(`/order/${order.public_id}`);
      cart.clear();
    } catch (e) {
      // The same key is kept, so retrying after a network error cannot create a second order.
      setError(e instanceof ApiError ? e.message : "Could not send the order. Check your connection and try again.");
      buzz([40, 40, 40]);
      sendingRef.current = false;
      setSending(false);
    }
  }

  if (!cart.loaded) return <p className="py-10 text-center text-stone-500">Loading…</p>;

  if (cart.lines.length === 0 && !sending) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="py-10 text-center">
        <p aria-hidden className="mb-2 text-4xl">🍽️</p>
        <p className="mb-4 text-stone-600">Your order is empty.</p>
        <Link href={menuHref} className={buttonClass("outline")}>Browse the menu</Link>
      </motion.div>
    );
  }

  const soldOut = quote?.lines.filter((l) => !l.available) ?? [];

  return (
    <>
      <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
        <AnimatePresence initial={false}>
        {(quote?.lines ?? []).map((line, i) => (
          <motion.li key={line.item_id} layout="position"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: -40, height: 0, paddingTop: 0, paddingBottom: 0, transition: { duration: 0.2 } }}
            transition={{ type: "spring", stiffness: 500, damping: 35, delay: Math.min(i, 6) * 0.03 }}
            className="flex flex-col gap-2 p-3">
            <div className="flex justify-between gap-3">
              <span className={line.available ? "font-medium" : "font-medium text-stone-400 line-through"}>
                {line.name}
              </span>
              <span className="tabular-nums">{birr(line.line_total_cents)}</span>
            </div>
            <div className="flex items-center justify-between">
              {line.available ? (
                <QuantityStepper value={line.quantity} label={line.name}
                  onChange={(q) => cart.setQuantity(line.item_id!, q)} />
              ) : (
                <span className="text-sm text-red-700">Sold out</span>
              )}
              <Button variant="ghost" className="h-9 px-2" onClick={() => {
                buzz(10);
                cart.remove(line.item_id!);
                toast(`Removed ${line.name}`, "info");
              }}>
                Remove
              </Button>
            </div>
            {line.available && (
              <NoteField name={line.name} initial={cart.noteOf(line.item_id!)}
                onSave={(note) => cart.setNote(line.item_id!, note)} />
            )}
          </motion.li>
        ))}
        </AnimatePresence>
      </ul>

      {soldOut.length > 0 && (
        <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Some items have just sold out. Remove them to send your order.
        </motion.p>
      )}
      {error && (
        <motion.p role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
          className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</motion.p>
      )}

      <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 400, damping: 35 }}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
          <div className="mb-3 flex justify-between text-base">
            <span>Total</span>
            <strong className={`relative tabular-nums transition-opacity ${quoting ? "opacity-50" : ""}`} aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={quote?.total_cents ?? "none"} className="inline-block"
                  initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}>
                  {quote ? birr(quote.total_cents) : "…"}
                </motion.span>
              </AnimatePresence>
            </strong>
          </div>
          <Button className="w-full" onClick={send}
            disabled={sending || quoting || !quote?.can_order}>
            {sending ? (
              <>
                <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                Sending…
              </>
            ) : "Send order"}
          </Button>
          <p className="mt-2 text-center text-xs text-stone-500">You pay at the counter.</p>
        </div>
      </motion.div>
    </>
  );
}

/** A short request for this item, saved when the field loses focus so typing does not re-price the cart. */
function NoteField({ name, initial, onSave }: { name: string; initial: string; onSave: (note: string) => void }) {
  const [open, setOpen] = useState(initial !== "");
  const [value, setValue] = useState(initial);

  if (!open) {
    return (
      <button type="button" className="self-start text-sm text-brand underline" onClick={() => setOpen(true)}>
        Add a note
      </button>
    );
  }
  return (
    <motion.input
      initial={initial === "" ? { opacity: 0, height: 0 } : false}
      animate={{ opacity: 1, height: 40 }}
      value={value}
      maxLength={NOTE_MAX}
      autoFocus={initial === ""}
      placeholder="e.g. no sugar, extra spicy"
      aria-label={`Note for ${name}`}
      className="h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onSave(value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}
