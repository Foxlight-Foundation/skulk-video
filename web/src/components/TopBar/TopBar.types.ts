import type { ReactNode } from 'react';

export interface TopBarTab<Value extends string> {
  label: string;
  value: Value;
}

export interface TopBarProps<Value extends string> {
  /** Action beside the brand, before the scrollable section controls on narrow screens. */
  action?: ReactNode;
  /** Navigation pills; omitted when `crumbs` are shown instead. */
  tabs?: readonly TopBarTab<Value>[];
  active?: Value;
  onTab?: ((value: Value) => void) | undefined;
  /** Breadcrumbs shown in place of the pills, for a detail view. */
  crumbs?: ReactNode;
  /** Right slot: the model chip and fleet status. */
  right?: ReactNode;
  'data-testid'?: string;
}
