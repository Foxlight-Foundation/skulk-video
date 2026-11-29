import { useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import styled, { useTheme } from 'styled-components';
import { Button } from '../Button';
import { SegmentedControl } from '../SegmentedControl';
import { brushRadius, canvasPoint, maskPixels, paintedShare } from './mask';
import type { BrushTool, RegionPainterProps } from './RegionPainter.types';

const Root = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[4]};
  padding: ${({ theme }) => theme.space[4]};
`;

/** Room the tools, hint and actions take under the frame. */
const CONTROLS_HEIGHT = 150;

// The frame is sized to the space on screen, as the player sizes a clip, so
// the whole frame and the tools under it are in view together; the page's
// player sets the budget, and a painter elsewhere falls back to the viewport.
// Every take has its own ratio, so it goes through attrs as inline style and
// the class set stays finite.
const Frame = styled.div.attrs<{ $ratio: number }>(({ $ratio }) => ({
  style: {
    width: `min(100%, calc((var(--player-fit, 80vh) - ${String(CONTROLS_HEIGHT)}px) * ${String($ratio)}))`,
    aspectRatio: String($ratio),
  },
}))`
  position: relative;
  margin: 0 auto;
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;
  background: ${({ theme }) => theme.color.void};
  box-shadow: inset 0 0 0 1px ${({ theme }) => theme.color.line.card};
`;

const Still = styled.video`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: fill;
`;

// The painting sits over the frame at the take's own pixel size; strokes are
// opaque and the layer is translucent, so overlapping strokes read as one
// region rather than stacking darker.
const Painting = styled.canvas<{ $tool: BrushTool }>`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.55;
  touch-action: none;
  cursor: ${({ $tool }) => ($tool === 'paint' ? 'crosshair' : 'cell')};
`;

const Tools = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
`;

const Slider = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
  input {
    width: 120px;
    accent-color: ${({ theme }) => theme.color.foxlight};
  }
`;

const Scrub = styled(Slider)`
  flex: 1;
  min-width: 180px;
  input {
    flex: 1;
    width: auto;
  }
`;

const Hint = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  color: ${({ theme }) => theme.color.text.label};
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space[3]};
`;

const Share = styled.span`
  margin-right: auto;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.text.muted};
`;

const TOOLS = [
  { label: 'Paint', value: 'paint' as const },
  { label: 'Erase', value: 'erase' as const },
];

/** Brush sizes as a share of the frame's short edge: fine detail to broad strokes. */
const BRUSH_MIN = 0.02;
const BRUSH_MAX = 0.3;
const BRUSH_DEFAULT = 0.08;

/**
 * Paint the part of a take to render again. The operator scrubs to any
 * frame, paints over what should change and erases what should stay; the
 * region holds for the whole take, as a still mask does in the engine. The
 * mask is exported at the take's own size: white where painted, black
 * elsewhere, the convention the engine reads.
 */
