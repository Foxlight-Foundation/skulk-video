import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import styled, { css } from 'styled-components';
import { SNAP, snap } from '../../graph/layout';
import { liveDot } from '../../theme/motion';
import type { NodeCardProps, NodeState } from './NodeCard.types';

/** A press that travels less than this is a click, not a drag. */
const DRAG_SLOP = 3;

// A node's place moves with every drag step, so it is set through attrs
// as inline style and the class set stays finite.
const Root = styled.div.attrs<{ $state: NodeState; $selected: boolean; $width: number; $x: number; $y: number }>(({ $x, $y }) => ({
  style: { left: `${String($x)}px`, top: `${String($y)}px` },
}))`
  position: absolute;
  width: ${({ $width }) => $width}px;
  border-radius: ${({ theme }) => theme.radius['2xl']};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid
    ${({ $state, $selected, theme }) =>
      $state === 'running'
        ? theme.color.line.live
        : $state === 'error'
          ? theme.color.line.danger
          : $selected
            ? theme.color.line.strong
            : theme.color.line.card};
  /* Selection is a soft starlight ring beside whatever the node is doing. */
  box-shadow: ${({ $state, $selected, theme }) =>
    [theme.shadow.node, $state === 'running' ? theme.ring.live : null, $selected ? '0 0 0 3px rgba(147, 174, 223, 0.10)' : null].filter((part) => part !== null).join(', ')};
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Head = styled.div<{ $collapsed: boolean; $movable: boolean; $dragging: boolean }>`
  padding: 10px 14px;
  border-bottom: ${({ $collapsed, theme }) => ($collapsed ? 0 : `1px solid ${theme.color.line.hair}`)};
  display: flex;
  justify-content: space-between;
  align-items: center;
  ${({ $movable, $dragging }) =>
    $movable &&
    css`
      cursor: ${$dragging ? 'grabbing' : 'grab'};
      touch-action: none;
      user-select: none;
    `}
`;

const kindText = css<{ $state: NodeState }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ $state, theme }) =>
    $state === 'running' ? theme.color.foxlight : $state === 'error' ? theme.color.danger : theme.color.starlight};
`;

const Kind = styled.span<{ $state: NodeState }>`
  ${kindText}
`;

// The header of a selectable node is its selection control: a real button
// for the keyboard and readers, beside the ports that stay their own buttons.
const Select = styled.button<{ $state: NodeState }>`
  ${kindText}
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  text-align: left;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Dot = styled.span`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${({ theme }) => theme.color.foxlight};
  animation: ${liveDot} 1.4s ${({ theme }) => theme.motion.ease} infinite;
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

const Side = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`;

/** The fold control at the header's right: reachable by keyboard, and it says which way it is. */
const Fold = styled.button`
  width: 18px;
  height: 18px;
  border: 0;
  padding: 0;
  border-radius: ${({ theme }) => theme.radius.xs};
  background: transparent;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Foot = styled.div<{ $live: boolean }>`
  padding: 0 14px 12px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ $live, theme }) => ($live ? theme.color.foxlight : theme.color.text.label)};
`;

const selectable = css`
  cursor: pointer;
`;

const Selectable = styled(Root)<{ $selectable: boolean }>`
  ${({ $selectable }) => $selectable && selectable}
`;

/**
 * Graph node shell: mono header, body, optional footer; ports are placed
 * inside as absolutely positioned children. States: default, selected,
 * running (amber, ring, pulsing dot), error (red); collapsed keeps the header.
 */
