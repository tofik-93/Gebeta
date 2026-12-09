import Link from "next/link";
import { MessagePage } from "@/components/message-page";

export default function Home() {
  return (
    <MessagePage title="Scan the QR code on your table">
      <p>Point your phone's camera at the code on your table to see the menu and order.</p>
      <p className="mt-6 text-sm">
        Staff?{" "}
        <Link href="/login" className="font-medium text-stone-900 underline">
          Sign in
        </Link>
      </p>
    </MessagePage>
  );
}
