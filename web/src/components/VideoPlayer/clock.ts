/** `0:01.69` from seconds. */
export const clock = (seconds: number): string => {
  // Round to centiseconds first so 59.999 becomes 1:00.00, never 0:60.00.
  const centiseconds = Math.round(Math.max(0, seconds) * 100);
  const minutes = Math.floor(centiseconds / 6000);
  const rest = (centiseconds - minutes * 6000) / 100;
  return `${String(minutes)}:${rest.toFixed(2).padStart(5, '0')}`;
};
