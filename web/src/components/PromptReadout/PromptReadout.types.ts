export interface PromptSection {
  /** The structured key: `integrated_multimodal_description`. */
  key: string;
  text: string;
}

export interface PromptReadoutProps {
  /** The prompt as the model received it, section by section. */
  sections: readonly PromptSection[];
  /** Copies the whole prompt; the `COPY` link shows only with it. */
  onCopy?: (() => void) | undefined;
  /** The section label; `Prompt as rendered` by default. */
  title?: string;
  'data-testid'?: string;
}
