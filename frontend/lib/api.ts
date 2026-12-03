export type Shop = { slug: string; name: string };
export type TableInfo = { shop: Shop; number: number };
export type MenuItem = {
  id: number;
  name: string;
  price_cents: number;
  photo_url: string | null;
  available: boolean;
};
export type Category = { id: number; name: string; items: MenuItem[] };
export type Menu = { shop: Shop; categories: Category[] };

export type CartLine = { item_id: number; quantity: number };
export type PricedLine = {
  item_id: number | null;
  name: string;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
  available: boolean;
};
export type Quote = {
  lines: PricedLine[];
  total_cents: number;
  missing_item_ids: number[];
  can_order: boolean;
};
export type OrderStatus = "new" | "accepted" | "rejected" | "served";
export type Order = {
  public_id: string;
  shop: Shop;
  table_number: number;
  status: OrderStatus;
  lines: PricedLine[];
  total_cents: number;
  created_at: string;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Base URL: server components call FastAPI directly, the browser goes through /api. */
function base(): string {
  return typeof window === "undefined" ? process.env.API_URL ?? "http://127.0.0.1:8000" : "/api";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(base() + path, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {}
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export const enc = encodeURIComponent;
