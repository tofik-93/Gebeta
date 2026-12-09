"use client";

import { MotionConfig, motion } from "motion/react";
import Link from "next/link";

const rise = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 26 } },
} as const;

export default function Home() {
  return (
    <MotionConfig reducedMotion="user">
      <motion.main initial="hidden" animate="show" transition={{ staggerChildren: 0.08 }}
        className="mx-auto flex min-h-[80vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <motion.div variants={rise} className="relative mb-4 size-28 rounded-3xl bg-white p-4 shadow-lg shadow-stone-200">
          <QrGlyph />
          {/* the scanning line */}
          <motion.span aria-hidden className="absolute inset-x-3 h-0.5 rounded-full bg-brand shadow-[0_0_12px_2px] shadow-brand/50"
            animate={{ top: ["18%", "82%", "18%"] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} />
        </motion.div>
        <motion.h1 variants={rise} className="text-xl font-semibold">Scan the QR code on your table</motion.h1>
        <motion.p variants={rise} className="text-stone-600">
          Point your phone&apos;s camera at the code on your table to see the menu and order.
        </motion.p>
        <motion.p variants={rise} className="mt-6 text-sm text-stone-600">
          Staff?{" "}
          <Link href="/login" className="font-medium text-stone-900 underline">
            Sign in
          </Link>
        </motion.p>
      </motion.main>
    </MotionConfig>
  );
}

/** A decorative QR-like pattern: three corner squares and a few dots. */
function QrGlyph() {
  const dots = [[9, 2], [7, 3], [9, 6], [3, 7], [7, 12], [9, 9], [11, 11], [13, 9], [9, 13], [12, 13], [13, 12]];
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-full text-stone-800">
      {[[0, 0], [10, 0], [0, 10]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width="5" height="5" rx="1" fill="none" stroke="currentColor" />
          <rect x={x + 2} y={y + 2} width="2" height="2" rx="0.4" fill="currentColor" />
        </g>
      ))}
      {dots.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1.4" height="1.4" rx="0.3" fill="currentColor" />
      ))}
    </svg>
  );
}
