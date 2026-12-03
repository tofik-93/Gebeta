type Item = { id: number; name: string; price: number; available: boolean };

const API = process.env.API_URL ?? "http://127.0.0.1:8000";

export default async function Menu({ params }: { params: Promise<{ shop: string; table: string }> }) {
  const { shop, table } = await params;
  const res = await fetch(`${API}/shops/${encodeURIComponent(shop)}/menu`, { cache: "no-store" });
  if (!res.ok) return <p>Menu not found. Please ask the staff.</p>;
  const items: Item[] = await res.json();

  return (
    <main>
      <h1>Menu</h1>
      <p>Table {table}</p>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {items.map((i) => (
          <li key={i.id} style={{ display: "flex", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid #ddd" }}>
            <span>{i.name}{!i.available && " (sold out)"}</span>
            <strong>{i.price} birr</strong>
          </li>
        ))}
      </ul>
    </main>
  );
}
