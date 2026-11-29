import { describe, expect, it, vi } from 'vitest';
import { createClient, StudioApiError, ticketRoot } from './client';
import type { Fetch } from './client.types';

const base = new URL('http://127.0.0.1:63077/s/ticket123/');

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fetch that answers every call with `reply` and records what it was asked. */
const fake = (reply: Response | ((input: URL, init?: RequestInit) => Response)) => {
  const calls: { url: string; method: string; body: unknown; contentType: string | undefined }[] = [];
  const fetchImpl: Fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    const raw = init?.body;
    calls.push({
      url: input.toString(),
      method: init?.method ?? 'GET',
      body: typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw,
      contentType: headers.get('Content-Type') ?? undefined,
    });
    return Promise.resolve(typeof reply === 'function' ? reply(input, init) : reply.clone());
  };
  return { calls, fetchImpl };
};

describe('ticketRoot', () => {
  it('drops the app mount so the packed page reaches the routes', () => {
    expect(ticketRoot('http://127.0.0.1:63077/s/ticket123/app/index.html').toString()).toBe('http://127.0.0.1:63077/s/ticket123/');
    expect(ticketRoot('http://127.0.0.1:63077/s/ticket123/app/').toString()).toBe('http://127.0.0.1:63077/s/ticket123/');
    expect(ticketRoot('http://127.0.0.1:63077/s/ticket123/').toString()).toBe('http://127.0.0.1:63077/s/ticket123/');
  });

  it('leaves a page already at the ticket root, a deep app path, and the dev root alone', () => {
    expect(ticketRoot('http://127.0.0.1:63077/s/ticket123/').toString()).toBe('http://127.0.0.1:63077/s/ticket123/');
    expect(ticketRoot('http://127.0.0.1:63077/s/ticket123/app/assets/index-abc.js').toString()).toBe('http://127.0.0.1:63077/s/ticket123/app/assets/');
    expect(ticketRoot('http://localhost:5175/').toString()).toBe('http://localhost:5175/');
    expect(ticketRoot(new URL('http://localhost:5175/index.html')).toString()).toBe('http://localhost:5175/');
  });

  it('feeds the client a base under which the routes resolve', async () => {
    const { calls, fetchImpl } = fake(json({ ready: true, api_reachable: true }));
    const client = createClient({ base: ticketRoot('http://127.0.0.1:63077/s/ticket123/app/index.html'), fetch: fetchImpl });
    await client.readiness();
    expect(calls[0]?.url).toBe('http://127.0.0.1:63077/s/ticket123/api/readiness');
  });
});

