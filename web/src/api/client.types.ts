import type { AssetsReport } from './schema/assets-report';
import type { TakesReport } from './schema/takes-report';
import type { OperationLog } from './schema/operation-log';
import type { OperationPage } from './schema/operation-page';
import type { OperationPlan } from './schema/operation-plan';
import type { OperationStatus } from './schema/operation-status';
import type { ReadinessReport } from './schema/readiness';
import type { RefineRequest } from './schema/refine-request';
import type { RefineResult } from './schema/refine-result';
import type { RenderPlan } from './schema/render-plan';
import type { RenderRequest } from './schema/render-request';
import type { RenderResult } from './schema/render-result';

/** The `fetch` the client calls; the browser's by default, a fake in tests. */
export type Fetch = (input: URL, init?: RequestInit) => Promise<Response>;

export interface ClientOptions {
  /**
   * The ticket root the child routes under, `/s/<ticket>/`, from
   * `ticketRoot(location.href)`; the packed app is served one segment below
   * it, so the page directory itself is not the base.
   */
  base: URL;
  fetch?: Fetch;
}

/** An operation status whose recorded input and result carry their contract types. */
export type Status<Input, Result> = Omit<OperationStatus, 'input' | 'result'> & {
  input?: Input | null | undefined;
  result?: Result | null | undefined;
};

/** A listing page of typed statuses; listings omit inputs and results. */
export type Page<Input, Result> = Omit<OperationPage, 'operations'> & {
  operations: Status<Input, Result>[];
};

/** A reviewed plan whose completed input carries its contract type. */
export type Plan<Input> = Omit<OperationPlan, 'input'> & { input?: Input | null | undefined };

/**
 * The six verbs of one operation route (`/api/render`, `/api/refine`). A
 * start without an id is keyed by the input's digest, so the same input
 * returns the existing record; pass a fresh id to run it again.
 */
export interface Operations<Input, Result> {
  start(input: Input, operationId?: string): Promise<Status<Input, Result>>;
  status(operationId: string): Promise<Status<Input, Result>>;
  cancel(operationId: string): Promise<Status<Input, Result>>;
  list(offset?: number): Promise<Page<Input, Result>>;
  log(operationId: string, offset?: number): Promise<OperationLog>;
  plan(input: Input): Promise<Plan<Input>>;
}

/**
 * What an upload answers: the library listing with the new digest, or only
 * the digest when the listing after the import could not be produced.
 */
export type UploadReport = Partial<AssetsReport> & { imported: string };

/** Housekeeping on one finished take. */
export interface Takes {
  /** The marks as they stand, for a page that has just loaded. */
  list(): Promise<TakesReport>;
  /** Protect a take from the journal's pruning, or release it. */
  keep(operationId: string, kept: boolean): Promise<TakesReport>;
  /** Remove a take's clip and thumbnail; the record of what ran remains. */
  remove(operationId: string): Promise<TakesReport>;
}

export interface Assets {
  list(): Promise<AssetsReport>;
  /** An empty label clears it. */
  label(assetSha256: string, label: string): Promise<AssetsReport>;
  remove(assetSha256: string): Promise<AssetsReport>;
  /** Import a media file by its absolute path on the studio's host. */
  importPath(path: string): Promise<AssetsReport>;
  /** Add a finished take's clip to the library, so another shot can follow it. */
  take(operationId: string): Promise<AssetsReport>;
  upload(file: Blob): Promise<UploadReport>;
}

export interface Media {
  /** URL of a finished clip or thumbnail from the path a render result carries. */
  render(resultPath: string): URL;
  /** URL of a library asset's bytes. */
  asset(assetSha256: string): URL;
  /** The whole refined prompt of a refine operation, uncut. */
  refinement(operationId: string): Promise<string>;
  /** The license notice page. */
  notice(): URL;
  /** The notice's text: the title, the model's NOTICE, and the powered-by line. */
  noticeText(): Promise<string>;
}

export interface StudioClient {
  /** Include the selected card's controls without loading a model. */
  readiness(model?: string | null): Promise<ReadinessReport>;
  plan(request: RenderRequest): Promise<RenderPlan>;
  render: Operations<RenderRequest, RenderResult>;
  refine: Operations<RefineRequest, RefineResult>;
  assets: Assets;
  takes: Takes;
  media: Media;
}
