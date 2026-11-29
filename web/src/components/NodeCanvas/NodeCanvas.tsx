import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import styled, { useTheme } from 'styled-components';
import type { NodeCanvasProps, Viewport } from './NodeCanvas.types';
import { ZOOM_STEP, zoomAbout } from './viewport';

/** Pixels per wheel line, for browsers that count lines. */
const LINE_PX = 16;

/** How much zoom one pixel of pinch delta is worth, before the cap of a notch. */
const PINCH_RATE = 0.01;


// The view changes on every wheel notch and pointer move, so what it sets
// goes through attrs as inline style and the class set stays finite.
const Root = styled.div.attrs<{ $width: string; $height: string; $navigable: boolean; $panning: boolean; $view: Viewport; $dot: string }>(({ $view, $dot }) => ({
  style: {
    backgroundSize: `calc(${$dot} * ${String($view.zoom)}) calc(${$dot} * ${String($view.zoom)})`,
    backgroundPosition: `calc(${String($view.x)}px + ${$dot} / 2 * ${String($view.zoom)}) calc(${String($view.y)}px + ${$dot} / 2 * ${String($view.zoom)})`,
  },
}))`
  position: relative;
  width: ${({ $width }) => $width};
  height: ${({ $height }) => $height};
  overflow: hidden;
  ${({ $navigable, $panning }) => ($navigable ? `cursor: ${$panning ? 'grabbing' : 'default'}; touch-action: none;` : '')}
  background-color: ${({ theme }) => theme.color.void};
  /* The dot grid is part of the canvas: it pans and scales with the view,
     so a node snapped to the grid stays on the dots wherever the view is. */
  background-image: radial-gradient(rgba(147, 174, 223, 0.18) 1px, transparent 1px);
`;

/** The wires and nodes, translated and scaled together. */
const Layer = styled.div.attrs<{ $view: Viewport }>(({ $view }) => ({
  style: { transform: `translate(${String($view.x)}px, ${String($view.y)}px) scale(${String($view.zoom)})` },
}))`
  position: absolute;
  inset: 0;
  transform-origin: 0 0;
`;

const Wires = styled.svg`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
`;

const Tools = styled.div`
  position: absolute;
  left: 28px;
  bottom: 18px;
  display: flex;
  gap: 2px;
  background: rgba(13, 18, 38, 0.9);
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.lg};
  padding: 3px;
`;

const Tool = styled.button<{ $primary?: boolean }>`
  padding: 5px 10px;
  border: 0;
  background: transparent;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  text-transform: uppercase;
  color: ${({ $primary, theme }) => ($primary ? theme.color.text.body : theme.color.text.muted)};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.radius.md};
  &:disabled {
    cursor: default;
  }
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Legend = styled.div`
  position: absolute;
  right: 28px;
  bottom: 22px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text5};
  & .media {
    color: ${({ theme }) => theme.color.port.media};
  }
  & .prompt {
    color: ${({ theme }) => theme.color.port.prompt};
    margin-left: 8px;
  }
  & > .summary {
    color: ${({ theme }) => theme.color.text.label};
    margin-right: 14px;
    letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
    text-transform: uppercase;
  }
