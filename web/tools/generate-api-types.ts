// Generates the TypeScript types of the child's contract from the JSON
// schemas in `../schemas/`, one module per schema under `src/api/schema/`.
// Run `npm run gen:api` after a schema changes; `src/api/schema.test.ts`
// fails when the committed modules drift from the schemas.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';

const here = dirname(fileURLToPath(import.meta.url));
export const schemasDir = resolve(here, '../../schemas');
export const outDir = resolve(here, '../src/api/schema');

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Pydantic titles every property; the generator would mint a named type per
 * property and the names collide (`Label`, `Kind`). Only the root and the
 * `$defs` entries keep their titles, so those become the exported types and
 * everything else is inlined. The generator reads draft-7 tuples (`items` as
 * an array) but not the 2020-12 `prefixItems` Pydantic writes; a bounded
 * list keeps its element type and drops the count bounds, which would
 * otherwise become a union of every allowed length.
 */
const prepare = (value: unknown, keepTitle: boolean): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      prepare(item, false);
    }
    return;
  }
  if (!isNode(value)) {
    return;
  }
  if (!keepTitle) {
    delete value['title'];
  }
  if (Array.isArray(value['prefixItems'])) {
    value['items'] = value['prefixItems'];
    delete value['prefixItems'];
    value['additionalItems'] = false;
  } else if (value['type'] === 'array') {
    delete value['minItems'];
    delete value['maxItems'];
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === '$defs' && isNode(child)) {
      for (const definition of Object.values(child)) {
        prepare(definition, true);
      }
    } else if ((key === 'properties' || key === 'patternProperties') && isNode(child)) {
      // The keys of this map are property names, not schema keywords: walking
      // it as a schema would delete a property that happens to be called
      // `title`, which is how a contract field of that name went missing.
      for (const property of Object.values(child)) {
        prepare(property, false);
      }
    } else if (key !== 'enum' && key !== 'default' && key !== 'examples') {
      prepare(child, false);
    }
  }
};

/** Module name for a schema file: `video-studio-render-request-v1.json` gives `render-request`. */
export const moduleName = (file: string): string => file.replace(/^video-studio-/, '').replace(/-v\d+\.json$/, '');

/** The generated source of one schema's module. */
export const generate = async (file: string): Promise<string> => {
  const schema: unknown = JSON.parse(readFileSync(join(schemasDir, file), 'utf8'));
  if (!isNode(schema) || typeof schema['title'] !== 'string') {
    throw new Error(`${file} has no title`);
  }
  prepare(schema, true);
  const body = await compile(schema, schema['title'], {
    bannerComment: '',
    additionalProperties: false,
    // The only index signatures are JSON maps (`dict[str, JsonValue]`), whose
    // values are already `unknown`; a strict signature would add a redundant
    // `| undefined` the lint refuses.
    strictIndexSignatures: false,
    declareExternallyReferenced: true,
    style: { singleQuote: true, printWidth: 120 },
  });
  return `// GENERATED from schemas/${file} by tools/generate-api-types.ts; do not edit.\n\n${body}`;
};

/** Every schema the child publishes, in a stable order. */
export const schemaFiles = (): string[] =>
  readdirSync(schemasDir)
    .filter((name) => name.endsWith('.json'))
    .sort();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(outDir, { recursive: true });
  for (const file of schemaFiles()) {
    writeFileSync(join(outDir, `${moduleName(file)}.ts`), await generate(file));
    console.log(`${file} -> src/api/schema/${moduleName(file)}.ts`);
  }
}
