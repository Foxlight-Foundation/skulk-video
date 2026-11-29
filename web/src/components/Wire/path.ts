/** The cubic path between two port centres. */
export const wirePath = (from: readonly [number, number], to: readonly [number, number]): string => {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const dx = Math.max(40, (x2 - x1) / 2);
  return `M${String(x1)} ${String(y1)} C ${String(x1 + dx)} ${String(y1)}, ${String(x2 - dx)} ${String(y2)}, ${String(x2)} ${String(y2)}`;
};
