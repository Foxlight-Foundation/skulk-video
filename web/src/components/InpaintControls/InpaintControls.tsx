import { useState } from 'react';
import styled from 'styled-components';
import { NumberField } from '../NumberField';
import { RegionPainter } from '../RegionPainter';
import { Button } from '../Button';
import { uploadInpaintMask } from '../../state/inpaint-upload';
import { useComposerStore } from '../../state/composer';
import { useSessionStore } from '../../state/session';
import { useAssetsStore } from '../../state/assets';
import type { InpaintControlsProps, SourcePreview } from './InpaintControls.types';
import { clipFactsWord } from '../clipFacts';
import { AddFile } from '../AddFile';
import { addAndUse } from '../../state/add-and-use';

const Root = styled.fieldset`display: grid; gap: ${({ theme }) => theme.space[3]}; min-width: 0; margin: 0; padding: ${({ theme }) => theme.space[4]}; border: 1px solid ${({ theme }) => theme.color.line.control}; border-radius: ${({ theme }) => theme.radius.md};`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: ${({ theme }) => theme.space[3]};`;
const Field = styled.label`display: grid; gap: ${({ theme }) => theme.space[2]}; min-width: 0;`;
const Select = styled.select`min-width: 0; width: 100%; padding: 8px; border: 1px solid ${({ theme }) => theme.color.line.control}; border-radius: ${({ theme }) => theme.radius.md}; background: ${({ theme }) => theme.color.surface.raised}; color: ${({ theme }) => theme.color.text.heading}; font: inherit;`;
const Note = styled.p`margin: 0; color: ${({ theme }) => theme.color.text.label}; font-size: ${({ theme }) => theme.font.size.caption}; line-height: 1.5;`;
const Clip = styled.video`width: 100%; max-height: 180px; object-fit: contain; background: ${({ theme }) => theme.color.void};`;
const Layout = styled.svg`width: 100%; max-height: 220px; background: ${({ theme }) => theme.color.void}; border: 1px solid ${({ theme }) => theme.color.line.control}; color: ${({ theme }) => theme.color.foxlight};`;
const Mask = styled.img`width: 100%; max-height: 120px; object-fit: contain; background: ${({ theme }) => theme.color.void};`;
const offset = (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 0 && value <= 4095 ? value : undefined;
};

/** Inpainting canvas edges: 128 to 4096 pixels on a 64-pixel grid. */
const CANVAS_GRID = 64;
const CANVAS_MIN = 128;
const CANVAS_MAX = 4096;

/**
 * The smallest canvas around a source that inpainting accepts: each edge on
 * the grid within its range, and the short edge at least the card's minimum.
 * A source wider than the range still gets the largest canvas, which the
 * placement check then says it cannot fit.
 */
const fittedCanvas = (width: number, height: number, minShortEdge: number | null | undefined): string => {
  const edge = (pixels: number): number => Math.min(CANVAS_MAX, Math.max(CANVAS_MIN, Math.ceil(pixels / CANVAS_GRID) * CANVAS_GRID));
  let fittedWidth = edge(width);
  let fittedHeight = edge(height);
  const floor = minShortEdge == null ? 0 : edge(minShortEdge);
  if (Math.min(fittedWidth, fittedHeight) < floor) {
    // The source's own short edge is the one raised, whatever the rounding did.
    if (width <= height) fittedWidth = Math.max(fittedWidth, floor);
    else fittedHeight = Math.max(fittedHeight, floor);
  }
  return `${String(fittedWidth)}x${String(fittedHeight)}`;
};

/** Paint or select a source-sized mask, then place the unchanged source on a canvas. */
export const InpaintControls = ({ value, size, assets, references, assetUrl, onChange, onSize, onSource, fps, minShortEdge }: InpaintControlsProps) => {
  const draftVersion = useSessionStore((state) => state.draftVersion);
  const uploading = useAssetsStore((state) => state.uploading);
  const source = references.find((reference) => reference.role === 'source');
  const mask = references.find((reference) => reference.role === 'mask');
  const [preview, setPreview] = useState<SourcePreview | null>(null);
  const [painting, setPainting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sourceAsset = assets.find((asset) => asset.sha256 === source?.sha256);
  // The library's own reading of the clip stands in when the browser cannot
  // play it, so the fit and the whole-source mask still work. A size past the
  // canvas limit is a source no canvas can hold, so it is not offered for a
  // mask the browser would have to draw at that size.
  const inRange = (pixels: number | null | undefined): pixels is number => pixels != null && pixels >= 1 && pixels <= CANVAS_MAX;
  const known = source !== undefined && sourceAsset !== undefined && inRange(sourceAsset.width) && inRange(sourceAsset.height) ? { digest: source.sha256, width: sourceAsset.width, height: sourceAsset.height, seconds: sourceAsset.seconds ?? 0 } : null;
  const measured = (preview?.digest === source?.sha256 ? preview : null) ?? known;
  const [unplayable, setUnplayable] = useState<string | null>(null);
  const [width, height] = (size ?? '').split('x').map(Number);
  const canvas = width !== undefined && height !== undefined && width >= 128 && height >= 128 && width <= 4096 && height <= 4096 && width % 64 === 0 && height % 64 === 0 ? { width, height } : null;
  const left = value.left ?? 0; const top = value.top ?? 0;
  const fits = measured !== null && canvas !== null && left + measured.width <= canvas.width && top + measured.height <= canvas.height;
  const video = source !== undefined && assetUrl !== undefined ? assetUrl(source.sha256) : null;
  const save = async (blob: Blob): Promise<void> => {
    // Canvas PNG encoding is asynchronous too. An old painter callback must
    // not acquire the identity of a new shot before the upload helper starts.
    if (useSessionStore.getState().draftVersion !== draftVersion || useComposerStore.getState().references.find((reference) => reference.role === 'source')?.sha256 !== source?.sha256) return;
    setSaving(true); setNotice(null);
    try {
      const digest = await uploadInpaintMask(blob);
      setNotice(digest === null ? 'Mask saved to the library. The shot changed; select it again to use it.' : 'Source-sized mask saved.');
      setPainting(false);
    } catch (error: unknown) { setNotice(error instanceof Error ? error.message : 'The mask could not be saved.'); }
    finally { setSaving(false); }
  };
  const keepSource = (): void => {
    if (measured === null) return;
    const drawing = document.createElement('canvas'); drawing.width = measured.width; drawing.height = measured.height;
    const context = drawing.getContext('2d'); if (context === null) { setNotice('The browser could not create a mask.'); return; }
    context.fillStyle = '#000000'; context.fillRect(0, 0, measured.width, measured.height);
    drawing.toBlob((blob) => { if (blob !== null) void save(blob); }, 'image/png');
  };
  return <Root>
    <legend>Inpaint or expand a clip</legend>
    <Note>{`The source clip must run at ${fps === undefined ? "this card's frame rate" : `${String(fps)} fps`} and keep its own size; choosing it sets the length to cover all of it. White mask areas and the frame outside the source are regenerated.`}</Note>
    <Field>Source clip<Select aria-label="Inpainting source clip" value={source?.sha256 ?? ''} disabled={saving} onChange={(event) => { setPainting(false); setNotice(null); onSource('source', assets.find((asset) => asset.sha256 === event.target.value && asset.kind === 'video') ?? null); }}>
      <option value="">Choose an uploaded clip</option>{assets.filter((asset) => asset.kind === 'video').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    {!assets.some((asset) => asset.kind === 'video') && <AddFile label="Add a source clip" accept="video/mp4" busy={uploading > 0} onFiles={(files) => { void addAndUse(files, 'video', (asset) => { onSource('source', asset); }); }} />}
    {video !== null && source !== undefined && <Clip key={source.sha256} src={video} controls muted playsInline preload="metadata" aria-label="Inpainting source preview" onError={() => { setUnplayable(source.sha256); }} onLoadedMetadata={(event) => {
      const clip = event.currentTarget;
      if (clip.videoWidth > 0 && clip.videoHeight > 0 && clip.videoWidth <= 4096 && clip.videoHeight <= 4096 && Number.isFinite(clip.duration)) setPreview({ digest: source.sha256, width: clip.videoWidth, height: clip.videoHeight, seconds: clip.duration });
    }} />}
    {unplayable === source?.sha256 && <Note role="status">{measured === null ? 'This browser cannot play the source clip, so it cannot be painted here, and its size is unknown. Choose a mask from the Library.' : 'This browser cannot play the source clip, so it cannot be painted here. Keep the whole source, or choose a mask from the Library.'}</Note>}
    {measured !== null && <>
      <Note>{`Source: ${clipFactsWord(sourceAsset) ?? `${String(measured.width)} × ${String(measured.height)} pixels · ${measured.seconds.toFixed(3)} seconds`}. Its size stays as it is.`}</Note>
      <Button onClick={() => { onSize(fittedCanvas(measured.width, measured.height, minShortEdge)); onChange({ left: 0, top: 0 }); }}>Fit canvas around source</Button>
    </>}
    <Grid>
      <Field>Source left (pixels)<NumberField label="Inpainting source left" value={left} parse={offset} onCommit={(next) => { onChange({ ...value, left: next ?? 0 }); }} /></Field>
      <Field>Source top (pixels)<NumberField label="Inpainting source top" value={top} parse={offset} onCommit={(next) => { onChange({ ...value, top: next ?? 0 }); }} /></Field>
    </Grid>
    {canvas !== null && measured !== null && <>
      <Layout viewBox={`0 0 ${String(canvas.width)} ${String(canvas.height)}`} role="img" aria-label="Source placement in output canvas"><rect x={left} y={top} width={measured.width} height={measured.height} fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="3" /></Layout>
      {!fits && <Note role="alert">The complete source must fit. Enlarge the canvas or reduce the source offsets.</Note>}
    </>}
    <Field>Source-sized mask<Select aria-label="Inpainting mask" value={mask?.sha256 ?? ''} disabled={saving || source === undefined} onChange={(event) => { onSource('mask', assets.find((asset) => asset.sha256 === event.target.value && (asset.kind === 'image' || asset.kind === 'video')) ?? null); }}>
      <option value="">Paint or choose a mask</option>{assets.filter((asset) => asset.kind === 'image' || asset.kind === 'video').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    <Note>Use an image for the whole clip, or a silent mask video with the exact source dimensions, frame count and frame rate. Masks use their red channel.</Note>
    {mask?.kind === 'image' && assetUrl !== undefined && <Mask src={assetUrl(mask.sha256)} alt="Inpainting mask; white regenerates" />}
    <Grid><Button disabled={measured === null || video === null || saving || unplayable === source?.sha256} onClick={() => { setPainting(true); }}>Paint source mask</Button><Button disabled={measured === null || saving} onClick={keepSource}>Keep source; expand canvas only</Button></Grid>
    {painting && measured !== null && video !== null && <RegionPainter purpose="inpaint" key={measured.digest} video={new URL(video)} width={measured.width} height={measured.height} busy={saving} onUse={(blob) => { void save(blob); }} onCancel={() => { setPainting(false); }} />}
    <Field>Full-canvas opening image (optional)<Select aria-label="Inpainting opening image" value={references.find((reference) => reference.role === 'first_frame')?.sha256 ?? ''} onChange={(event) => { onSource('first_frame', assets.find((asset) => asset.sha256 === event.target.value && asset.kind === 'image') ?? null); }}>
      <option value="">Use the source without a start frame</option>{assets.filter((asset) => asset.kind === 'image').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    <Note>This workflow uses 8 steps, then 2 refining steps. Audio stays frozen as source context and is reconstructed for output; muting omits the audio track. Blending softens boundaries and lossy encoding can change preserved pixels.</Note>
    {notice !== null && <Note role="status">{notice}</Note>}
  </Root>;
};
