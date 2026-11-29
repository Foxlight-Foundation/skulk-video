export interface ControlSettingsProps {
  /** Names the fields for assistive technology: `Follow` reads `Follow strength`, `Follow from`, `Follow until`. */
  noun: string;
  /** The strength the shot sets; null takes `defaultStrength`. */
  strength: number | null;
  /** The card's ControlNet strength. */
  defaultStrength: number | null;
  strengthBounds: readonly [number, number];
  onStrength: (strength: number | null) => void;
  /** What the strength does, in this editor's terms. */
  strengthHint: string;
  /** Where the ControlNet starts and stops, as fractions of the schedule; null takes the default. */
  start: number | null;
  end: number | null;
  defaultWindow: readonly [number, number];
  onWindow: (start: number | null, end: number | null) => void;
  /** What the window covers, in this editor's terms. */
  windowHint: string;
}
