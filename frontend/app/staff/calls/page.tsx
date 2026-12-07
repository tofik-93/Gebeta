import type { Me, TableCall } from "@/lib/api";
import { loadAuthed } from "@/lib/server";
import { StaffCalls } from "./staff-calls";

export const metadata = { title: "Calls · QR Menu" };

export default async function StaffCallsPage() {
  const [me, calls] = await Promise.all([
    loadAuthed<Me>("/auth/me", "/staff/calls"),
    loadAuthed<TableCall[]>("/staff/calls", "/staff/calls"),
  ]);
  return <StaffCalls me={me} initial={calls} />;
}