export const NodeCard = ({
  kind,
  title,
  meta,
  state: givenState = 'default',
  selected: givenSelected,
  width = 220,
  x = 0,
  y = 0,
  collapsed = false,
  footer,
  children,
  ports,
  onSelect,
  onMove,
  onToggleCollapse,
  scale = 1,
  'data-testid': testId,
}: NodeCardProps) => {
  const label = title !== undefined ? `${kind} · ${title}` : kind;
  // `state="selected"` is the older spelling of `selected`; a node keeps its
  // running or error state while selected.
  const selected = givenSelected ?? givenState === 'selected';
  const state: NodeState = givenState === 'selected' ? 'default' : givenState;
  // A drag starts on the header and is decided by distance: a press that
  // stays put is a click on the header and selects as before.
  const drag = useRef<{ pointer: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  // Set by a drag and read by the click its release fires; a moved node is
  // not a selection.
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (onMove === undefined || event.button !== 0) {
      return;
    }
    // A press on the fold control is the control's: capturing the pointer
    // here would retarget its release, and the browser would send the click
    // to the header instead of the control. The name still drags.
    if (event.target instanceof Element && event.target.closest('[data-fold]') !== null) {
      return;
    }
    drag.current = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, originX: x, originY: y, moved: false };
    dragged.current = false;
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const started = drag.current;
    if (onMove === undefined || started === null || started.pointer !== event.pointerId) {
      return;
    }
    const dx = event.clientX - started.startX;
    const dy = event.clientY - started.startY;
    if (!started.moved && Math.abs(dx) < DRAG_SLOP && Math.abs(dy) < DRAG_SLOP) {
      return;
    }
    if (!started.moved) {
      started.moved = true;
      dragged.current = true;
      setDragging(true);
    }
    onMove({ x: Math.max(0, snap(started.originX + dx / scale)), y: Math.max(0, snap(started.originY + dy / scale)) });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    const started = drag.current;
    if (started === null || started.pointer !== event.pointerId) {
      return;
    }
    drag.current = null;
    if (started.moved) {
      setDragging(false);
    }
  };
  const onHeaderKey = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (onMove === undefined) {
      return;
    }
    const step = event.shiftKey ? SNAP * 2 : SNAP;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = delta[event.key];
    if (move === undefined) {
      return;
    }
    event.preventDefault();
    onMove({ x: Math.max(0, x + move[0]), y: Math.max(0, y + move[1]) });
  };
  return (
    <Selectable
      $state={state}
      $selected={selected}
      $width={width}
      $x={x}
      $y={y}
      $selectable={onSelect !== undefined}
      onClick={
        onSelect !== undefined
          ? (event: MouseEvent<HTMLDivElement>) => {
              // A port or an action inside keeps its own click; the node
              // selects only when the click lands on the node itself, and
              // the release of a drag is not a click.
              if (dragged.current) {
                // The click a drag's release fires is consumed here, once.
                dragged.current = false;
                return;
              }
              if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea') !== null) {
                return;
              }
              onSelect();
            }
          : undefined
      }
      data-testid={testId}
      data-state={selected && state === 'default' ? 'selected' : state}
      data-selected={selected ? 'true' : undefined}
      aria-label={label}
      aria-current={selected ? 'true' : undefined}
      role="group"
    >
      <Head
        $collapsed={collapsed}
        $movable={onMove !== undefined}
        $dragging={dragging}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onToggleCollapse}
        data-handle={onMove !== undefined ? 'move' : undefined}
      >
        {onSelect !== undefined ? (
          <Select
            type="button"
            $state={state}
            aria-label={`Select ${label}`}
            aria-pressed={selected}
            onClick={() => {
              // The click a drag's release fires is not a selection; it is
              // consumed once, so Enter on the focused header selects again.
              if (dragged.current) {
                dragged.current = false;
                return;
              }
              onSelect();
            }}
            onKeyDown={onHeaderKey}
          >
            {label}
          </Select>
        ) : (
          <Kind $state={state}>{label}</Kind>
        )}
        <Side>
          {state === 'running' ? <Dot aria-hidden data-live /> : meta !== undefined && <Meta>{meta}</Meta>}
          {onToggleCollapse !== undefined && (
            <Fold type="button" data-fold aria-label={`${collapsed ? 'Unfold' : 'Fold'} ${label}`} aria-expanded={!collapsed} onClick={onToggleCollapse}>
              {collapsed ? '▸' : '▾'}
            </Fold>
          )}
        </Side>
      </Head>
      {!collapsed && children}
      {!collapsed && footer !== undefined && <Foot $live={state === 'running'}>{footer}</Foot>}
      {ports}
    </Selectable>
  );
};
