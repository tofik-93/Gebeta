export function MessagePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md px-4 flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="text-stone-600">{children}</div>
    </main>
  );
}
