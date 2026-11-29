import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import styled, { useTheme } from 'styled-components';
import WaveSurfer from 'wavesurfer.js';
import { MediaController, MediaFullscreenButton, MediaMuteButton, MediaPlayButton, MediaTimeRange, MediaVolumeRange } from 'media-chrome/react';
import { FiChevronLeft, FiChevronRight, FiMaximize, FiMinimize, FiPause, FiPlay, FiRepeat, FiVolume1, FiVolume2, FiVolumeX } from 'react-icons/fi';
import { clock } from './clock';
import { frameCss, frameName, frameRatio } from '../FramePicker/aspect';
import type { Frame } from '../FramePicker/FramePicker.types';
import type { VideoPlayerProps } from './VideoPlayer.types';

const placeholder = 'linear-gradient(180deg,#f3d9a8 0%,#f0a860 28%,#9fb2d6 50%,#4a5b87 72%,#1b2440 100%)';

/** Icon glyphs are one size across the chrome; the hit area is the button's. */
const ICON = 16;

/* The attribute media-chrome's hiding rule exempts, spread because it is not
   a declared attribute of a div. */
const stays = { noautohide: '' };

/** The strip under the stage that holds the waveform, when there is one. */
const WAVE = 44;

/*
 * The room the player takes: the stage in the render's shape, and under it
 * the waveform when the clip has sound. It carries the accessible name,
 * because the controller inside names itself.
 */
const Frame = styled.div<{ $aspect: Frame; $under: number }>`
  /* A parent that sets --player-fit gives the player a height budget: the
     stage keeps its shape and narrows to stay inside it, less whatever sits
     under it, rather than running past the fold. Unset, it fills its column.
     The width is the whole player's, so the waveform is as wide as the
     stage it seeks and no wider. */
  width: min(100%, calc((var(--player-fit, 100vh) - ${({ $under }) => String($under)}px) * ${({ $aspect }) => String(frameRatio($aspect))}));
  margin-inline: auto;
  border-radius: inherit;
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.mono};
`;

const Root = styled.div<{ $aspect: Frame; $bare: boolean }>`
  aspect-ratio: ${({ $aspect }) => frameCss($aspect)};
  width: 100%;
  position: relative;
  overflow: hidden;
  /* Nothing to show yet: the theme's placeholder rather than a black box. */
  background: ${({ $bare }) => ($bare ? placeholder : '#000')};
`;

/*
 * The clip's own sound, as a waveform the width of the stage: wavesurfer
 * decodes the clip and draws it, bound to the same video element, so the
 * played part fills amber as the clip plays and a click seeks the clip.
 */
const Wave = styled.div`
  height: ${WAVE}px;
  box-sizing: border-box;
  /* The same inset as the chrome above, so the bars sit under the range. */
  padding: 4px 14px;
  background: rgba(7, 10, 20, 0.6);
  border-top: 1px solid ${({ theme }) => theme.color.line.card};
  cursor: pointer;
`;

/*
 * The stage is media-chrome's controller: it owns play, pause, mute, the
 * volume and position ranges, fullscreen, and the keyboard, and it fullscreens
 * itself. The clip inside keeps its own shape with `contain`, and the stage is
 * black behind it, so full size letterboxes rather than painting the poster
 * across the screen behind the clip. The chrome takes the theme through the
 * library's custom properties.
 */
