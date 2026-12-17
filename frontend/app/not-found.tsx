import { MessagePage } from "@/components/message-page";

export default function NotFound() {
  return (
    <MessagePage title="We couldn't find this menu">
      <p>The QR code may be old or belong to another café. Please ask a member of staff for help.</p>
    </MessagePage>
  );
}
