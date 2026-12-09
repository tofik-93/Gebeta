import { Feedback } from "@/components/feedback";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Feedback>
      <div className="mx-auto min-h-dvh max-w-md px-4 pb-28">{children}</div>
    </Feedback>
  );
}
