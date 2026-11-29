/**
 * How the graph paces itself, in milliseconds. An edit plans again after a
 * pause, so typing does not plan on every key; a fact a new plan changed
 * stays amber for a moment. Mutable so tests can shorten the waits.
 */
export const timing = {
  replanMs: 600,
  rippleMs: 1600,
};
