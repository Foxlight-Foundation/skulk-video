import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generate, moduleName, outDir, schemaFiles } from '../../tools/generate-api-types';

/**
 * The committed schema modules are generated; this keeps them honest. When a
 * schema under `schemas/` changes, run `npm run gen:api` and commit the result.
 */
describe('api schema modules', () => {
  const files = schemaFiles();

  it('covers every schema the child publishes', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${moduleName(file)}.ts matches ${file}`, async () => {
      const committed = readFileSync(join(outDir, `${moduleName(file)}.ts`), 'utf8');
      expect(committed).toBe(await generate(file));
    });
  }
});
