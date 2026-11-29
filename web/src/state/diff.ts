/** One run of a word diff: kept, inserted by the guide, or dropped from mine. */
export interface DiffRun {
  kind: 'same' | 'ins' | 'del';
  text: string;
}

/** Word-level diffs above this many cells are not computed; the whole text is shown as one run. */
export const DIFF_CELLS = 4000000;

const tokens = (text: string): string[] => text.split(/(\s+)/).filter((token) => token.length > 0);

/**
 * Word-level diff of mine against the guide's rewrite by longest common
 * subsequence, whitespace kept as tokens so the runs re-join exactly.
 */
export const wordDiff = (mine: string, theirs: string): DiffRun[] | null => {
  const a = tokens(mine);
  const b = tokens(theirs);
  if (a.length * b.length > DIFF_CELLS) {
    return null;
  }
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] = a[i] === b[j] ? (table[(i + 1) * cols + j + 1] ?? 0) + 1 : Math.max(table[(i + 1) * cols + j] ?? 0, table[i * cols + j + 1] ?? 0);
    }
  }
  const runs: DiffRun[] = [];
  const push = (kind: DiffRun['kind'], text: string): void => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) {
      last.text += text;
    } else {
      runs.push({ kind, text });
    }
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push('same', a[i] ?? '');
      i += 1;
      j += 1;
    } else if ((table[(i + 1) * cols + j] ?? 0) >= (table[i * cols + j + 1] ?? 0)) {
      push('del', a[i] ?? '');
      i += 1;
    } else {
      push('ins', b[j] ?? '');
      j += 1;
    }
  }
  for (; i < a.length; i += 1) {
    push('del', a[i] ?? '');
  }
  for (; j < b.length; j += 1) {
    push('ins', b[j] ?? '');
  }
  return runs;
};

export interface PromptSection {
  /** The structured key, or null for free text. */
  key: string | null;
  text: string;
}

/**
 * The sections of a structured prompt: lines that open with a snake_case
 * key and a colon start one; text before any key is a keyless section.
 */
export const promptSections = (prompt: string): PromptSection[] => {
  const sections: PromptSection[] = [];
  for (const line of prompt.split('\n')) {
    const match = /^([a-z][a-z0-9_]*):\s*(.*)$/.exec(line);
    const last = sections[sections.length - 1];
    if (match !== null) {
      sections.push({ key: match[1] ?? null, text: match[2] ?? '' });
    } else if (last !== undefined) {
      last.text = last.text.length === 0 ? line : `${last.text}\n${line}`;
    } else if (line.trim().length > 0) {
      sections.push({ key: null, text: line });
    }
  }
  return sections.map((section) => ({ ...section, text: section.text.trim() }));
};
