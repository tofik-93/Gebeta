/** 3000 santim → "30 birr"; 2550 → "25.50 birr". */
export function birr(cents: number): string {
  const whole = cents % 100 === 0;
  const amount = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${amount} birr`;
}
