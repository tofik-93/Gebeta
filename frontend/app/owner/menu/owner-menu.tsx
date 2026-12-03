"use client";

import { useRef, useState } from "react";
import { AdminHeader } from "@/components/admin-header";
import { Button } from "@/components/ui/button";
import { api, ApiError, type Me } from "@/lib/api";
import { birr, birrInput, parseBirr } from "@/lib/money";

export type OwnerItem = {
  id: number;
  category_id: number;
  name: string;
  price_cents: number;
  photo_url: string | null;
  available: boolean;
  position: number;
};
export type OwnerCategory = { id: number; name: string; position: number; items: OwnerItem[] };

const MAX_PHOTO_MB = 2;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const input =
  "h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const message = (e: unknown) =>
  e instanceof ApiError ? (e.status === 422 ? "Check the name and price." : e.message) : "Could not save. Check the connection.";

export function OwnerMenu({ me, initial }: { me: Me; initial: OwnerCategory[] }) {
  const [categories, setCategories] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const replaceItem = (item: OwnerItem) =>
    setCategories((cats) =>
      cats.map((c) => ({
        ...c,
        items: c.id === item.category_id
          ? (c.items.some((i) => i.id === item.id)
            ? c.items.map((i) => (i.id === item.id ? item : i))
            : [...c.items, item])
          : c.items.filter((i) => i.id !== item.id), // moved to another category
      })),
    );

  /** Run a save; show its error at the top. Returns whether it worked. */
  async function run(fn: () => Promise<void>): Promise<boolean> {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <AdminHeader me={me} />
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">Menu</h1>
        <a href={`/${encodeURIComponent(me.shop_slug)}/table/1`} target="_blank" rel="noreferrer"
          className="text-sm text-brand underline">
          See the customer menu ↗
        </a>
      </div>
      {error && (
        <p role="alert" className="sticky top-20 z-10 mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>
      )}

      <div className="flex flex-col gap-6">
        {categories.map((c) => (
          <CategorySection key={c.id} category={c} categories={categories} run={run}
            onRenamed={(updated) => setCategories((cats) => cats.map((x) => (x.id === updated.id ? { ...x, name: updated.name } : x)))}
            onItem={replaceItem} />
        ))}
      </div>

      <AddCategory run={run} onAdded={(c) => setCategories((cats) => [...cats, c])} />
    </div>
  );
}

type Run = (fn: () => Promise<void>) => Promise<boolean>;

function AddCategory({ run, onAdded }: { run: Run; onAdded: (c: OwnerCategory) => void }) {
  const [name, setName] = useState("");
  return (
    <form className="mt-8 flex gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await run(async () => {
        onAdded(await api<OwnerCategory>("/owner/categories", { method: "POST", body: JSON.stringify({ name }) }));
      });
      if (ok) setName("");
    }}>
      <input className={`${input} flex-1`} value={name} onChange={(e) => setName(e.target.value)}
        placeholder="New category, e.g. Cold drinks" maxLength={80} required aria-label="New category name" />
      <Button type="submit" variant="outline" className="h-10">Add category</Button>
    </form>
  );
}

function CategorySection({ category, categories, run, onRenamed, onItem }: {
  category: OwnerCategory;
  categories: OwnerCategory[];
  run: Run;
  onRenamed: (c: OwnerCategory) => void;
  onItem: (item: OwnerItem) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(category.name);

  return (
    <section>
      {renaming ? (
        <form className="mb-2 flex gap-2" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(async () => {
            onRenamed(await api<OwnerCategory>(`/owner/categories/${category.id}`, {
              method: "PATCH", body: JSON.stringify({ name }),
            }));
          });
          if (ok) setRenaming(false);
        }}>
          <input className={`${input} flex-1`} value={name} onChange={(e) => setName(e.target.value)}
            maxLength={80} required autoFocus aria-label="Category name" />
          <Button type="submit" className="h-10">Save</Button>
          <Button variant="ghost" className="h-10" onClick={() => { setName(category.name); setRenaming(false); }}>Cancel</Button>
        </form>
      ) : (
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-lg font-semibold">{category.name}</h2>
          <Button variant="ghost" className="h-8 px-2 text-xs" onClick={() => setRenaming(true)}>Rename</Button>
        </div>
      )}

      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {category.items.length === 0 && (
          <li className="p-4 text-sm text-stone-500">No items yet. Customers don&apos;t see this category until it has one.</li>
        )}
        {category.items.map((item) => (
          <ItemRow key={item.id} item={item} categories={categories} run={run} onItem={onItem} />
        ))}
        <li className="p-3">
          <ItemForm categoryId={category.id} categories={categories} submitLabel="Add item" run={run}
            onSaved={onItem} resetAfterSave />
        </li>
      </ul>
    </section>
  );
}

