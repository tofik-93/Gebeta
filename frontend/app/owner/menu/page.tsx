import type { Me } from "@/lib/api";
import { loadAuthed } from "@/lib/server";
import { OwnerMenu, type OwnerCategory } from "./owner-menu";

export const metadata = { title: "Menu · QR Menu" };

export default async function OwnerMenuPage() {
  const me = await loadAuthed<Me>("/auth/me", "/owner/menu");
  // Staff get 403 here and are sent back to the orders page.
  const categories = await loadAuthed<OwnerCategory[]>("/owner/menu", "/owner/menu");
  return <OwnerMenu me={me} initial={categories} />;
}