const Stage = styled(MediaController)<{ $bare: boolean }>`
  display: block;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  --media-background-color: ${({ $bare }) => ($bare ? 'transparent' : '#000')};

  --media-primary-color: rgba(255, 255, 255, 0.85);
  --media-icon-color: rgba(255, 255, 255, 0.85);
  --media-text-color: #fff;
  --media-font-family: ${({ theme }) => theme.font.mono};
  --media-font-size: ${({ theme }) => theme.font.monoSize.meta};
  --media-control-background: transparent;
  --media-control-hover-background: rgba(255, 255, 255, 0.1);
  --media-control-height: 28px;
  --media-control-padding: 0 6px;
  --media-button-icon-width: ${ICON}px;
  --media-button-icon-height: ${ICON}px;
  --media-focus-box-shadow: ${({ theme }) => theme.ring.focus};
  --media-range-track-height: 3px;
  --media-range-track-border-radius: 2px;
  --media-range-track-background: rgba(255, 255, 255, 0.25);
  --media-range-bar-color: ${({ theme }) => theme.color.foxlight};
  --media-range-thumb-width: 11px;
  --media-range-thumb-height: 11px;
  --media-range-thumb-background: #fff;
  --media-range-thumb-box-shadow: 0 0 0 3px rgba(242, 160, 61, 0.35);
  --media-range-padding: 0;
  --media-time-range-buffered-color: rgba(255, 255, 255, 0.35);
  --media-tooltip-display: none;

  /* The library's buttons take disabled but do not look it. */
  & media-play-button[disabled],
  & media-mute-button[disabled],
  & media-fullscreen-button[disabled] {
    opacity: 0.35;
    pointer-events: none;
  }

  /* Below the library's medium breakpoint (a tile in a rail, a portrait
     stage) the chrome keeps one row: play, the clock, mute, full size. Frame
     stepping stays on the arrow keys and the level is remembered. */
  &:not([breakpointmd]) [data-narrow] {
    display: none;
  }
`;

const Clip = styled.video`
  width: 100%;
  height: 100%;
  /* The stage already carries the render's shape, so the clip fills it
     exactly; contain keeps a mismatched clip whole instead of cropping it,
     and keeps it whole at full size, where the stage is the screen. */
  object-fit: contain;
  background: transparent;
`;

const Resolution = styled.span`
  align-self: flex-start;
  padding: 14px 16px;
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: rgba(255, 255, 255, 0.85);
  letter-spacing: 0.1em;
  pointer-events: none;
`;

const Chrome = styled.div`
  /* The controller lays its unslotted children out as a column and does not
     stretch them; the chrome spans the stage regardless of what it holds. */
  width: 100%;
  box-sizing: border-box;
  padding: 10px 14px 12px;
  background: linear-gradient(180deg, rgba(7, 10, 20, 0), rgba(7, 10, 20, 0.72));
`;

/*
 * The ranges honour a `disabled` attribute but do not declare it, so a
 * range with nothing to scrub is stilled the way the library stills its own:
 * no pointer, no thumb. The mark is a string on purpose: the library's React
 * wrapper writes a boolean true as an empty attribute.
 */
const stilled = `
  &[data-off='true'] {
    pointer-events: none;
    --media-range-thumb-opacity: 0;
    opacity: 0.6;
  }
`;

const Position = styled(MediaTimeRange)`
  display: block;
  width: 100%;
  height: 14px;
  ${stilled}
`;

const Row = styled.div`
  /* A portrait stage is narrow: the controls wrap onto a second line rather
     than running past the frame, which clips them. */
  display: flex;
  flex-wrap: wrap;
  row-gap: 6px;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
`;

const Left = styled.span`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const Right = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: rgba(255, 255, 255, 0.8);
`;

/*
 * A Feather glyph inside a media-chrome button. The library sizes and fills a
 * slotted svg directly, and a fill would paint a stroke icon solid; a span is
 * what is slotted, and the glyph inside keeps its own strokes.
 */
const Icon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${ICON}px;
  height: ${ICON}px;
  & > svg {
    width: ${ICON}px;
    height: ${ICON}px;
  }
`;

/** Our own controls, in the library's proportions. */
const Glyph = styled.button<{ $on?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.xs};
  background: transparent;
  cursor: pointer;
  color: ${({ $on, theme }) => ($on ? theme.color.foxlight : 'rgba(255, 255, 255, 0.85)')};
  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.1);
  }
  &:disabled {
    cursor: default;
    opacity: 0.35;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
  & > svg {
    width: ${ICON}px;
    height: ${ICON}px;
  }
`;

const Channels = styled.span`
  padding: 0 6px;
  letter-spacing: 0.06em;
`;

const Level = styled(MediaVolumeRange)`
  width: 72px;
  height: 28px;
  ${stilled}
`;

const Time = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  color: #fff;
  & > span {
    opacity: 0.55;
  }
