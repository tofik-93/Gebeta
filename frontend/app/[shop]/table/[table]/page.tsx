import type { Menu, TableInfo } from "@/lib/api";
import { enc } from "@/lib/api";
import { load, tablePath } from "@/lib/server";
import { MenuView } from "./menu-view";
import { TableCalls } from "./table-calls";

type Params = { params: Promise<{ shop: string; table: string }> };

export default async function MenuPage({ params }: Params) {
  const { shop, table } = await params;
  const [info, menu] = await Promise.all([
    load<TableInfo>(tablePath(shop, table)),
    load<Menu>(`/shops/${enc(shop)}/menu`),
  ]);

  return (
    <>
      <header className="sticky top-0 z-10 -mx-4 mb-2 border-b border-stone-200 bg-stone-50/95 px-4 py-3 backdrop-blur">
        <h1 className="text-lg font-semibold">{info.shop.name}</h1>
        <p className="text-sm text-stone-600">Table {info.number}</p>
        <TableCalls shop={shop} table={table} />
      </header>
      <MenuView shop={shop} table={table} menu={menu} />
    </>
  );
}
