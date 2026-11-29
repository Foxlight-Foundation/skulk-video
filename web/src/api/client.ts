/**
 * Browser-to-capability boundary, separate from the child-to-Skulk HTTP client
 * in Python. The browser calls only this child's ticket-rooted routes. Its
 * generated types combine application contracts with SDK operation envelopes;
 * the SDK control socket itself is never exposed to browser code.
 *
 * A successful HTTP reply can still describe failed or interrupted work.
 * Callers must distinguish request admission from job completion. Components
 * use stores/action helpers rather than inventing clients or Skulk requests.
 */
import type { AssetsCall } from './schema/assets-call';
import type { TakesReport } from './schema/takes-report';
import type { AssetsReport } from './schema/assets-report';
import type { OperationCall } from './schema/operation-call';
import type { OperationLog } from './schema/operation-log';
import type { ReadinessReport } from './schema/readiness';
import type { RenderPlan } from './schema/render-plan';
import type { RenderRequest } from './schema/render-request';
import type { Assets, ClientOptions, Fetch, Media, Operations, Page, Plan, Status, StudioClient, UploadReport, Takes } from './client.types';

/** A refusal from the child: its status and the one-line reason it gave. */
export class StudioApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'StudioApiError';
    this.status = status;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The segment the child mounts the packed app under, beside its routes. */
const APP_MOUNT = 'app/';

/**
 * The ticket root the child routes under, from the page's own URL. The packed
 * app is served at `/s/<ticket>/`, where the routes are; a bookmark from the
 * old `/s/<ticket>/app/` mount still works, so that segment is dropped when
 * present. The Vite dev server sits on the root as well.
 */
export const ticketRoot = (href: string | URL): URL => {
  const directory = new URL('.', href);
  if (directory.pathname.endsWith(`/${APP_MOUNT}`)) {
    directory.pathname = directory.pathname.slice(0, -APP_MOUNT.length);
  }
  return directory;
};

/**
 * Every refusal is `{"error": message}`; when a reply is not even that, the
 * status code is the message.
 */
const refusal = async (response: Response): Promise<StudioApiError> => {
  const body: unknown = await response.json().catch(() => null);
  const message = isObject(body) && typeof body['error'] === 'string' ? body['error'] : `request failed (${String(response.status)})`;
  return new StudioApiError(response.status, message);
};

const parse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    throw await refusal(response);
  }
  const body: unknown = await response.json();
  if (!isObject(body)) {
    throw new StudioApiError(response.status, 'the reply is not an object');
  }
  return body as T;
};

/**
 * The child's HTTP client. Paths are resolved against the ticket root
 * (`ticketRoot(location.href)`) so the ticket the child put in the URL
 * travels with every request; the child refuses anything without it before
 * routing.
 */
export const createClient = ({ base, fetch: fetchImpl }: ClientOptions): StudioClient => {
  const call: Fetch = fetchImpl ?? ((input, init) => fetch(input, init));
  const url = (path: string): URL => new URL(path, base);

  const post = async <T>(path: string, body: unknown): Promise<T> =>
    parse<T>(
      await call(url(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  // Inputs travel as the envelope's JSON map; their contract types are the
  // caller's, checked at the call site.
  type Payload = NonNullable<OperationCall['input']>;
  const operations = <Input, Result>(path: string): Operations<Input, Result> => {
    const send = <T>(body: OperationCall): Promise<T> => post<T>(path, body);
    return {
      start: (input, operationId) =>
        send<Status<Input, Result>>(
          operationId === undefined
            ? { op: 'start', input: input as Payload }
            : { op: 'start', input: input as Payload, operation_id: operationId },
        ),
      status: (operationId) => send<Status<Input, Result>>({ op: 'status', operation_id: operationId }),
      cancel: (operationId) => send<Status<Input, Result>>({ op: 'cancel', operation_id: operationId }),
      list: (offset) => send<Page<Input, Result>>(offset === undefined ? { op: 'list' } : { op: 'list', offset }),
      log: (operationId, offset) =>
        send<OperationLog>(offset === undefined ? { op: 'log', operation_id: operationId } : { op: 'log', operation_id: operationId, offset }),
      plan: (input) => send<Plan<Input>>({ op: 'plan', input: input as Payload }),
    };
  };

  const assetsCall = (body: AssetsCall): Promise<AssetsReport> => post<AssetsReport>('api/assets', body);

  const assets: Assets = {
    list: () => assetsCall({ op: 'list' }),
    label: (assetSha256, label) => assetsCall({ op: 'label', asset_sha256: assetSha256, label }),
    remove: (assetSha256) => assetsCall({ op: 'remove', asset_sha256: assetSha256 }),
    importPath: (path) => assetsCall({ op: 'import', path }),
    take: (operationId) => assetsCall({ op: 'take', operation_id: operationId }),
    upload: async (file) => parse<UploadReport>(await call(url('api/assets/upload'), { method: 'PUT', body: file })),
  };

  const takes: Takes = {
    list: () => post<TakesReport>('api/takes', { op: 'list' }),
    keep: (operationId, kept) => post<TakesReport>('api/takes', { op: kept ? 'keep' : 'forget', operation_id: operationId }),
    remove: (operationId) => post<TakesReport>('api/takes', { op: 'delete', operation_id: operationId }),
  };

  const media: Media = {
    // The child serves clips and thumbnails by file name; a result's path is
    // inside the studio root and only its last segment addresses the file.
    render: (resultPath) => url(`media/renders/${resultPath.split('/').pop() ?? ''}`),
    asset: (assetSha256) => url(`media/assets/${assetSha256}`),
    refinement: async (operationId) => {
      const response = await call(url(`api/refinement/${operationId}`));
      if (!response.ok) {
        throw await refusal(response);
      }
      return response.text();
    },
    notice: () => url('notice'),
    noticeText: async () => {
      const response = await call(url('notice'));
      if (!response.ok) {
        throw await refusal(response);
      }
      return response.text();
    },
  };

  return {
    // The readiness route ignores its body; a POST keeps the same-origin gate.
    readiness: (model) => post<ReadinessReport>('api/readiness', model == null ? {} : { model }),
    plan: (request: RenderRequest) => post<RenderPlan>('api/plan', request),
    render: operations('api/render'),
    refine: operations('api/refine'),
    assets,
    takes,
    media,
  };
};
