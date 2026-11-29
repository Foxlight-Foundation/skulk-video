/**
 * Bounds the child enforces, as the web app needs to know them.
 *
 * The generated schema modules drop `maxLength`, so these are written here
 * and `limits.test.ts` fails if the schemas move. They exist so a request the
 * child will refuse is never offered as though it would be accepted.
 */

/** The longest prompt a render request may carry (`RenderRequest.prompt`). */
export const PROMPT_MAX_CHARS = 8000;

/** The longest rewrite the guide may return (`RefineResult.prompt`), which is larger. */
export const REFINED_MAX_CHARS = 12000;

/**
 * A prompt's length as the child counts it.
 *
 * The bound is a Pydantic one, so it counts code points; a string's `length`
 * counts UTF-16 units and reads an emoji as two. Counting the child's way
 * keeps a prompt it would accept from being refused here.
 */
export const promptLength = (prompt: string): number => {
  let count = 0;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the iterator walks code points
  for (const _codePoint of prompt) {
    count += 1;
  }
  return count;
};
