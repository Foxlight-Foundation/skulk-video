// GENERATED from schemas/video-studio-assets-call-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * One verb of the asset library.
 *
 * ``list``; ``import`` a host file; ``take`` a finished take's clip into the
 * library, so it can guide another render; ``label``; ``remove``.
 */
export interface AssetsCall {
  asset_sha256?: string | null;
  /**
   * Operator label; empty clears it.
   */
  label?: string | null;
  op: 'list' | 'import' | 'take' | 'label' | 'remove';
  /**
   * The finished take whose clip to add to the library.
   */
  operation_id?: string | null;
  /**
   * Absolute path of a media file on this host to import.
   */
  path?: string | null;
}
