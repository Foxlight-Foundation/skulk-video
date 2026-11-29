import { useState } from 'react';
import styled, { css } from 'styled-components';
import { liveDot, motionTiming } from '../../theme/motion';
import { DeleteTake } from '../DeleteTake';
import { tileCaption } from '../tileCaption';
import { VideoPlayer } from '../VideoPlayer';
import { backgroundImage } from '../backgroundImage';
import { frameCss, frameName } from '../FramePicker/aspect';
import type { Frame } from '../FramePicker/FramePicker.types';
import type { RenderCardProps, RenderStatus } from './RenderCard.types';

const placeholder = 'linear-gradient(180deg,#e9c48c 0%,#f0a860 30%,#8fa3c9 52%,#3d4c78 70%,#1b2440 100%)';

const Root = styled.article<{ $lg: boolean; $status: RenderStatus }>`
  border-radius: ${({ $lg, theme }) => ($lg ? theme.radius.card : theme.radius.xl)};
  overflow: hidden;
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid
    ${({ $status, theme }) =>
      $status === 'failed' ? theme.color.line.danger : $status === 'running' ? theme.color.line.live : theme.color.line.card};
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

/*
 * The hero's frame takes the render's own shape and the still fills it. A
 * tile's frame is one shape for every tile, so a gallery of mixed takes lines
 * up, and the still is shown whole inside it rather than cropped: a portrait
 * take keeps its head and feet, on the card's own dark surface.
 */
const Frame = styled.div.attrs<{ $quiet: boolean; $url: string | undefined; $aspect: Frame; $lg: boolean }>(({ $url }) => backgroundImage($url))`
  aspect-ratio: ${({ $aspect, $lg }) => ($lg ? frameCss($aspect) : '4 / 3')};
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background-size: ${({ $lg }) => ($lg ? 'cover' : 'contain')};
  background-repeat: no-repeat;
  background-position: center;
  /* A tile shows its still whole, so the bands beside a still of another
     shape are the page's own dark, with nothing drawn on them. */
  background-color: ${({ $lg, theme }) => ($lg ? theme.color.surface.raised : theme.color.surface.page)};
  ${({ $quiet, $url, theme }) =>
    $quiet
      ? css`
          background-color: ${theme.color.surface.raised};
        `
      : $url === undefined &&
        css`
          background-image: ${placeholder};
        `}
`;

const Scan = styled.div`
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0) 0 22px, rgba(255, 255, 255, 0.05) 22px 23px);
  pointer-events: none;
`;

const CornerTag = styled.span`
  position: absolute;
  left: 12px;
  top: 12px;
  padding: 4px 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: rgba(7, 10, 20, 0.6);
  backdrop-filter: blur(6px);
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.starlight};
`;

const Play = styled.button`
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(7, 10, 20, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  &::after {
    content: '';
    width: 0;
    height: 0;
    border-top: 8px solid transparent;
    border-bottom: 8px solid transparent;
    border-left: 13px solid #fff;
    margin-left: 3px;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

// Only a failure is red: a cancelled take or one that may not have started
// reads in the quiet label colour.
const Failure = styled.span<{ $quiet: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ $quiet, theme }) => ($quiet ? theme.color.text.label : theme.color.danger)};
  text-transform: uppercase;
`;

// A queued take waits in the quiet colour without the live pulse.
const Rendering = styled.span<{ $waiting: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ $waiting, theme }) => ($waiting ? theme.color.text.label : theme.color.foxlight)};
  text-transform: uppercase;
  &::before {
    content: '';
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
    animation: ${({ $waiting }) => ($waiting ? 'none' : css`${liveDot} ${motionTiming.liveDot} ease-in-out infinite`)};
  }
`;

const RunningFrame = styled.span`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  width: 100%;
`;

const Track = styled.span`
  width: 60%;
  height: 3px;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.fill.press};
  overflow: hidden;
`;

// The fill width is a continuous value: an attrs style keeps styled-components
// from minting a class per percentage.
const Fill = styled.span.attrs<{ $pct: number }>(({ $pct }) => ({
  style: { width: `${String(Math.min(100, Math.max(0, $pct)))}%` },
}))`
  display: block;
  height: 100%;
  background: ${({ theme }) => theme.color.gradient.progress};
`;

// A kept take's clip is never removed to make room; tiles say so.
const Kept = styled.span`
  position: absolute;
  left: 8px;
  top: 8px;
  padding: 3px 6px;
  border-radius: 5px;
  background: rgba(7, 10, 20, 0.6);
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 9px;
  color: ${({ theme }) => theme.color.starlight};
  text-transform: uppercase;
`;

const Star = styled.span`
  position: absolute;
  right: 8px;
  top: 8px;
  padding: 3px 6px;
  border-radius: 5px;
  background: rgba(7, 10, 20, 0.6);
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 9px;
  color: ${({ theme }) => theme.color.foxlight};
  text-transform: uppercase;
`;

const CaptionTitle = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Eta = styled.span`
  color: ${({ theme }) => theme.color.foxlight};
  flex-shrink: 0;
`;

const Body = styled.div`
  padding: 14px 16px;
`;

const Title = styled.div`
  font-size: ${({ theme }) => theme.font.size.body};
  line-height: ${({ theme }) => theme.font.lineHeight.body};
  color: ${({ theme }) => theme.color.text.body};
`;

