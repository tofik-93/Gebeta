"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { buzz } from "@/components/feedback";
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
  // The number slides up when it grows and down when it shrinks.
  const [prev, setPrev] = useState(value);
  const [dir, setDir] = useState(1);
  if (value !== prev) {
    setPrev(value);
    setDir(value > prev ? 1 : -1);
  }

  const btn =
    "size-9 rounded-full border border-stone-300 bg-white text-lg leading-none disabled:opacity-40";
  const removes = value <= 1 && onRemove !== undefined;
  return (
    <div className="flex items-center gap-2" role="group" aria-label={`Quantity of ${label}`}>
      <motion.button type="button" className={btn} whileTap={{ scale: 0.85 }}
        onClick={() => {
          buzz(8);
          if (removes) onRemove();
          else onChange(value - 1);
        }}
        disabled={value <= 1 && !removes}
        aria-label={removes ? `Remove ${label}` : `One less ${label}`}>
        −
      </motion.button>
      <span className="relative h-6 w-6 overflow-hidden text-center tabular-nums" aria-live="polite">
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.span key={value} custom={dir} className="absolute inset-0"
            variants={{
              enter: (d: number) => ({ y: d * 14, opacity: 0 }),
              center: { y: 0, opacity: 1 },
              exit: (d: number) => ({ y: d * -14, opacity: 0 }),
            }}
            initial="enter" animate="center" exit="exit"
            transition={{ type: "spring", stiffness: 600, damping: 35 }}>
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      <motion.button type="button" className={btn} whileTap={{ scale: 0.85 }}
        onClick={() => {
          buzz(8);
          onChange(value + 1);
        }}
        disabled={value >= MAX_QUANTITY} aria-label={`One more ${label}`}>
        +
      </motion.button>
    </div>
  );
}
