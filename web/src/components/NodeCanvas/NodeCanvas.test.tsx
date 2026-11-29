import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import styled from 'styled-components';
import { renderWithTheme } from '../../test/render';
import { NodeCanvas } from './NodeCanvas';

// A list inside a node, as the sources node keeps its references.
const Scroller = styled.div`
  overflow-y: auto;
  height: 40px;
`;

describe('NodeCanvas', () => {
  it('is a graph region with tools, legend, wires and nodes', async () => {
    const user = userEvent.setup();
    const onAddNode = vi.fn();
    renderWithTheme(
      <NodeCanvas height="300px" wires={<path data-testid="wire" d="M0 0" />} onAddNode={onAddNode}>
        <div>a node</div>
      </NodeCanvas>,
    );
    expect(screen.getByRole('region', { name: 'Graph' })).toHaveStyle({ height: '300px' });
    expect(screen.getByTestId('wire')).toBeInTheDocument();
    expect(screen.getByText('a node')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ node' }));
    expect(onAddNode).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('toolbar', { name: 'Graph tools' })).toBeInTheDocument();
  });

  it('reads the graph\'s size before the legend when given one', () => {
    const { rerender } = renderWithTheme(<NodeCanvas summary="5 nodes · 4 wires" />);
    const summary = screen.getByText('5 nodes · 4 wires');
    // The count reaches assistive technology; only the wire key is hidden.
    expect(summary.closest('[aria-hidden]')).toBeNull();
    expect(screen.getByText(/wires carry a type/).closest('[aria-hidden]')).not.toBeNull();
    rerender(<NodeCanvas />);
    expect(screen.queryByText(/nodes ·/)).toBeNull();
  });

  it('shows only the tools that have handlers', () => {
    renderWithTheme(<NodeCanvas onFit={() => undefined} />);
    expect(screen.getByRole('toolbar', { name: 'Graph tools' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ node' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('reads the zoom and resets it only with a handler', () => {
    const { rerender } = renderWithTheme(<NodeCanvas zoom={100} />);
    expect(screen.getByRole('button', { name: 'Reset zoom' })).toHaveTextContent('100%');
    expect(screen.getByRole('button', { name: 'Reset zoom' })).toBeDisabled();
    rerender(<NodeCanvas zoom={80} onZoom={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Reset zoom' })).toBeEnabled();
  });

  it('offers undo and redo only with handlers, disabled when there is nothing to step to', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const { rerender } = renderWithTheme(<NodeCanvas onUndo={onUndo} onRedo={onRedo} canUndo canRedo={false} />);
    await user.click(screen.getByRole('button', { name: 'undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'redo' })).toBeDisabled();
    rerender(<NodeCanvas />);
    expect(screen.queryByRole('button', { name: 'undo' })).toBeNull();
  });

  it('can hide the tools and legend', () => {
    renderWithTheme(<NodeCanvas toolbar={false} legend={false} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByText(/wires carry a type/)).toBeNull();
  });
});

describe('NodeCanvas viewport', () => {
  it('translates and scales its layer by the view', () => {
    renderWithTheme(
      <NodeCanvas viewport={{ x: 40, y: -12, zoom: 0.8 }}>
        <div>a node</div>
      </NodeCanvas>,
    );
    expect(screen.getByTestId('graph-layer')).toHaveStyle({ transform: 'translate(40px, -12px) scale(0.8)' });
  });

  it('pans with the wheel and zooms about the cursor with control held, keeping the browser out of it', () => {
    const onViewport = vi.fn();
    renderWithTheme(<NodeCanvas viewport={{ x: 0, y: 0, zoom: 1 }} onViewport={onViewport} />);
    const region = screen.getByRole('region', { name: 'Graph' });
    const scroll = new WheelEvent('wheel', { deltaX: 10, deltaY: -30, bubbles: true, cancelable: true });
    region.dispatchEvent(scroll);
    expect(onViewport).toHaveBeenLastCalledWith({ x: -10, y: 30, zoom: 1 });
    expect(scroll.defaultPrevented).toBe(true);
    fireEvent.wheel(region, { deltaY: -100, ctrlKey: true, clientX: 200, clientY: 100 });
    const zoomed = onViewport.mock.lastCall?.[0] as { x: number; y: number; zoom: number };
    // Zooming in by one notch about (200, 100) keeps that point under the cursor.
    expect(zoomed.zoom).toBeCloseTo(1.1, 5);
    expect(zoomed.x).toBeCloseTo(200 - 200 * 1.1, 5);
    // A pinch packet is small: its zoom follows its size rather than taking a whole notch.
    fireEvent.wheel(region, { deltaY: -3, ctrlKey: true, clientX: 200, clientY: 100 });
    const pinched = onViewport.mock.lastCall?.[0] as { zoom: number };
    expect(pinched.zoom).toBeCloseTo(Math.exp(0.03), 5);
    expect(zoomed.y).toBeCloseTo(100 - 100 * 1.1, 5);
  });

  it('leaves the wheel to a list inside a node while the list has room to scroll', () => {
    const onViewport = vi.fn();
    renderWithTheme(
      <NodeCanvas viewport={{ x: 0, y: 0, zoom: 1 }} onViewport={onViewport}>
        <Scroller data-testid="list">
          <span>a long list of references</span>
        </Scroller>
      </NodeCanvas>,
    );
    const list = screen.getByTestId('list');
    // jsdom lays nothing out; the list is given a scrollable body by hand.
    Object.defineProperties(list, { scrollHeight: { value: 200 }, clientHeight: { value: 40 } });
    list.scrollTop = 0;
    const down = new WheelEvent('wheel', { deltaY: 30, bubbles: true, cancelable: true });
    list.dispatchEvent(down);
    expect(onViewport).not.toHaveBeenCalled();
    expect(down.defaultPrevented).toBe(false);
    // At the top, wheeling up has nowhere to go inside; the canvas pans.
    const up = new WheelEvent('wheel', { deltaY: -30, bubbles: true, cancelable: true });
    list.dispatchEvent(up);
    expect(onViewport).toHaveBeenLastCalledWith({ x: 0, y: 30, zoom: 1 });
    expect(up.defaultPrevented).toBe(true);
    // A sideways wheel over a list that only scrolls down is the canvas's.
    const sideways = new WheelEvent('wheel', { deltaX: 20, deltaY: 0, bubbles: true, cancelable: true });
    list.dispatchEvent(sideways);
    expect(onViewport).toHaveBeenLastCalledWith({ x: -20, y: 0, zoom: 1 });
    expect(sideways.defaultPrevented).toBe(true);
    // A wheel that counts lines pans by text lines, not by that count in pixels.
    const lines = new WheelEvent('wheel', { deltaY: -3, deltaMode: WheelEvent.DOM_DELTA_LINE, bubbles: true, cancelable: true });
    list.dispatchEvent(lines);
    expect(onViewport).toHaveBeenLastCalledWith({ x: 0, y: 48, zoom: 1 });
    // A pinch is the canvas's wherever it lands.
    const pinch = new WheelEvent('wheel', { deltaY: 30, ctrlKey: true, bubbles: true, cancelable: true });
    list.dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(true);
  });

  it('pans by dragging empty canvas, and a plain click on it clears the selection', () => {
    const onViewport = vi.fn();
    const onBackgroundClick = vi.fn();
    renderWithTheme(
      <NodeCanvas viewport={{ x: 5, y: 5, zoom: 1 }} onViewport={onViewport} onBackgroundClick={onBackgroundClick}>
        <div data-testid="inner">a node</div>
      </NodeCanvas>,
    );
    const region = screen.getByRole('region', { name: 'Graph' });
    // The layer covers the root, so a real press on empty canvas lands on it.
    const layer = screen.getByTestId('graph-layer');
    fireEvent.pointerDown(layer, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(layer, { pointerId: 1, clientX: 130, clientY: 90 });
    expect(onViewport).toHaveBeenLastCalledWith({ x: 35, y: -5, zoom: 1 });
    fireEvent.pointerUp(layer, { pointerId: 1, clientX: 130, clientY: 90 });
    // The click the pan's release fires is not a background click.
    fireEvent.click(layer);
    expect(onBackgroundClick).not.toHaveBeenCalled();
    fireEvent.click(layer);
    expect(onBackgroundClick).toHaveBeenCalledTimes(1);
    fireEvent.click(region);
    expect(onBackgroundClick).toHaveBeenCalledTimes(2);
    // A press that starts on a node does not pan.
    fireEvent.pointerDown(screen.getByTestId('inner'), { button: 0, pointerId: 2, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(region, { pointerId: 2, clientX: 50, clientY: 50 });
    expect(onViewport).toHaveBeenCalledTimes(1);
  });

  it('is inert without a view handler', () => {
    const onBackgroundClick = vi.fn();
    renderWithTheme(<NodeCanvas onBackgroundClick={onBackgroundClick} />);
    const region = screen.getByRole('region', { name: 'Graph' });
    fireEvent.wheel(region, { deltaY: 30 });
    fireEvent.click(region);
    expect(onBackgroundClick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('graph-layer')).toHaveStyle({ transform: 'translate(0px, 0px) scale(1)' });
  });
});
