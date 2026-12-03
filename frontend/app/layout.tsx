import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "QR Menu" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-stone-50 font-sans text-stone-900 antialiased">
        <div className="mx-auto min-h-dvh max-w-md px-4 pb-28">{children}</div>
      </body>
    </html>
  );
}