`;

/** Dot-grid canvas: wires in the svg slot, nodes as children, tools and legend. */
export const NodeCanvas = ({
  width = '100%',
  height = '600px',
  wires,
  children,
  toolbar = true,
  legend = true,
  summary,
  onAddNode,
  onFit,
  onTidy,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  zoom,
  onZoom,
  viewport,
  onViewport,
  onBackgroundClick,
  'data-testid': testId,
}: NodeCanvasProps) => {
  const view = viewport ?? { x: 0, y: 0, zoom: 1 };
  const theme = useTheme();
  const root = useRef<HTMLDivElement>(null);
  // A drag on empty canvas pans; it starts on the canvas itself, never on a node.
  const pan = useRef<{ pointer: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  // Set by a pan and read by the click its release fires, once.
  const panned = useRef(false);
  // Empty canvas is the root or the layer that covers it; the wires let
  // pointer events through, and nodes are neither.
  const background = (target: EventTarget | null): boolean => target === root.current || (target instanceof HTMLElement && target.dataset['canvasLayer'] === 'true');
  useEffect(() => {
    const element = root.current;
    if (element === null || onViewport === undefined) {
      return;
    }
    // The browser's own zoom and scroll must not run with the canvas's, so
    // the wheel is handled natively, where the default can be prevented;
    // React's wheel handlers are passive. The listener follows the view.
    const current = viewport ?? { x: 0, y: 0, zoom: 1 };
    // A list inside a node scrolls itself while it has somewhere to go in
    // the wheel's direction; the canvas takes the wheel only past its end.
    const consumedByDescendant = (event: globalThis.WheelEvent): boolean => {
      if (event.ctrlKey || event.metaKey || !(event.target instanceof Element)) {
        return false;
      }
      const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';
      for (let node: Element | null = event.target; node !== null && node !== element; node = node.parentElement) {
        if (!(node instanceof HTMLElement)) {
          continue;
        }
        // Each axis is the descendant's only if the wheel asks along it and
        // the descendant has room that way; a sideways wheel over a list
        // that only scrolls down is the canvas's.
        const style = getComputedStyle(node);
        if (event.deltaY !== 0 && scrolls(style.overflowY) && node.scrollHeight > node.clientHeight) {
          if (event.deltaY < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight) {
            return true;
          }
        }
        if (event.deltaX !== 0 && scrolls(style.overflowX) && node.scrollWidth > node.clientWidth) {
          if (event.deltaX < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth) {
            return true;
          }
        }
      }
      return false;
    };
    const onWheel = (event: globalThis.WheelEvent): void => {
      if (consumedByDescendant(event)) {
        return;
      }
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        // A pinch arrives as a stream of small wheels with control held, a
        // mouse wheel as one large one: the zoom follows the delta's size,
        // capped at a notch, so a pinch is smooth and a notch is a notch.
        const factor = Math.min(ZOOM_STEP, Math.max(1 / ZOOM_STEP, Math.exp(-event.deltaY * PINCH_RATE)));
        onViewport(zoomAbout(current, factor, [event.clientX - rect.left, event.clientY - rect.top]));
      } else {
        // A mouse wheel on some browsers counts lines or pages, not pixels;
        // a line is taken as a text line, a page as the frame.
        const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? rect.height : 1;
        onViewport({ ...current, x: current.x - event.deltaX * unit, y: current.y - event.deltaY * unit });
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
    };
  }, [viewport, onViewport]);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (onViewport === undefined || event.button !== 0 || !background(event.target)) {
      return;
    }
    panned.current = false;
    pan.current = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, originX: view.x, originY: view.y, moved: false };
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const started = pan.current;
    if (onViewport === undefined || started === null || started.pointer !== event.pointerId) {
      return;
    }
    const dx = event.clientX - started.startX;
    const dy = event.clientY - started.startY;
    if (!started.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) {
      return;
    }
    if (!started.moved) {
      started.moved = true;
      panned.current = true;
      setPanning(true);
    }
    onViewport({ ...view, x: started.originX + dx, y: started.originY + dy });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    const started = pan.current;
    if (started === null || started.pointer !== event.pointerId) {
      return;
    }
    pan.current = null;
    if (started.moved) {
      setPanning(false);
    }
  };
  const onClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (!background(event.target)) {
      return;
    }
    // The click a pan's release fires is not a click on the background; it
    // is consumed here, once.
    if (panned.current) {
      panned.current = false;
      return;
    }
    if (onBackgroundClick !== undefined) {
      onBackgroundClick();
    }
  };
  return (
  <Root
    ref={root}
    $view={view}
    $dot={theme.layout.gridDot}
    $width={width}
    $height={height}
    $navigable={onViewport !== undefined}
    $panning={panning}
    data-testid={testId}
    role="region"
    aria-label="Graph"
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={onPointerUp}
    onPointerCancel={onPointerUp}
    onClick={onClick}
  >
    <Layer $view={view} data-testid="graph-layer" data-canvas-layer="true">
      <Wires aria-hidden>{wires}</Wires>
      {children}
    </Layer>
    {toolbar && (
      <Tools role="toolbar" aria-label="Graph tools">
        {onAddNode !== undefined && (
          <Tool type="button" $primary onClick={onAddNode}>
            + node
          </Tool>
        )}
        {onFit !== undefined && (
          <Tool type="button" onClick={onFit}>
            fit
          </Tool>
        )}
        {zoom !== undefined && (
          <Tool type="button" aria-label="Reset zoom" onClick={onZoom} disabled={onZoom === undefined}>
            {zoom}%
          </Tool>
        )}
        {onTidy !== undefined && (
          <Tool type="button" onClick={onTidy}>
            tidy
          </Tool>
        )}
        {onUndo !== undefined && (
          <Tool type="button" onClick={onUndo} disabled={!canUndo} aria-keyshortcuts="Meta+Z">
            undo
          </Tool>
        )}
        {onRedo !== undefined && (
          <Tool type="button" onClick={onRedo} disabled={!canRedo} aria-keyshortcuts="Meta+Shift+Z">
            redo
          </Tool>
        )}
      </Tools>
    )}
    {legend && (
      <Legend>
        {/* The count is information; only the wire key is decoration. */}
        {summary !== undefined && <span className="summary">{summary}</span>}
        <span aria-hidden>
          wires carry a type: <span className="media">● media</span>
          <span className="prompt">● prompt</span>
        </span>
      </Legend>
    )}
  </Root>
  );
};
