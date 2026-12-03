import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · QR Menu" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Only same-site paths, so the link cannot send someone to another website after sign-in.
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
    ? next : "/staff/orders";
  return (
    <main className="flex min-h-[80vh] flex-col justify-center">
      <h1 className="mb-1 text-2xl font-semibold">Sign in</h1>
      <p className="mb-6 text-stone-600">For café staff and owners.</p>
      <LoginForm next={safeNext} />
    </main>
  );
}
