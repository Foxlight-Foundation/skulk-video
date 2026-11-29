import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The typefaces are redistributed under the SIL Open Font License, which
 * requires each copy to carry the copyright notices and the license text.
 * The notice ships as a public file, so every build (and every packed
 * release) contains it beside the font files.
 */
describe('font notices', () => {
  const notice = readFileSync(join(__dirname, '..', '..', 'public', 'NOTICE-fonts.txt'), 'utf8');

  it('carries both copyright notices and the license text', () => {
    expect(notice).toContain('Copyright 2022 The Instrument Sans Project Authors');
    expect(notice).toContain('Copyright 2020 The JetBrains Mono Project Authors');
    expect(notice.match(/SIL OPEN FONT LICENSE Version 1\.1/g)).toHaveLength(2);
    expect(notice).toContain('PERMISSION & CONDITIONS');
  });
});
