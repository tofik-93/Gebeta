"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { NOTE_MAX, type CartLine } from "./api";

/**
 * The cart lives in localStorage, one per shop and table, so it survives a reload
 * and is shared by the menu and cart pages. It holds item ids, quantities and notes only:
 * prices and totals always come from the server.
 */
type StoredCart = { lines: CartLine[]; key: string };

export const MAX_QUANTITY = 20;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = () => listener(); // other tabs
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** A fresh idempotency key. getRandomValues works on plain-http LAN addresses too. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function parse(raw: string | null): StoredCart {
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (value && Array.isArray(value.lines) && typeof value.key === "string") return value;
  } catch {}
  return { lines: [], key: "" };
}

const clamp = (q: number) => Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(q)));

export function useCart(shop: string, table: string) {
  const storageKey = `cart:${shop}:${table}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(storageKey),
    () => undefined, // on the server and during hydration the cart is unknown
  );
  const cart = useMemo(() => parse(raw ?? null), [raw]);

  const write = useCallback(
    (lines: CartLine[]) => {
      // Any change to the cart makes it a new submission with a new key.
      localStorage.setItem(storageKey, JSON.stringify({ lines, key: newKey() }));
      listeners.forEach((l) => l());
    },
    [storageKey],
  );

  const current = () => parse(localStorage.getItem(storageKey)).lines;

  return {
    /** False until the browser has read the saved cart. */
    loaded: raw !== undefined,
    lines: cart.lines,
    /** Idempotency key for the order; stable until the cart changes. */
    submitKey: cart.key,
    count: cart.lines.reduce((n, l) => n + l.quantity, 0),
    quantityOf: (itemId: number) => cart.lines.find((l) => l.item_id === itemId)?.quantity ?? 0,
    noteOf: (itemId: number) => cart.lines.find((l) => l.item_id === itemId)?.note ?? "",
    /** The saved cart right now, including changes made since this render (e.g. a note saved on blur). */
    snapshot: () => parse(localStorage.getItem(storageKey)),
    add(itemId: number) {
      const lines = current();
      const found = lines.find((l) => l.item_id === itemId);
      write(
        found
          ? lines.map((l) => (l.item_id === itemId ? { ...l, quantity: clamp(l.quantity + 1) } : l))
          : [...lines, { item_id: itemId, quantity: 1 }],
      );
    },
    setQuantity(itemId: number, quantity: number) {
      write(current().map((l) => (l.item_id === itemId ? { ...l, quantity: clamp(quantity) } : l)));
    },
    setNote(itemId: number, note: string) {
      const text = note.trim().slice(0, NOTE_MAX);
      const lines = current();
      if ((lines.find((l) => l.item_id === itemId)?.note ?? "") === text) return;
      write(lines.map((l) =>
        l.item_id !== itemId ? l : text ? { ...l, note: text } : { item_id: l.item_id, quantity: l.quantity },
      ));
    },
    remove(...itemIds: number[]) {
      write(current().filter((l) => !itemIds.includes(l.item_id)));
    },
    clear() {
      localStorage.removeItem(storageKey);
      listeners.forEach((l) => l());
    },
  };
}
