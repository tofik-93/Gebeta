"use client";

import { MAX_QUANTITY } from "@/lib/cart";

/** − / + control for 1..20. With onRemove, pressing − at 1 removes the item. */
export function QuantityStepper({
  value,
  onChange,
  onRemove,
  label,
}: {
  value: number;
  onChange: (q: number) => void;
  onRemove?: () => void;
  label: string;
}) {
  const btn =
    "size-9 rounded-full border border-stone-300 bg-white text-lg leading-none disabled:opacity-40";
  const removes = value <= 1 && onRemove !== undefined;
  return (
    <div className="flex items-center gap-2" role="group" aria-label={`Quantity of ${label}`}>
      <button type="button" className={btn}
        onClick={() => (removes ? onRemove() : onChange(value - 1))}
        disabled={value <= 1 && !removes}
        aria-label={removes ? `Remove ${label}` : `One less ${label}`}>
        −
      </button>
      <span className="w-6 text-center tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)}
        disabled={value >= MAX_QUANTITY} aria-label={`One more ${label}`}>
        +
      </button>
    </div>
  );
}
