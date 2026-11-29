import { describe, expect, it } from 'vitest';
import { promptSections, wordDiff } from './diff';

describe('word diff', () => {
  it('marks what the guide inserted and what it dropped, keeping whitespace', () => {
    expect(wordDiff('a red fox', 'a red fox trots')).toEqual([
      { kind: 'same', text: 'a red fox' },
      { kind: 'ins', text: ' trots' },
    ]);
    expect(wordDiff('a red fox', 'a fox')).toEqual([
      { kind: 'same', text: 'a ' },
      { kind: 'del', text: 'red ' },
      { kind: 'same', text: 'fox' },
    ]);
    expect(wordDiff('', 'new')).toEqual([{ kind: 'ins', text: 'new' }]);
    expect(wordDiff('same', 'same')).toEqual([{ kind: 'same', text: 'same' }]);
  });

  it('declines a diff too large to hold', () => {
    const big = Array.from({ length: 2100 }, (_, index) => `w${String(index)}`).join(' ');
    expect(wordDiff(big, `${big} more`)).toBeNull();
  });
});

describe('prompt sections', () => {
  it('splits a structured prompt on its keys and keeps free text whole', () => {
    expect(promptSections('integrated_multimodal_description: [Shot 1] A fox.\ncontinues here\noverall_soundscape: Wind.')).toEqual([
      { key: 'integrated_multimodal_description', text: '[Shot 1] A fox.\ncontinues here' },
      { key: 'overall_soundscape', text: 'Wind.' },
    ]);
    expect(promptSections('A red fox trots across a meadow.')).toEqual([{ key: null, text: 'A red fox trots across a meadow.' }]);
    expect(promptSections('')).toEqual([]);
  });
});