`;

const FrameNo = styled.span`
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: rgba(255, 255, 255, 0.7);
`;

/**
 * Frame-accurate player: amber scrubber, frame step, channel mark, loop.
 * A native video underneath, media-chrome for the transport, and a clock
 * of our own that names the frame being shown.
 */
export const VideoPlayer = ({
  aspect = '16:9',
  src,
  poster,
  resolution,
  fps = 24,
  channels,
  autoPlay = false,
  waveform = false,
  loop = false,
  onLoopChange,
  'aria-label': ariaLabel = 'Clip',
  'data-testid': testId,
}: VideoPlayerProps) => {
  const video = useRef<HTMLVideoElement>(null);
  const wave = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [source, setSource] = useState(src);

  if (source !== src) {
    // A new source, or none, starts the clock over: nothing of the last
    // clip's metadata may drive the scrubber. Adjusted during render, the
    // way React asks, so the reset lands before the next paint.
    setSource(src);
    setTime(0);
    setDuration(0);
  }

  useEffect(() => {
    const element = video.current;
    if (element === null) {
      return;
    }
    const onTick = () => {
      setTime(element.currentTime);
    };
    const onMeta = () => {
      setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    };
    element.addEventListener('timeupdate', onTick);
    element.addEventListener('seeked', onTick);
    element.addEventListener('loadedmetadata', onMeta);
    element.addEventListener('durationchange', onMeta);
    return () => {
      element.removeEventListener('timeupdate', onTick);
      element.removeEventListener('seeked', onTick);
      element.removeEventListener('loadedmetadata', onMeta);
      element.removeEventListener('durationchange', onMeta);
    };
  }, [src]);

  useEffect(() => {
    const element = video.current;
    if (element === null || !autoPlay) {
      return;
    }
    // A clip opened by a play control starts at once. A renderer that
    // refuses (no gesture yet, a test renderer) leaves it paused with its
    // own control ready; the refusal is not an error worth surfacing.
    try {
      const started: unknown = element.play();
      if (started instanceof Promise) {
        void started.catch(() => undefined);
      }
    } catch {
      // Left paused, with its own control ready.
    }
  }, [src, autoPlay]);

  const seek = useCallback((seconds: number) => {
    const element = video.current;
    if (element === null) {
      return;
    }
    element.currentTime = Math.max(0, Math.min(seconds, element.duration || seconds));
    setTime(element.currentTime);
  }, []);

  useEffect(() => {
    const element = video.current;
    const box = wave.current;
    // Declared as always present, absent in a test renderer and in a few
    // browsers; without it there is no decoding, so no waveform.
    const decoder = (window as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!waveform || src === undefined || element === null || box === null || decoder === undefined) {
      return;
    }
    let surfer: WaveSurfer | null = null;
    try {
      surfer = WaveSurfer.create({
        container: box,
        // The clip element is the player; wavesurfer only draws and seeks it.
        media: element,
        height: WAVE - 8,
        waveColor: 'rgba(147, 174, 223, 0.45)',
        progressColor: theme.color.foxlight,
        cursorColor: '#fff',
        cursorWidth: 1,
        barWidth: 2,
        barGap: 1,
        barRadius: 1,
        normalize: true,
        interact: true,
        dragToSeek: true,
      });
      surfer.on('error', () => {
        // A clip with no track, or one the browser will not decode: the
        // strip stays quiet rather than inventing sound that is not there.
      });
    } catch {
      // No canvas here (a test renderer): the strip stays quiet.
    }
    return () => {
      // Destroying a surfer bound to an external element leaves it alone.
      surfer?.destroy();
    };
  }, [waveform, src, theme]);

  // Transport only exists once a clip is mounted; the loop toggle is a
  // preference and stays live on the poster, as long as something listens.
  const clip = src !== undefined;
  // The clock names the frame being shown: the floor of the interval, and
  // never past the last frame of the clip.
  const lastFrame = duration > 0 ? Math.max(0, Math.ceil(duration * fps) - 1) : Number.POSITIVE_INFINITY;
  const frame = Math.min(lastFrame, Math.floor(time * fps + 1e-6));

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // The arrows step a frame, which is what a frame-accurate player's
    // arrows are for; the library's own arrow seeks are switched off.
    if (!clip || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) {
      return;
    }
    // On a range the arrows are the range's: nudging the level or the
    // position from the keyboard must not step a frame instead.
    if (event.target instanceof Element && event.target.closest('media-volume-range, media-time-range') !== null) {
      return;
    }
    event.preventDefault();
    seek(time + (event.key === 'ArrowLeft' ? -1 : 1) / fps);
  };

  const strip = waveform && clip;
  return (
    <Frame $aspect={aspect} $under={strip ? WAVE : 0} role="group" aria-label={ariaLabel} data-aspect={frameName(aspect)} data-testid={testId} onKeyDown={onKeyDown}>
      <Root $aspect={aspect} $bare={!clip && poster === undefined}>
      {/* The chrome stays: a clip a few seconds long is stepped and scrubbed,
          and the controller marks the user inactive at mount, so a hidden-
          until-the-mouse-moves chrome would open on a bare stage. The
          library's hiding rule tests `noautohide` on each slotted child, so
          the attribute goes on the children; the controller's own only
          covers the media slot. */}
      <Stage $bare={!clip && poster === undefined} noAutohide hotkeys="noarrowleft noarrowright" aria-label={ariaLabel}>
      <Clip ref={video} slot="media" {...(src === undefined ? {} : { src })} {...(poster === undefined ? {} : { poster })} loop={loop} playsInline preload="metadata" />
      {resolution !== undefined && (
        <Resolution slot="top-chrome" {...stays}>
          {resolution}
        </Resolution>
      )}
      <Chrome {...stays}>
        <Position data-off={String(!clip)} />
        <Row>
          <Left>
            <MediaPlayButton disabled={!clip}>
              <Icon slot="play">
                <FiPlay />
              </Icon>
              <Icon slot="pause">
                <FiPause />
              </Icon>
            </MediaPlayButton>
            <Time>
              {clock(time)} <span>/ {clock(duration)}</span>
            </Time>
            <FrameNo data-narrow>FR {frame}</FrameNo>
          </Left>
          <Right>
            <Glyph
              type="button"
              aria-label="Previous frame"
              data-narrow
              disabled={!clip}
              onClick={() => {
                seek(time - 1 / fps);
              }}
            >
              <FiChevronLeft />
            </Glyph>
            <Glyph
              type="button"
              aria-label="Next frame"
              data-narrow
              disabled={!clip}
              onClick={() => {
                seek(time + 1 / fps);
              }}
            >
              <FiChevronRight />
            </Glyph>
            {channels !== undefined && channels !== null && channels > 0 && (
              <Channels data-narrow aria-label={channels === 2 ? 'Stereo' : `${String(channels)} channel audio`}>{String(channels)}CH</Channels>
            )}
            <MediaMuteButton disabled={!clip}>
              <Icon slot="off">
                <FiVolumeX />
              </Icon>
              <Icon slot="low">
                <FiVolume1 />
              </Icon>
              <Icon slot="medium">
                <FiVolume1 />
              </Icon>
              <Icon slot="high">
                <FiVolume2 />
              </Icon>
            </MediaMuteButton>
            <Level data-narrow data-off={String(!clip)} />
            <Glyph
              type="button"
              aria-label="Loop"
              aria-pressed={loop}
              $on={loop}
              disabled={onLoopChange === undefined}
              onClick={() => {
                onLoopChange?.(!loop);
              }}
            >
              <FiRepeat />
            </Glyph>
            <MediaFullscreenButton disabled={!clip}>
              <Icon slot="enter">
                <FiMaximize />
              </Icon>
              <Icon slot="exit">
                <FiMinimize />
              </Icon>
            </MediaFullscreenButton>
          </Right>
        </Row>
      </Chrome>
      </Stage>
      </Root>
      {strip && <Wave ref={wave} aria-label="Waveform" data-testid={testId === undefined ? undefined : `${testId}-wave`} />}
    </Frame>
  );
};
