import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { NodeCard } from './NodeCard';

describe('NodeCard', () => {
  it('is placed on the canvas with a mono header and selects on click', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithTheme(
      <NodeCard data-testid="node" kind="TAKE" title="01" x={40} y={60} meta="4.46 s" onSelect={onSelect}>
        <div>body</div>
      </NodeCard>,
    );
    const node = screen.getByRole('group', { name: 'TAKE · 01' });
    expect(node).toHaveStyle({ left: '40px', top: '60px', width: '220px', borderColor: theme.color.line.card });
    expect(screen.getByText('4.46 s')).toBeInTheDocument();
    await user.click(node);
    expect(onSelect).toHaveBeenCalledTimes(1);
    // The header is the selection control for the keyboard and readers.
    const select = screen.getByRole('button', { name: 'Select TAKE · 01' });
    expect(select).toHaveAttribute('aria-pressed', 'false');
    select.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('leaves a click on a control inside to that control', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onPort = vi.fn();
    renderWithTheme(
      <NodeCard kind="TAKE" onSelect={onSelect}>
        <button type="button" onClick={onPort}>
          port
        </button>
      </NodeCard>,
    );
    await user.click(screen.getByRole('button', { name: 'port' }));
    expect(onPort).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('is not focusable without a selection handler', () => {
    renderWithTheme(<NodeCard data-testid="node" kind="NOTE" />);
    expect(screen.getByTestId('node')).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('runs amber with a live dot and footer, and errors red', () => {
    const { rerender } = renderWithTheme(
      <NodeCard data-testid="node" kind="GUIDE · REFINE" state="running" footer="rewriting · 3 s" />,
    );
    const node = screen.getByTestId('node');
    expect(node).toHaveStyle({ borderColor: theme.color.line.live });
    expect(node.querySelector('[data-live]')).not.toBeNull();
    expect(screen.getByText('rewriting · 3 s')).toHaveStyle({ color: theme.color.foxlight });
    rerender(<NodeCard data-testid="node" kind="OUTPUT" state="error" />);
    expect(screen.getByTestId('node')).toHaveStyle({ borderColor: theme.color.line.danger });
  });

  it('keeps only the header when collapsed', () => {
    renderWithTheme(
      <NodeCard kind="NOTE" collapsed footer="hidden">
        <div>hidden body</div>
      </NodeCard>,
    );
    expect(screen.queryByText('hidden body')).toBeNull();
    expect(screen.queryByText('hidden')).toBeNull();
  });
});

describe('NodeCard movement', () => {
  it('moves by dragging its header, snapped to the grid, without selecting', () => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    renderWithTheme(
      <NodeCard kind="MODEL" x={80} y={90} onMove={onMove} onSelect={onSelect} data-testid="node">
        body
      </NodeCard>,
    );
    const handle = screen.getByTestId('node').querySelector('[data-handle="move"]');
    expect(handle).not.toBeNull();
    if (handle === null) {
      return;
    }
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    // Under the slop nothing moves.
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 101, clientY: 101 });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 137, clientY: 118 });
    expect(onMove).toHaveBeenLastCalledWith({ x: 121, y: 110 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 137, clientY: 118 });
    fireEvent.click(screen.getByRole('button', { name: 'Select MODEL' }));
    expect(onSelect).not.toHaveBeenCalled();
    // The drag's click is consumed once: Enter on the focused header selects.
    fireEvent.click(screen.getByRole('button', { name: 'Select MODEL' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    onSelect.mockClear();
    // The next plain click selects again.
    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.click(screen.getByRole('button', { name: 'Select MODEL' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('nudges by the grid with the arrow keys on its header, twice as far with shift', () => {
    const onMove = vi.fn();
    renderWithTheme(<NodeCard kind="INTENT" x={80} y={90} onMove={onMove} onSelect={() => undefined} />);
    const header = screen.getByRole('button', { name: 'Select INTENT' });
    fireEvent.keyDown(header, { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith({ x: 91, y: 90 });
    fireEvent.keyDown(header, { key: 'ArrowUp', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith({ x: 80, y: 68 });
    fireEvent.keyDown(header, { key: 'ArrowLeft' });
    expect(onMove).toHaveBeenLastCalledWith({ x: 69, y: 90 });
  });

  it('stays put and keeps its cursor without a move handler, and folds on a double-click', () => {
    const onToggle = vi.fn();
    renderWithTheme(
      <NodeCard kind="NOTE" onToggleCollapse={onToggle} data-testid="node">
        body
      </NodeCard>,
    );
    const node = screen.getByTestId('node');
    expect(node.querySelector('[data-handle="move"]')).toBeNull();
    const header = node.firstElementChild;
    expect(header).not.toBeNull();
    if (header === null) {
      return;
    }
    fireEvent.doubleClick(header);
    expect(onToggle).toHaveBeenCalledTimes(1);
    // The fold control is a real button for the keyboard, and says which way it is.
    const fold = screen.getByRole('button', { name: 'Fold NOTE' });
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fold);
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it('leaves a press on the fold control to the control when the node is movable', () => {
    const onToggle = vi.fn();
    const onMove = vi.fn();
    renderWithTheme(
      <NodeCard kind="NOTE" x={0} y={0} onMove={onMove} onToggleCollapse={onToggle} data-testid="node">
        body
      </NodeCard>,
    );
    const capture = vi.fn();
    const header = screen.getByTestId('node').firstElementChild as HTMLElement;
    Object.assign(header, { setPointerCapture: capture });
    // Capturing the pointer on the header would send the click that follows
    // the release to the header rather than the control in a real browser.
    const fold = screen.getByRole('button', { name: 'Fold NOTE' });
    fireEvent.pointerDown(fold, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    expect(capture).not.toHaveBeenCalled();
    fireEvent.pointerUp(fold, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(fold);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onMove).not.toHaveBeenCalled();
    // The name still drags.
    fireEvent.pointerDown(screen.getByText('NOTE'), { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    expect(capture).toHaveBeenCalledTimes(1);
  });
});

describe('NodeCard selection beside its state', () => {
  it('shows a running node as selected too, and keeps its ports when folded', () => {
    renderWithTheme(
      <NodeCard kind="GUIDE" state="running" selected collapsed onSelect={() => undefined} ports={<button type="button" aria-label="Guide out" />} data-testid="node">
        hidden body
      </NodeCard>,
    );
    const node = screen.getByTestId('node');
    expect(node).toHaveAttribute('data-state', 'running');
    expect(node).toHaveAttribute('data-selected', 'true');
    expect(node).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Select GUIDE' })).toHaveAttribute('aria-pressed', 'true');
    expect(node).toHaveStyle({ borderColor: theme.color.line.live });
    expect(screen.queryByText('hidden body')).toBeNull();
    expect(screen.getByRole('button', { name: 'Guide out' })).toBeInTheDocument();
  });
});

describe('NodeCard at a zoom', () => {
  it('moves by canvas pixels, not screen pixels, when drawn scaled', () => {
    const onMove = vi.fn();
    renderWithTheme(
      <NodeCard kind="MODEL" x={80} y={90} scale={0.5} onMove={onMove} data-testid="node">
        body
      </NodeCard>,
    );
    const handle = screen.getByTestId('node').querySelector('[data-handle="move"]');
    if (handle === null) {
      throw new Error('no handle');
    }
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 22, clientY: 11 });
    // Forty-four canvas pixels right and twenty-two down, on the grid.
    expect(onMove).toHaveBeenLastCalledWith({ x: 121, y: 110 });
  });
});
