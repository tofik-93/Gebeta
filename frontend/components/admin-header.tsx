"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type Me } from "@/lib/api";

const LINKS = [
  { href: "/staff/orders", label: "Orders", ownerOnly: false },
  { href: "/staff/calls", label: "Calls", ownerOnly: false },
  { href: "/owner/menu", label: "Menu", ownerOnly: true },
  { href: "/owner/tables", label: "Tables", ownerOnly: true },
  { href: "/owner/sales", label: "Sales", ownerOnly: true },
];

/** Header for the signed-in pages: shop, navigation, extra status and sign out. */
export function AdminHeader({ me, children }: { me: Me; children?: React.ReactNode }) {
  const path = usePathname();

  async function signOut() {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    location.assign("/login");
  }

  return (
    <header className="print:hidden sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-200 bg-stone-50/95 px-4 py-3 backdrop-blur">
      <div className="min-w-0">
        <p className="truncate font-semibold">{me.shop_name}</p>
        <p className="text-xs text-stone-500">{me.username} · {me.role}</p>
      </div>
      <nav className="flex gap-1">
        {LINKS.filter((l) => !l.ownerOnly || me.role === "owner").map((l) => (
          <Link key={l.href} href={l.href}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              path === l.href ? "bg-stone-900 text-white" : "text-stone-700 hover:bg-stone-200"}`}>
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {children}
        <Button variant="outline" className="h-9" onClick={signOut}>Sign out</Button>
      </div>
    </header>
  );
}
