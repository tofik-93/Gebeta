"use client";

import { MessagePage } from "@/components/message-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <MessagePage title="The menu is not available right now">
      <p className="mb-4">Please try again in a moment, or ask a member of staff.</p>
      <Button onClick={reset}>Try again</Button>
    </MessagePage>
  );
}