// The facts keep one line; when they and the actions do not fit side by
// side, the actions move beneath rather than breaking a fact in two.
const Foot = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  margin-top: ${({ theme }) => theme.space[4]};
  gap: ${({ theme }) => theme.space[3]};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
  white-space: nowrap;
`;

const Actions = styled.span`
  display: flex;
  gap: ${({ theme }) => theme.space[2]};
  margin-left: auto;
`;

const Action = styled.button`
  padding: 5px 10px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.caption};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.body};
  white-space: nowrap;
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const OpenTile = styled.button`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  &:hover {
    background: rgba(255, 255, 255, 0.06);
  }
  &:focus-visible {
    outline: none;
    box-shadow: inset ${({ theme }) => theme.ring.focus};
  }
`;

/* A tile's delete sits over the open control, so it is reachable without
   opening the take; the open control still takes the rest of the frame. */
const TileCorner = styled.span`
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
`;

const Caption = styled.div`
  display: flex;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[3]};
  ${tileCaption}
  color: ${({ theme }) => theme.color.text.label};
`;

/** A finished take: the hero with play and actions, or a compact grid tile. */
export const RenderCard = ({
  title,
  meta,
  tag,
  status = 'succeeded',
  size = 'lg',
  thumbnail,
  aspect = '16:9',
  failure = 'failed',
  stage,
  pct,
  eta,
  starred = false,
  kept = false,
  src,
  channels,
  fps,
  onOpen,
  onSameSeed,
  onDelete,
  'data-testid': testId,
}: RenderCardProps) => {
  const lg = size === 'lg';
  // Settled without a clip: failed, cancelled, or never confirmed started.
  const failed = status === 'failed' || status === 'cancelled' || status === 'uncertain' || status === 'removed';
  const running = status === 'running' || status === 'queued';
  // The hero plays its clip where it sits; opening the take stays a separate
  // action. A card with no clip keeps play meaning open, as it did.
  const [playing, setPlaying] = useState(false);
  const [clip, setClip] = useState(src);
  if (clip !== src) {
    // A newer take took the hero's place: it waits to be played rather than
    // interrupting the one being watched with a paused stranger.
    setClip(src);
    setPlaying(false);
  }
  const inPlace = lg && src !== undefined && playing;
  return (
    <Root $lg={lg} $status={status} data-testid={testId} data-status={status} data-aspect={frameName(aspect)} aria-label={title}>
      {inPlace ? (
        <VideoPlayer
          autoPlay
          src={src}
          {...(thumbnail === undefined ? {} : { poster: thumbnail })}
          {...(channels === undefined ? {} : { channels })}
          {...(fps === undefined ? {} : { fps })}
          waveform={channels !== undefined && channels !== null && channels > 0}
          aspect={aspect}
          aria-label={title}
        />
      ) : (
      <Frame $lg={lg} $quiet={failed || running} $url={failed || running ? undefined : thumbnail} $aspect={aspect}>
        {failed ? (
          <Failure $quiet={status !== 'failed'}>{failure}</Failure>
        ) : running ? (
          // Nothing to play yet: the frame is quiet with the live word, the
          // stage when known, and the progress when measured.
          <RunningFrame>
            <Rendering $waiting={status === 'queued'}>{stage ?? (status === 'queued' ? 'queued' : 'rendering')}</Rendering>
            {pct !== undefined && (
              <Track role="progressbar" aria-label={`${title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                <Fill $pct={pct} />
              </Track>
            )}
          </RunningFrame>
        ) : (
          <>
            {/* The scan lines dress the placeholder; a real still is shown clean. */}
            {thumbnail === undefined && <Scan aria-hidden />}
            {lg && tag !== undefined && <CornerTag>{tag}</CornerTag>}
            {starred && <Star>★ best</Star>}
            {!lg && kept && <Kept>kept</Kept>}
            {lg && (src !== undefined || onOpen !== undefined) && (
              <Play
                type="button"
                aria-label={`Play ${title}`}
                onClick={() => {
                  if (src === undefined) {
                    onOpen?.();
                    return;
                  }
                  setPlaying(true);
                }}
              />
            )}
          </>
        )}
        {/* A compact tile opens its take whatever the state: the detail shows a failure's reason or a running take's progress. */}
        {!lg && onOpen !== undefined && <OpenTile type="button" aria-label={`Open ${title}`} onClick={onOpen} />}
        {!lg && !running && onDelete !== undefined && (
          <TileCorner>
            <DeleteTake compact title={title} onDelete={onDelete} />
          </TileCorner>
        )}
      </Frame>
      )}
      {lg ? (
        <Body>
          <Title>{title}</Title>
          <Foot>
            {meta !== undefined && <Meta>{meta}</Meta>}
            <Actions>
              {!running && onSameSeed !== undefined && (
                <Action type="button" onClick={onSameSeed}>
                  Same seed
                </Action>
              )}
              {!running && !failed && onOpen !== undefined && (
                <Action type="button" onClick={onOpen}>
                  Open
                </Action>
              )}
              {/* The icon form: three labelled actions and the facts do not fit a rail-width hero. */}
              {!running && onDelete !== undefined && <DeleteTake compact title={title} onDelete={onDelete} />}
            </Actions>
          </Foot>
        </Body>
      ) : (
        <Caption>
          <CaptionTitle>{title}</CaptionTitle>
          {running && eta !== undefined && <Eta>{eta}</Eta>}
        </Caption>
      )}
    </Root>
  );
};
