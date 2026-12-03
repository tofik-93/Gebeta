import Link from "next/link";
import type { TableInfo } from "@/lib/api";
import { load, tablePath } from "@/lib/server";
import { CartView } from "./cart-view";

type Params = { params: Promise<{ shop: string; table: string }> };

export default async function CartPage({ params }: Params) {
  const { shop, table } = await params;
  const info = await load<TableInfo>(tablePath(shop, table));
  const menuHref = `/${encodeURIComponent(shop)}/table/${table}`;

  return (
    <>
      <header className="flex items-center gap-3 py-3">
        <Link href={menuHref} className="text-sm text-brand underline-offset-2 hover:underline">
          ← Menu
        </Link>
      </header>
      <h1 className="text-xl font-semibold">Your order</h1>
      <p className="mb-4 text-stone-600">
        {info.shop.name} · <strong className="text-stone-900">Table {info.number}</strong>
      </p>
      <CartView shop={shop} table={table} menuHref={menuHref} />
    </>
  );
}
