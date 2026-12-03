"use client";

import Link from "next/link";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonClass } from "@/components/ui/button";
import type { Menu, MenuItem } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { birr } from "@/lib/money";

export function MenuView({ shop, table, menu }: { shop: string; table: string; menu: Menu }) {
  const cart = useCart(shop, table);

  if (menu.categories.length === 0) {
    return <p className="py-10 text-center text-stone-600">The menu is empty for now.</p>;
  }

  return (
    <>
      {menu.categories.length > 1 && (
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2" aria-label="Categories">
          {menu.categories.map((c) => (
            <a key={c.id} href={`#cat-${c.id}`}
              className="shrink-0 rounded-full border border-stone-300 bg-white px-3 py-1 text-sm">
              {c.name}
            </a>
          ))}
        </nav>
      )}

      {menu.categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-20 pt-4">
          <h2 className="mb-2 text-base font-semibold text-stone-700">{c.name}</h2>
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {c.items.map((item) => (
              <MenuRow key={item.id} item={item} quantity={cart.quantityOf(item.id)}
                onAdd={() => cart.add(item.id)}
                onChange={(q) => cart.setQuantity(item.id, q)}
                onRemove={() => cart.remove(item.id)} />
            ))}
          </ul>
        </section>
      ))}

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 p-4 backdrop-blur">
          <Link href={`/${encodeURIComponent(shop)}/table/${table}/cart`}
            className={buttonClass("primary", "mx-auto w-full max-w-md")}>
            View order · {cart.count} {cart.count === 1 ? "item" : "items"}
          </Link>
        </div>
      )}
    </>
  );
}

function MenuRow({ item, quantity, onAdd, onChange, onRemove }: {
  item: MenuItem;
  quantity: number;
  onAdd: () => void;
  onChange: (q: number) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-3 p-3">
      {item.photo_url && (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded photos, sizes vary
        <img src={item.photo_url} alt="" loading="lazy"
          className="size-16 shrink-0 rounded-lg object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${item.available ? "" : "text-stone-400"}`}>{item.name}</p>
        <p className="text-sm text-stone-600">{birr(item.price_cents)}</p>
      </div>
      {!item.available ? (
        <span className="rounded-full bg-stone-100 px-2 py-1 text-xs text-stone-500">Sold out</span>
      ) : quantity === 0 ? (
        <Button variant="outline" className="h-9" onClick={onAdd} aria-label={`Add ${item.name}`}>
          Add
        </Button>
      ) : (
        <QuantityStepper value={quantity} onChange={onChange} onRemove={onRemove} label={item.name} />
      )}
    </li>
  );
}
