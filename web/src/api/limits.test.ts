import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROMPT_MAX_CHARS, REFINED_MAX_CHARS, promptLength } from './limits';

/** `maxLength` of one property of a schema, read from the file the child ships. */
const bound = (file: string, property: string): number => {
  const schema = JSON.parse(readFileSync(join(process.cwd(), '..', 'schemas', file), 'utf8')) as {
    properties: Record<string, { maxLength?: number }>;
  };
  return schema.properties[property]?.maxLength ?? -1;
};

describe('limits', () => {
  it('matches the bounds the child enforces', () => {
    expect(PROMPT_MAX_CHARS).toBe(bound('video-studio-render-request-v1.json', 'prompt'));
    expect(REFINED_MAX_CHARS).toBe(bound('video-studio-refine-result-v1.json', 'prompt'));
  });

  it('records that a rewrite may be longer than a render will take', () => {
    // The gap is why the compose surface counts characters: a guide can
    // return more than a render request may carry.
    expect(REFINED_MAX_CHARS).toBeGreaterThan(PROMPT_MAX_CHARS);
  });

  it('counts a prompt the way the child does', () => {
    // Pydantic counts code points; a string's length counts UTF-16 units and
    // reads an emoji as two, which would refuse a prompt the child accepts.
    expect(promptLength('abc')).toBe(3);
    expect('🦊'.length).toBe(2);
    expect(promptLength('🦊')).toBe(1);
    expect(promptLength('🦊'.repeat(4001))).toBe(4001);
    expect(promptLength('🦊'.repeat(4001))).toBeLessThan(PROMPT_MAX_CHARS);
  });
});