function ItemRow({ item, categories, run, onItem }: {
  item: OwnerItem; categories: OwnerCategory[]; run: Run; onItem: (i: OwnerItem) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const patch = (body: Partial<OwnerItem>) =>
    run(async () => {
      onItem(await api<OwnerItem>(`/owner/items/${item.id}`, { method: "PATCH", body: JSON.stringify(body) }));
    });

  async function upload(f: File) {
    if (!PHOTO_TYPES.includes(f.type)) return run(async () => { throw new ApiError(415, "Use a JPEG, PNG or WebP photo."); });
    if (f.size > MAX_PHOTO_MB * 1024 * 1024) {
      return run(async () => { throw new ApiError(413, `The photo is too large. The limit is ${MAX_PHOTO_MB} MB.`); });
    }
    setBusy(true);
    await run(async () => {
      onItem(await api<OwnerItem>(`/owner/items/${item.id}/photo`, {
        method: "PUT", body: f, headers: { "Content-Type": f.type },
      }));
    });
    setBusy(false);
  }

  if (editing) {
    return (
      <li className="bg-stone-50 p-3">
        <ItemForm item={item} categoryId={item.category_id} categories={categories} submitLabel="Save" run={run}
          onSaved={(i) => { onItem(i); setEditing(false); }} onCancel={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <button type="button" onClick={() => file.current?.click()} disabled={busy}
        className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-dashed border-stone-300 bg-stone-50 text-[10px] text-stone-500"
        aria-label={item.photo_url ? `Change photo of ${item.name}` : `Add photo for ${item.name}`}>
        {item.photo_url
          // eslint-disable-next-line @next/next/no-img-element -- uploaded photos
          ? <img src={item.photo_url} alt="" className="size-full object-cover" />
          : busy ? "Uploading…" : "+ Photo"}
      </button>
      <input ref={file} type="file" accept={PHOTO_TYPES.join(",")} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />

      <div className="min-w-0 flex-1">
        <p className={`font-medium ${item.available ? "" : "text-stone-400 line-through"}`}>{item.name}</p>
        <p className="text-sm text-stone-600">{birr(item.price_cents)}</p>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" role="switch" className="peer sr-only" checked={item.available}
          onChange={(e) => patch({ available: e.target.checked })} />
        <span className="relative h-6 w-11 rounded-full bg-stone-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-emerald-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-brand" />
        <span className={item.available ? "w-16 text-emerald-700" : "w-16 text-red-700"}>
          {item.available ? "Available" : "Sold out"}
        </span>
      </label>

      <div className="flex gap-1">
        <Button variant="ghost" className="h-9 px-2" onClick={() => setEditing(true)}>Edit</Button>
        {item.photo_url && (
          <Button variant="ghost" className="h-9 px-2 text-stone-500" onClick={() => run(async () => {
            onItem(await api<OwnerItem>(`/owner/items/${item.id}/photo`, { method: "DELETE" }));
          })}>
            Remove photo
          </Button>
        )}
      </div>
    </li>
  );
}

function ItemForm({ item, categoryId, categories, submitLabel, run, onSaved, onCancel, resetAfterSave = false }: {
  item?: OwnerItem;
  categoryId: number;
  categories: OwnerCategory[];
  submitLabel: string;
  run: Run;
  onSaved: (i: OwnerItem) => void;
  onCancel?: () => void;
  resetAfterSave?: boolean;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [price, setPrice] = useState(item ? birrInput(item.price_cents) : "");
  const [category, setCategory] = useState(categoryId);
  const [invalid, setInvalid] = useState<string | null>(null);

  return (
    <form className="flex flex-wrap items-start gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const cents = parseBirr(price);
      if (!name.trim()) return setInvalid("Name is required.");
      if (cents === null) return setInvalid("Price must be above zero, like 30 or 25.50.");
      setInvalid(null);
      const body = { name, price_cents: cents, category_id: category };
      const ok = await run(async () => {
        onSaved(item
          ? await api<OwnerItem>(`/owner/items/${item.id}`, { method: "PATCH", body: JSON.stringify(body) })
          : await api<OwnerItem>("/owner/items", { method: "POST", body: JSON.stringify(body) }));
      });
      if (ok && resetAfterSave) { setName(""); setPrice(""); }
    }}>
      <input className={`${input} min-w-40 flex-1`} value={name} onChange={(e) => setName(e.target.value)}
        placeholder={item ? "Name" : "New item name"} maxLength={120} aria-label="Item name" />
      <div className="flex items-center gap-1">
        <input className={`${input} w-24`} value={price} onChange={(e) => setPrice(e.target.value)}
          inputMode="decimal" placeholder="Price" aria-label="Price in birr" />
        <span className="text-sm text-stone-500">birr</span>
      </div>
      {item && categories.length > 1 && (
        <select className={input} value={category} onChange={(e) => setCategory(Number(e.target.value))}
          aria-label="Category">
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      <Button type="submit" variant={item ? "primary" : "outline"} className="h-10">{submitLabel}</Button>
      {onCancel && <Button variant="ghost" className="h-10" onClick={onCancel}>Cancel</Button>}
      {invalid && <p className="w-full text-sm text-red-700">{invalid}</p>}
    </form>
  );
}
