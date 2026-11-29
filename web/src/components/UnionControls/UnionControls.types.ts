import type { AssetRecord, CardEngine } from '../../api';
import type { DraftReference, WorkflowDraft } from '../../state/composer.types';

/** Union's clip, guide format and influence belong to one reviewed shot. */
export interface UnionControlsProps {
  engine: CardEngine;
  mode: 't2va' | 'fl2va' | 'ref2va';
  value: WorkflowDraft['union_control'];
  assets: readonly AssetRecord[];
  references: readonly DraftReference[];
  onChange: (value: NonNullable<WorkflowDraft['union_control']> | null) => void;
  onSource: (role: 'control', asset: AssetRecord | null) => void;
}
