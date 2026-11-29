export interface NumberFieldProps {
  /** The committed value; null is blank, which the caller reads as its default. */
  value: number | null;
  /**
   * Reads what is typed: a number to commit, null for a cleared field, or
   * undefined when the text is not (yet) a value this field accepts.
   */
  parse: (text: string) => number | null | undefined;
  /** Called with each value that lands: as it is typed, on blur, on Enter. */
  onCommit: (value: number | null) => void;
  /** Shown while blank, usually the default a blank value takes. */
  placeholder?: string | undefined;
  /** The field's accessible name. */
  label: string;
  /** The unit after the number: `s`, `px`, `frames`. */
  unit?: string | undefined;
  /** What the field accepts, said when a value is refused: `0 to 120 s`. */
  range?: string | undefined;
  /** Room for a long number, such as a seed. */
  wide?: boolean;
}
