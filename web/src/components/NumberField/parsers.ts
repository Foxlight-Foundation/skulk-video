/**
 * A decimal in `[low, high]` rounded to hundredths; a cleared field is null,
 * which callers read as their default.
 */
export const decimalIn =
  (low: number, high: number) =>
  (text: string): number | null | undefined => {
    if (text.trim() === '') {
      return null;
    }
    const value = Number(text.trim());
    return Number.isFinite(value) && value >= low && value <= high ? Math.round(value * 100) / 100 : undefined;
  };