export const RegionPainter = ({ video, width, height, busy = false, onUse, onCancel, purpose = 'region' }: RegionPainterProps) => {
  const inpaint = purpose === 'inpaint';
  const theme = useTheme();
  const painting = useRef<HTMLCanvasElement | null>(null);
  const still = useRef<HTMLVideoElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [tool, setTool] = useState<BrushTool>('paint');
  const [brush, setBrush] = useState(BRUSH_DEFAULT);
  const [share, setShare] = useState(0);
  const [duration, setDuration] = useState(0);
  const [at, setAt] = useState(0);

  // Read back after every stroke to measure the region, so the browser keeps the pixels where reading is cheap.
  const context = (): CanvasRenderingContext2D | null => painting.current?.getContext('2d', { willReadFrequently: true }) ?? null;

  const measure = (): void => {
    const drawing = context();
    if (drawing !== null) {
      setShare(paintedShare(drawing.getImageData(0, 0, width, height).data));
    }
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
    const drawing = context();
    if (drawing === null) {
      return;
    }
    const radius = brushRadius(brush, width, height);
    drawing.globalCompositeOperation = tool === 'paint' ? 'source-over' : 'destination-out';
    drawing.fillStyle = theme.color.foxlight;
    drawing.strokeStyle = theme.color.foxlight;
    drawing.lineWidth = radius * 2;
    drawing.lineCap = 'round';
    drawing.beginPath();
    drawing.moveTo(from.x, from.y);
    drawing.lineTo(to.x, to.y);
    drawing.stroke();
    drawing.beginPath();
    drawing.arc(to.x, to.y, radius, 0, Math.PI * 2);
    drawing.fill();
  };

  const point = (event: PointerEvent<HTMLCanvasElement>): { x: number; y: number } =>
    canvasPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect(), width, height);

  const use = (): void => {
    const drawing = context();
    if (drawing === null) {
      return;
    }
    const exported = document.createElement('canvas');
    exported.width = width;
    exported.height = height;
    const target = exported.getContext('2d');
    if (target === null) {
      return;
    }
    target.putImageData(new ImageData(maskPixels(drawing.getImageData(0, 0, width, height).data), width, height), 0, 0);
    exported.toBlob((blob) => {
      if (blob !== null) {
        onUse(blob);
      }
    }, 'image/png');
  };

  return (
    <Root>
      <Frame $ratio={width / height}>
        <Still
          ref={still}
          src={video.toString()}
          muted
          playsInline
          preload="auto"
          aria-label="The take, paused on the frame being painted"
          onLoadedMetadata={(event) => {
            setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
          }}
        />
        <Painting
          ref={painting}
          width={width}
          height={height}
          $tool={tool}
          role="img"
          aria-label="Region to regenerate: paint over the frame"
          onPointerDown={(event) => {
            if (busy) {
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            const here = point(event);
            last.current = here;
            stroke(here, here);
          }}
          onPointerMove={(event) => {
            if (last.current === null) {
              return;
            }
            const here = point(event);
            stroke(last.current, here);
            last.current = here;
          }}
          onPointerUp={() => {
            last.current = null;
            measure();
          }}
          onPointerCancel={() => {
            last.current = null;
            measure();
          }}
        />
      </Frame>
      <Tools>
        <SegmentedControl options={TOOLS} value={tool} onChange={setTool} size="sm" aria-label="Brush" />
        <Slider>
          Size
          <input
            type="range"
            min={BRUSH_MIN}
            max={BRUSH_MAX}
            step={0.01}
            value={brush}
            aria-label="Brush size"
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setBrush(Number(event.target.value));
            }}
          />
        </Slider>
        <Scrub>
          Frame
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : 1}
            step={0.04}
            value={at}
            disabled={duration === 0}
            aria-label="Frame to paint on"
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const time = Number(event.target.value);
              setAt(time);
              if (still.current !== null) {
                still.current.currentTime = time;
              }
            }}
          />
        </Scrub>
        <Button
          size="sm"
          variant="ghost"
          disabled={share === 0 || busy}
          onClick={() => {
            context()?.clearRect(0, 0, width, height);
            setShare(0);
          }}
        >
          Clear
        </Button>
      </Tools>
      <Hint>{inpaint ? 'Paint what should change in the source clip. The mask holds for the whole clip; what is outside it stays as the source shows it.' : 'Paint what should be rendered again. The region holds for the whole take; everything outside it keeps to the take.'}</Hint>
      <Actions>
        <Share>{share === 0 ? 'nothing painted yet' : `${String(Math.max(1, Math.round(share * 100)))}% of the frame`}</Share>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={use} disabled={share === 0 || busy}>
          {busy ? (inpaint ? 'Saving the mask…' : 'Adding the region…') : inpaint ? 'Use this mask' : 'Regenerate this region'}
        </Button>
      </Actions>
    </Root>
  );
};
