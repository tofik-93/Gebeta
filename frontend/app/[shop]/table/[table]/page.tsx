import type { Menu, TableInfo } from "@/lib/api";
import { enc } from "@/lib/api";
import { load, tablePath } from "@/lib/server";
import { MenuView } from "./menu-view";
import { MyOrders } from "./my-orders";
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
      <header className="pt-4">
        <h1 className="text-lg font-semibold">{info.shop.name}</h1>
        <p className="text-sm text-stone-600">Table {info.number}</p>
        <TableCalls shop={shop} table={table} />
        <MyOrders shop={shop} table={table} />
      </header>
      <MenuView shop={shop} table={table} menu={menu} />
    </>
  );
}
