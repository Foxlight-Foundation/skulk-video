/** A field of the engine tier, each a change the shot can make against its preset. */
export type EngineFieldName = 'steps' | 'adapter' | 'strength' | 'canvas' | 'sampler' | 'scheduler' | 'videoShift' | 'audioShift' | 'referenceSizing';

/** One adapter the card offers for the shot's mode. */
export interface AdapterChoice {
  name: string;
  /** Mono note: `4 steps`. */
  meta: string;
}

/**
 * The engine's settings beyond the preset's adapter and steps, each one of
 * the engine's own choices: the lists and defaults come from the card, the
 * studio adds none.
 */
export interface EngineSettingsProps {
  sampler: string;
  samplers: readonly string[];
  onSampler: (sampler: string) => void;
  scheduler: string;
  schedulers: readonly string[];
  onScheduler: (scheduler: string) => void;
  /** The video shift the shot sets; null keeps what the adapter or card gives. */
  videoShift: number | null;
  /** The audio shift the shot sets; null keeps what the adapter or card gives. */
  audioShift: number | null;
  /** What the render uses when the shot sets no video shift, and from where: `6 · adapter`. */
  videoShiftDefault: string;
  /** The same for the audio shift. */
  audioShiftDefault: string;
  /** The range either shift accepts. */
  shiftBounds: readonly [number, number];
  onVideoShift: (shift: number | null) => void;
  onAudioShift: (shift: number | null) => void;
  /** Reference sizing of a reference render; absent for any other mode. */
  referenceSizing?: 'match' | 'max' | undefined;
  onReferenceSizing?: ((sizing: 'match' | 'max') => void) | undefined;
}

/** The engine tier, unfolded from the preset: its values, what they cost, and where they depart. */
export interface EngineTierProps {
  steps: number;
  onSteps: (steps: number) => void;
  /** The adapter, or null for the full step schedule. */
  adapter: string | null;
  /** The step count the adapter was distilled for, when the card says. */
  distilledSteps: number | null;
  adapters: readonly AdapterChoice[];
  /** The note on the no-adapter choice: `full schedule · 20 steps`. */
  fullSchedule: string;
  onAdapter: (adapter: string | null) => void;
  /** The strength the shot sets; null leaves the card's own. */
  strength: number | null;
  /** The card's strength for this adapter, shown when the shot sets none. */
  cardStrength: number | null;
  onStrength: (strength: number | null) => void;
  canvas: 'trained' | 'draft' | 'custom';
  /** The pixel canvas the choice renders at, for the shot's shape. */
  canvasSize: { width: number; height: number };
  /** Whether the card has a draft edge below its trained one. */
  draftAvailable: boolean;
  onCanvas: (canvas: 'trained' | 'draft' | 'custom') => void;
  /** Commits an exact size; answers why it cannot be used, or null once it is. */
  onCustomSize: (width: number, height: number) => string | null;
  /** What each departed field was on the preset: `{ steps: '4' }`. */
  was: Partial<Record<EngineFieldName, string>>;
  onResetField: (field: EngineFieldName) => void;
  /** The shot's estimate as words, `~6 min`; null where the lane is unmeasured. */
  estimate: string | null;
  /** The preset's own estimate at the same shape, for the change in cost. */
  presetEstimate: string | null;
  /** The engine's further settings; absent from a host that publishes none. */
  settings?: EngineSettingsProps | undefined;
}

export interface QualityEditorProps {
  /** The card's presets, cheapest first. */
  presets: readonly { name: string; title: string }[];
  /** The preset the shot is on; engine-tier changes keep it selected. */
  preset: string;
  /** Applies a preset, clearing every change; choosing the selected one resets to it. */
  onPreset: (name: string) => void;
  /** Clears every change, back to the preset. */
  onReset: () => void;
  /** What the preset resolves to as the shot stands: `8 steps · turbo_8step · 1344×768`. */
  summary: string;
  /** The engine tier; absent when the card reports no engine facts. */
  engine?: EngineTierProps | undefined;
  /** Opens the engine tier at first render; it opens itself when the shot has changes. */
  defaultOpen?: boolean;
  'data-testid'?: string;
}
