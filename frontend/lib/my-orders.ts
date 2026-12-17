"use client";

/**
 * The orders this phone has sent from a table, so the customer can get back to their status pages
 * from the menu. Only the unguessable public ids are kept, in localStorage, one list per shop and table.
 */
type Saved = { id: string; at: number };

const KEEP = 10;
const MAX_AGE_MS = 12 * 60 * 60 * 1000; // a visit, not a history

const keyFor = (shop: string, table: string) => `orders:${shop}:${table}`;

function read(shop: string, table: string): Saved[] {
  try {
    const value = JSON.parse(localStorage.getItem(keyFor(shop, table)) ?? "[]");
    if (!Array.isArray(value)) return [];
    const cutoff = Date.now() - MAX_AGE_MS;
    return value.filter(
      (o): o is Saved => o && typeof o.id === "string" && typeof o.at === "number" && o.at >= cutoff,
    );
  } catch {
    return [];
  }
}

function write(shop: string, table: string, orders: Saved[]) {
  try {
    localStorage.setItem(keyFor(shop, table), JSON.stringify(orders.slice(0, KEEP)));
  } catch {} // private mode or full storage: the feature is a convenience only
}

/** Recent order ids for this table, newest first. */
export function savedOrderIds(shop: string, table: string): string[] {
  return read(shop, table).map((o) => o.id);
}

export function rememberOrder(shop: string, table: string, id: string) {
  write(shop, table, [{ id, at: Date.now() }, ...read(shop, table).filter((o) => o.id !== id)]);
}

export function forgetOrders(shop: string, table: string, ids: string[]) {
  write(shop, table, read(shop, table).filter((o) => !ids.includes(o.id)));
}
