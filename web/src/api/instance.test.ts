import { afterEach, describe, expect, it } from 'vitest';
import type { StudioClient } from './client.types';
import { getClient, setClient } from './instance';

describe('client instance', () => {
  afterEach(() => {
    setClient(null);
  });

  it('throws until the app configures one, then hands it back', () => {
    expect(() => getClient()).toThrow('the studio client is not configured');
    const client = {} as StudioClient;
    setClient(client);
    expect(getClient()).toBe(client);
  });
});
