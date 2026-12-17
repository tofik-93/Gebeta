import type { Order } from "@/lib/api";
import { enc } from "@/lib/api";
import { load } from "@/lib/server";
import { OrderView } from "./order-view";

export default async function OrderPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  const order = await load<Order>(`/orders/${enc(publicId)}`);
  return <OrderView initial={order} />;
}
