import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The component convention, enforced: every folder under `src/components`
 * is one component named after the folder, with its implementation, its
 * types file, its story, its test and its index. A component without a
 * story or a test does not exist.
 */
const root = join(__dirname);

const components = readdirSync(root).filter((name) => statSync(join(root, name)).isDirectory());

describe('component convention', () => {
  it('finds at least one component', () => {
    expect(components.length).toBeGreaterThan(0);
  });

  for (const name of components) {
    it(`${name} has implementation, types, story, test and index`, () => {
      const files = new Set(readdirSync(join(root, name)));
      for (const required of [
        `${name}.tsx`,
        `${name}.types.ts`,
        `${name}.stories.tsx`,
        `${name}.test.tsx`,
        'index.ts',
      ]) {
        expect(files.has(required), `${name}/${required} is missing`).toBe(true);
      }
    });
  }
});
