import { useEffect, useRef, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import type { NodeEditorProps } from './NodeEditor.types';

// The anchor moves with the view, so the panel's place goes through attrs
// as inline style. The frame clips what hangs past its edge: the panel is
// kept inside it sideways, takes the room the frame has on its side of
// the node with its body scrolling, and hangs above the node when placed so.
const Panel = styled.div.attrs<{ $x: number; $y: number; $width: number; $above: boolean }>(({ $x, $y, $width, $above }) => ({
  style: {
    left: `${String($x)}px`,
    top: `${String($y)}px`,
    width: `${String($width)}px`,
    transform: $above ? 'translateY(-100%)' : undefined,
    maxHeight: $above ? `${String($y - 12)}px` : `calc(100% - ${String($y)}px - 12px)`,
  },
}))`
  position: absolute;
  display: flex;
  flex-direction: column;
  z-index: 3;
  padding: 12px 14px 14px;
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Body = styled.div`
  min-height: 0;
  overflow-y: auto;
`;

const Head = styled.div`
  flex: none;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.starlight};
`;

/**
 * A node's editor: one control, anchored under the node it edits, on top of
 * the canvas. Escape closes it, so does a press anywhere outside it; the
 * caller places it and owns what is edited.
 */
export const NodeEditor = ({ title, x, y, width = 320, placement = 'below', within, aside, children, onClose, 'data-testid': testId }: NodeEditorProps) => {
  // Kept inside the frame sideways when the frame's width is known: no
  // wider than the frame allows, and no further right than fits.
  const fitted = within === undefined ? width : Math.max(160, Math.min(width, within - 24));
  const left = within === undefined ? x : Math.max(12, Math.min(x, within - fitted - 12));
  const panel = useRef<HTMLDivElement>(null);
  // Set when Escape closes the editor, so the focus goes back to what had
  // it; a press elsewhere keeps the focus where the press put it.
  const closedByKey = useRef(false);
  useEffect(() => {
    // The editor takes the focus when it opens, at the control that is on
    // or else its first control, and gives it back when Escape closes it.
    const opener = document.activeElement;
    const controls = [...(panel.current?.querySelectorAll<HTMLElement>('input, textarea, select, button, [tabindex]:not([tabindex="-1"])') ?? [])];
    const first = controls.find((control) => control instanceof HTMLInputElement && control.checked) ?? controls[0];
    (first ?? panel.current)?.focus({ preventScroll: true });
    return () => {
      if (closedByKey.current && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);
  useEffect(() => {
    const onPointerDown = (event: globalThis.PointerEvent): void => {
      if (panel.current !== null && event.target instanceof Node && !panel.current.contains(event.target)) {
        onClose();
      }
    };
    // Escape closes the editor wherever focus is, in the editor or still on
    // the button that opened it.
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closedByKey.current = true;
        onClose();
      }
    };
    // Registered after the press that opened the editor has finished bubbling.
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closedByKey.current = true;
      onClose();
    }
  };
  return (
    <Panel ref={panel} role="dialog" aria-label={`Edit ${title}`} tabIndex={-1} $x={left} $y={y} $width={fitted} $above={placement === 'above'} onKeyDown={onKeyDown} data-testid={testId}>
      <Head>
        <span>{title}</span>
        {aside}
      </Head>
      <Body>{children}</Body>
    </Panel>
  );
};
