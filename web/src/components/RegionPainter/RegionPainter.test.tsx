import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { brushRadius, canvasPoint, maskPixels, paintedShare } from './mask';
import { RegionPainter } from './RegionPainter';

describe('the mask arithmetic', () => {
  it('maps a pointer onto the take’s own pixels, inside the frame', () => {
    const box = { left: 100, top: 50, width: 672, height: 384 };
    expect(canvasPoint(436, 242, box, 1344, 768)).toEqual({ x: 672, y: 384 });
    expect(canvasPoint(0, 0, box, 1344, 768)).toEqual({ x: 0, y: 0 });
    expect(canvasPoint(2000, 2000, box, 1344, 768)).toEqual({ x: 1344, y: 768 });
  });

  it('sizes the brush by the short edge', () => {
    expect(brushRadius(0.1, 1344, 768)).toBeCloseTo(38.4);
    expect(brushRadius(0, 1344, 768)).toBe(1);
  });

  it('turns anything painted white and the rest black, all opaque', () => {
    const painting = new Uint8ClampedArray([242, 160, 61, 255, 0, 0, 0, 0, 10, 10, 10, 12, 0, 0, 0, 0]);
    expect(Array.from(maskPixels(painting))).toEqual([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
    expect(paintedShare(painting)).toBe(0.5);
    expect(paintedShare(new Uint8ClampedArray())).toBe(0);
  });
});

describe('RegionPainter', () => {
  // jsdom draws nothing; a recording context stands in for the canvas, with
  // a pixel buffer the test fills to say what was painted.
  let pixels = new Uint8ClampedArray(4 * 4);
  const drawn: string[] = [];
  const context = {
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    stroke: () => {
      drawn.push(context.globalCompositeOperation);
    },
    fill: () => undefined,
    clearRect: vi.fn(),
    getImageData: () => ({ data: pixels }),
    putImageData: vi.fn(),
  };
  beforeEach(() => {
    pixels = new Uint8ClampedArray(4 * 4);
    drawn.length = 0;
    context.clearRect.mockReset();
    context.putImageData.mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done: BlobCallback) {
      done(new Blob(['png'], { type: 'image/png' }));
    });
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const props = { video: new URL('http://127.0.0.1:1/s/t/media/renders/r2.mp4'), width: 2, height: 2 };

  it('waits for paint, then hands over the mask at the take’s size', async () => {
    const user = userEvent.setup();
    const onUse = vi.fn();
    renderWithTheme(<RegionPainter {...props} onUse={onUse} onCancel={vi.fn()} />);
    const use = screen.getByRole('button', { name: 'Regenerate this region' });
    expect(use).toBeDisabled();
    expect(screen.getByText('nothing painted yet')).toBeInTheDocument();
    const canvas = screen.getByRole('img', { name: /Region to regenerate/ });
    expect(canvas).toHaveAttribute('width', '2');
    // One of the four pixels is painted.
    pixels[3] = 255;
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 2, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(drawn).toEqual(['source-over', 'source-over']);
    expect(screen.getByText('25% of the frame')).toBeInTheDocument();
    await user.click(use);
    await waitFor(() => {
      expect(onUse).toHaveBeenCalled();
    });
    const written = context.putImageData.mock.calls[0]?.[0] as { data: Uint8ClampedArray; width: number; height: number };
    expect([written.width, written.height]).toEqual([2, 2]);
    expect(Array.from(written.data.slice(0, 8))).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
    expect((onUse.mock.calls[0]?.[0] as Blob).type).toBe('image/png');
  });

  it('erases, clears, and cancels', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderWithTheme(<RegionPainter {...props} onUse={vi.fn()} onCancel={onCancel} />);
    const canvas = screen.getByRole('img', { name: /Region to regenerate/ });
    pixels[3] = 255;
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await user.click(screen.getByText('Erase'));
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(drawn).toEqual(['source-over', 'destination-out']);
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 2, 2);
    expect(screen.getByRole('button', { name: 'Regenerate this region' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('holds still while the mask is on its way', () => {
    renderWithTheme(<RegionPainter {...props} busy onUse={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.pointerDown(screen.getByRole('img', { name: /Region to regenerate/ }), { clientX: 1, clientY: 1, pointerId: 1 });
    expect(drawn).toEqual([]);
    expect(screen.getByRole('button', { name: 'Adding the region…' })).toBeDisabled();
  });
});
