/** 3000 santim → "30 birr"; 2550 → "25.50 birr". */
export function birr(cents: number): string {
  const whole = cents % 100 === 0;
  const amount = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${amount} birr`;
}

/** "30" → 3000, "25.5" → 2550. Null for anything that is not a positive amount with up to 2 decimals. */
export function parseBirr(text: string): number | null {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

/** 2550 → "25.50" for an input box. */
export const birrInput = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
