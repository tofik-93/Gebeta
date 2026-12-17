"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

type Tone = "success" | "info" | "error";
type Toast = { id: number; text: string; tone: Tone };

const TONE: Record<Tone, string> = {
  success: "bg-stone-900 text-white",
  info: "bg-white text-stone-900 border border-stone-200",
  error: "bg-red-700 text-white",
};

/** A short vibration on phones that support it (Android); silently does nothing elsewhere. */
export function buzz(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}

const Ctx = createContext<{ toast: (text: string, tone?: Tone) => void } | null>(null);

export function useFeedback() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFeedback needs <Feedback> above it");
  return ctx;
}

/**
 * Wraps the customer pages: small pop-up messages at the bottom of the screen, and
 * animations that switch off when the phone asks for reduced motion.
 */
export function Feedback({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);

  const toast = useCallback((text: string, tone: Tone = "success") => {
    const id = ++next.current;
    // Keep at most two on screen so quick taps do not stack up a wall of messages.
    setToasts((prev) => [...prev.slice(-1), { id, text, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2200);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <MotionConfig reducedMotion="user">
      <Ctx.Provider value={value}>
        {children}
        <div aria-live="polite" role="status"
          className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex flex-col items-center gap-2 px-4">
          <AnimatePresence initial={false}>
            {toasts.map((t) => (
              <motion.div key={t.id} layout
                initial={{ opacity: 0, y: 16, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95, transition: { duration: 0.15 } }}
                transition={{ type: "spring", stiffness: 500, damping: 32 }}
                className={`max-w-sm rounded-full px-4 py-2 text-sm font-medium shadow-lg ${TONE[t.tone]}`}>
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </Ctx.Provider>
    </MotionConfig>
  );
}
