export function MessagePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="text-stone-600">{children}</div>
    </main>
  );
}
