import type { Me } from "@/lib/api";
import { loadAuthed } from "@/lib/server";
import { OwnerTables, type OwnerTable } from "./owner-tables";

export const metadata = { title: "Tables · QR Menu" };

export default async function OwnerTablesPage() {
  const me = await loadAuthed<Me>("/auth/me", "/owner/tables");
  const tables = await loadAuthed<OwnerTable[]>("/owner/tables", "/owner/tables");
  return <OwnerTables me={me} initial={tables} />;
}
