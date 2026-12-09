"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { buzz, useFeedback } from "@/components/feedback";
import { QuantityStepper } from "@/components/quantity-stepper";
import { buttonClass } from "@/components/ui/button";
import type { Menu, MenuItem } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { birr } from "@/lib/money";

const spring = { type: "spring", stiffness: 500, damping: 35 } as const;

export function MenuView({ shop, table, menu }: { shop: string; table: string; menu: Menu }) {
  const cart = useCart(shop, table);
  const { toast } = useFeedback();
  const [query, setQuery] = useState("");

  // Search by dish name; categories with no match are hidden.
  const categories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return menu.categories;
    return menu.categories
      .map((c) => ({ ...c, items: c.items.filter((i) => i.name.toLowerCase().includes(q)) }))
      .filter((c) => c.items.length > 0);
  }, [menu.categories, query]);

  const active = useActiveSection(categories.map((c) => c.id));

  // Total shown in the bar comes from menu prices; the cart page asks the server again before sending.
  const prices = useMemo(() => {
    const m = new Map<number, MenuItem>();
    menu.categories.forEach((c) => c.items.forEach((i) => m.set(i.id, i)));
    return m;
  }, [menu.categories]);
  const total = cart.lines.reduce((sum, l) => {
    const item = prices.get(l.item_id);
    return item?.available ? sum + item.price_cents * l.quantity : sum;
  }, 0);

  if (menu.categories.length === 0) {
    return <p className="py-10 text-center text-stone-600">The menu is empty for now.</p>;
  }

  function add(item: MenuItem) {
    cart.add(item.id);
    buzz();
    toast(`Added ${item.name}`);
  }

  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 border-b border-stone-200 bg-stone-50/95 px-4 pb-2 pt-3 backdrop-blur">
        <label className="relative block">
          <span className="sr-only">Search the menu</span>
          <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400">
            <circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" />
          </svg>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes and drinks"
            className="h-10 w-full rounded-full border border-stone-300 bg-white pl-9 pr-9 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 [&::-webkit-search-cancel-button]:hidden" />
          <AnimatePresence>
            {query && (
              <motion.button type="button" aria-label="Clear search" onClick={() => setQuery("")}
                initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }}
                className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-stone-200 text-xs text-stone-600">
                ✕
              </motion.button>
            )}
          </AnimatePresence>
        </label>

        {categories.length > 1 && (
          <CategoryTabs categories={categories} active={active} />
        )}
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        {categories.length === 0 && (
          <motion.div key="none" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="py-12 text-center">
            <p className="mb-3 text-stone-600">Nothing matches “{query.trim()}”.</p>
            <button type="button" onClick={() => setQuery("")} className={buttonClass("outline")}>
              Show the whole menu
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {categories.map((c) => (
        <motion.section key={c.id} id={`cat-${c.id}`} layout="position" className="scroll-mt-28 pt-4">
          <h2 className="mb-2 text-base font-semibold text-stone-700">{c.name}</h2>
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            <AnimatePresence>
              {c.items.map((item, i) => (
                <MenuRow key={item.id} item={item} index={i} quantity={cart.quantityOf(item.id)}
                  onAdd={() => add(item)}
                  onChange={(q) => cart.setQuantity(item.id, q)}
                  onRemove={() => cart.remove(item.id)} />
              ))}
            </AnimatePresence>
          </ul>
        </motion.section>
      ))}

      <CartBar href={`/${encodeURIComponent(shop)}/table/${table}/cart`} count={cart.count} total={total} />
    </>
  );
}

/** Which section is under the sticky bar right now, for highlighting its tab. */
function useActiveSection(ids: number[]) {
  const [active, setActive] = useState<number | null>(ids[0] ?? null);
  const key = ids.join(",");

  useEffect(() => {
    const list = key ? key.split(",").map(Number) : [];
    setActive(list[0] ?? null);
    const visible = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          const id = Number(e.target.id.slice(4));
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        });
        const first = list.find((id) => visible.has(id));
        if (first !== undefined) setActive(first);
      },
      // A thin band just below the sticky search bar.
      { rootMargin: "-120px 0px -55% 0px" },
    );
    list.forEach((id) => {
      const el = document.getElementById(`cat-${id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [key]);

  return active;
}

function CategoryTabs({ categories, active }: { categories: Menu["categories"]; active: number | null }) {
  const nav = useRef<HTMLElement>(null);

  // Keep the highlighted tab in view as the page scrolls.
  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    tab?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);

  return (
    <nav ref={nav} aria-label="Categories"
      className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
      {categories.map((c) => {
        const on = c.id === active;
        return (
          <a key={c.id} href={`#cat-${c.id}`} data-cat={c.id} aria-current={on ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className={`relative shrink-0 rounded-full border px-3 py-1 text-sm transition-colors ${
              on ? "border-brand text-brand-foreground" : "border-stone-300 bg-white text-stone-700"
            }`}>
            {on && (
              <motion.span layoutId="active-tab" transition={spring}
                className="absolute inset-0 -z-0 rounded-full bg-brand" />
            )}
            <span className="relative">{c.name}</span>
          </a>
        );
      })}
    </nav>
  );
}

function MenuRow({ item, index, quantity, onAdd, onChange, onRemove }: {
  item: MenuItem;
  index: number;
  quantity: number;
  onAdd: () => void;
  onChange: (q: number) => void;
  onRemove: () => void;
}) {
  return (
    <motion.li layout="position"
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px 0px" }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.15 } }}
      transition={{ ...spring, delay: Math.min(index, 6) * 0.03 }}
      className="flex items-center gap-3 p-3">
      {item.photo_url && (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded photos, sizes vary
        <img src={item.photo_url} alt="" loading="lazy"
          className={`size-16 shrink-0 rounded-lg object-cover ${item.available ? "" : "grayscale"}`} />
      )}
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${item.available ? "" : "text-stone-400"}`}>{item.name}</p>
        <p className="text-sm text-stone-600">{birr(item.price_cents)}</p>
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        {!item.available ? (
          <span key="out" className="rounded-full bg-stone-100 px-2 py-1 text-xs text-stone-500">Sold out</span>
        ) : quantity === 0 ? (
          <motion.button key="add" type="button" onClick={onAdd} aria-label={`Add ${item.name}`}
            initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
            whileTap={{ scale: 0.9 }} transition={spring}
            className="flex h-9 items-center gap-1 rounded-full border border-brand px-4 text-sm font-medium text-brand hover:bg-brand/5">
            <span aria-hidden>+</span> Add
          </motion.button>
        ) : (
          <motion.div key="qty"
            initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
            transition={spring}>
            <QuantityStepper value={quantity} onChange={onChange} onRemove={onRemove} label={item.name} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/** Slides up once something is in the cart, and gives a little bounce each time the count changes. */
function CartBar({ href, count, total }: { href: string; count: number; total: number }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div initial={{ y: "110%" }} animate={{ y: 0 }} exit={{ y: "110%" }} transition={spring}
          className="fixed inset-x-0 bottom-0 z-20 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Link href={href}
            className="mx-auto flex h-14 max-w-md items-center gap-3 rounded-2xl bg-brand px-4 text-brand-foreground shadow-xl shadow-brand/30 transition-transform active:scale-[0.98]">
            <motion.span key={count} initial={{ scale: 1.4 }} animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 600, damping: 15 }}
              className="flex size-8 items-center justify-center rounded-full bg-white/20 text-sm font-semibold tabular-nums">
              {count}
            </motion.span>
            <span className="flex-1 font-medium">View order</span>
            <span className="font-semibold tabular-nums">{birr(total)}</span>
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