describe('createClient', () => {
  it('requests the selected model without changing the legacy empty request', async () => {
    const { calls, fetchImpl } = fake(json({ ready: true, api_reachable: true }));
    const client = createClient({ base, fetch: fetchImpl });
    await client.readiness('Lightricks/LTX-2.5-distilled-motion-comfy-int8');
    await client.readiness(null);
    expect(calls.map((call) => call.body)).toEqual([{ model: 'Lightricks/LTX-2.5-distilled-motion-comfy-int8' }, {}]);
  });

  it('keeps the ticket on every path by resolving against the page directory', async () => {
    const { calls, fetchImpl } = fake(json({ ready: true, api_reachable: true }));
    const client = createClient({ base, fetch: fetchImpl });
    await client.readiness();
    expect(calls[0]?.url).toBe('http://127.0.0.1:63077/s/ticket123/api/readiness');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.contentType).toBe('application/json');
    expect(calls[0]?.body).toEqual({});
  });

  it('posts a render request to plan and returns the plan', async () => {
    const plan = { plan_digest: 'a'.repeat(64), model: 'minimax/h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true };
    const { calls, fetchImpl } = fake(json(plan));
    const client = createClient({ base, fetch: fetchImpl });
    const answer = await client.plan({ prompt: 'a red fox', seconds: 4 });
    expect(answer.plan_digest).toBe(plan.plan_digest);
    expect(calls[0]?.url.endsWith('/api/plan')).toBe(true);
    expect(calls[0]?.body).toEqual({ prompt: 'a red fox', seconds: 4 });
  });

  it('speaks the six operation verbs on the render route', async () => {
    const status = { operation_id: 'op1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' };
    const { calls, fetchImpl } = fake((input) => {
      if (input.pathname.endsWith('/api/render')) {
        return json(status);
      }
      return json({ error: 'not found' }, 404);
    });
    const client = createClient({ base, fetch: fetchImpl });
    await client.render.start({ prompt: 'a red fox' });
    await client.render.start({ prompt: 'a red fox' }, 'again');
    await client.render.status('op1');
    await client.render.cancel('op1');
    await client.render.list();
    await client.render.list(16);
    await client.render.log('op1');
    await client.render.log('op1', 8192);
    await client.render.plan({ prompt: 'a red fox' });
    expect(calls.map((call) => call.body)).toEqual([
      { op: 'start', input: { prompt: 'a red fox' } },
      { op: 'start', input: { prompt: 'a red fox' }, operation_id: 'again' },
      { op: 'status', operation_id: 'op1' },
      { op: 'cancel', operation_id: 'op1' },
      { op: 'list' },
      { op: 'list', offset: 16 },
      { op: 'log', operation_id: 'op1' },
      { op: 'log', operation_id: 'op1', offset: 8192 },
      { op: 'plan', input: { prompt: 'a red fox' } },
    ]);
    expect(calls.every((call) => call.url.endsWith('/api/render'))).toBe(true);
  });

  it('uses the refine route for refine operations', async () => {
    const { calls, fetchImpl } = fake(json({ operation_id: 'r1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' }));
    const client = createClient({ base, fetch: fetchImpl });
    await client.refine.start({ prompt: 'a red fox', seconds: 4 }, 'r1');
    expect(calls[0]?.url.endsWith('/api/refine')).toBe(true);
  });

  it('sends the asset verbs and uploads raw bytes with PUT', async () => {
    const report = { count: 1, assets: [] };
    const { calls, fetchImpl } = fake(json(report));
    const client = createClient({ base, fetch: fetchImpl });
    await client.assets.list();
    await client.assets.label('f'.repeat(64), 'dawn');
    await client.assets.label('f'.repeat(64), '');
    await client.assets.remove('f'.repeat(64));
    await client.assets.importPath('/Users/tom/dawn.png');
    const file = new Blob(['png bytes'], { type: 'image/png' });
    await client.assets.upload(file);
    expect(calls.slice(0, 5).map((call) => call.body)).toEqual([
      { op: 'list' },
      { op: 'label', asset_sha256: 'f'.repeat(64), label: 'dawn' },
      { op: 'label', asset_sha256: 'f'.repeat(64), label: '' },
      { op: 'remove', asset_sha256: 'f'.repeat(64) },
      { op: 'import', path: '/Users/tom/dawn.png' },
    ]);
    expect(calls[5]?.method).toBe('PUT');
    expect(calls[5]?.url.endsWith('/api/assets/upload')).toBe(true);
    expect(calls[5]?.body).toBe(file);
    expect(calls[5]?.contentType).toBeUndefined();
  });

  it('accepts the degraded upload answer that carries only the digest', async () => {
    const { fetchImpl } = fake(json({ imported: 'e'.repeat(64) }));
    const client = createClient({ base, fetch: fetchImpl });
    const answer = await client.assets.upload(new Blob(['x']));
    expect(answer.imported).toBe('e'.repeat(64));
    expect(answer.assets).toBeUndefined();
  });

  it('turns a refusal into a StudioApiError with the child reason', async () => {
    const { fetchImpl } = fake(json({ error: 'the plan changed since it was reviewed' }, 409));
    const client = createClient({ base, fetch: fetchImpl });
    await expect(client.render.start({ prompt: 'x' })).rejects.toMatchObject({ name: 'StudioApiError', status: 409, message: 'the plan changed since it was reviewed' });
  });

  it('names the status when a refusal carries no reason', async () => {
    const { fetchImpl } = fake(new Response('gone', { status: 502 }));
    const client = createClient({ base, fetch: fetchImpl });
    const failure = await client.readiness().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(StudioApiError);
    expect((failure as StudioApiError).message).toBe('request failed (502)');
  });

  it('addresses media by the last segment of a result path and by digest', () => {
    const client = createClient({ base, fetch: vi.fn<Fetch>() });
    expect(client.media.render('/var/studio/renders/take-1.mp4').toString()).toBe('http://127.0.0.1:63077/s/ticket123/media/renders/take-1.mp4');
    expect(client.media.asset('c'.repeat(64)).toString()).toBe(`http://127.0.0.1:63077/s/ticket123/media/assets/${'c'.repeat(64)}`);
    expect(client.media.notice().toString()).toBe('http://127.0.0.1:63077/s/ticket123/notice');
  });

  it('fetches the notice as text', async () => {
    const { calls, fetchImpl } = fake(new Response('Skulk Video Studio\n\nNOTICE', { status: 200 }));
    const client = createClient({ base, fetch: fetchImpl });
    expect(await client.media.noticeText()).toContain('NOTICE');
    expect(calls[0]?.url.endsWith('/notice')).toBe(true);
  });

  it('fetches the whole refined prompt as text', async () => {
    const { calls, fetchImpl } = fake(new Response('the whole prompt', { status: 200 }));
    const client = createClient({ base, fetch: fetchImpl });
    expect(await client.media.refinement('r1')).toBe('the whole prompt');
    expect(calls[0]?.url.endsWith('/api/refinement/r1')).toBe(true);
    expect(calls[0]?.method).toBe('GET');
  });
});
