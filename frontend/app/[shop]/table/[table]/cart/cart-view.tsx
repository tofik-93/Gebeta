"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonClass } from "@/components/ui/button";
import { api, ApiError, enc, NOTE_MAX, type Order, type Quote } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { birr } from "@/lib/money";

export function CartView({ shop, table, menuHref }: { shop: string; table: string; menuHref: string }) {
  const router = useRouter();
  const cart = useCart(shop, table);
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
      router.replace(`/order/${order.public_id}`);
      cart.clear();
    } catch (e) {
      // The same key is kept, so retrying after a network error cannot create a second order.
      setError(e instanceof ApiError ? e.message : "Could not send the order. Check your connection and try again.");
      sendingRef.current = false;
      setSending(false);
    }
  }

  if (!cart.loaded) return <p className="py-10 text-center text-stone-500">Loading…</p>;

  if (cart.lines.length === 0 && !sending) {
    return (
      <div className="py-10 text-center">
        <p className="mb-4 text-stone-600">Your order is empty.</p>
        <Link href={menuHref} className={buttonClass("outline")}>Browse the menu</Link>
      </div>
    );
  }

  const soldOut = quote?.lines.filter((l) => !l.available) ?? [];

  return (
    <>
      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {(quote?.lines ?? []).map((line) => (
          <li key={line.item_id} className="flex flex-col gap-2 p-3">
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
              <Button variant="ghost" className="h-9 px-2" onClick={() => cart.remove(line.item_id!)}>
                Remove
              </Button>
            </div>
            {line.available && (
              <NoteField name={line.name} initial={cart.noteOf(line.item_id!)}
                onSave={(note) => cart.setNote(line.item_id!, note)} />
            )}
          </li>
        ))}
      </ul>

      {soldOut.length > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Some items have just sold out. Remove them to send your order.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>
      )}

      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 p-4 backdrop-blur">
        <div className="mx-auto max-w-md">
          <div className="mb-3 flex justify-between text-base">
            <span>Total</span>
            <strong className={`tabular-nums ${quoting ? "opacity-50" : ""}`} aria-live="polite">
              {quote ? birr(quote.total_cents) : "…"}
            </strong>
          </div>
          <Button className="w-full" onClick={send}
            disabled={sending || quoting || !quote?.can_order}>
            {sending ? "Sending…" : "Send order"}
          </Button>
          <p className="mt-2 text-center text-xs text-stone-500">You pay at the counter.</p>
        </div>
      </div>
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
    <input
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
