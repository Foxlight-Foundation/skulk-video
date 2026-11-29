export interface ToggleProps {
  on: boolean;
  onChange: (on: boolean) => void;
  /** The label beside the switch: `Generate audio`. */
  label: string;
  disabled?: boolean;
  'data-testid'?: string;
}
