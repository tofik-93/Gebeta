import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "outline" | "ghost";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-brand-foreground hover:bg-brand/90",
  outline: "border border-stone-300 bg-white text-stone-900 hover:bg-stone-50",
  ghost: "text-stone-600 hover:bg-stone-100",
};

export function buttonClass(variant: Variant = "primary", extra = "") {
  return [
    "inline-flex items-center justify-center gap-2 rounded-lg px-4 h-11 text-sm font-medium",
    "transition-[color,background-color,border-color,transform] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
    variants[variant],
    extra,
  ].join(" ");
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}
