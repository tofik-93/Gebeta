import type { Me, Order } from "@/lib/api";
import { loadAuthed } from "@/lib/server";
import { StaffOrders } from "./staff-orders";

export const metadata = { title: "Orders · QR Menu" };

export default async function StaffOrdersPage() {
  const [me, orders] = await Promise.all([
    loadAuthed<Me>("/auth/me", "/staff/orders"),
    loadAuthed<Order[]>("/staff/orders", "/staff/orders"),
  ]);
  return <StaffOrders me={me} initial={orders} />;
}
