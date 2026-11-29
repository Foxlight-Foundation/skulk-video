import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { getClient } from '../../api/instance';
import type { ReadinessReport, RenderRequest, RenderResult, Status } from '../../api';
import { DeleteTake } from '../../components/DeleteTake';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { FactGrid } from '../../components/FactGrid';
import { PromptReadout } from '../../components/PromptReadout';
import { RegionPainter } from '../../components/RegionPainter';
import { SectionLabel } from '../../components/SectionLabel';
import { Stack } from '../../components/Stack';
import { TakeRow } from '../../components/TakeRow';
import { VideoPlayer } from '../../components/VideoPlayer';
import { isActive, isLtxCard, promptSections, recordedFamily, rerunNewSeed, rerunSameSeed, tell, useAssetsStore, useEstimatesStore, useComposerStore, useReadinessStore, useRenderStore, useSessionStore, warn } from '../../state';
import { decoderWord, elapsedWord, modeWord, remainingWord, takeFailure, takeMeta, takeStatus, takeTitle, thumbOf, workflowWord } from '../Compose/facts';
import { modelWord } from '../../app/fleet';
import { useNow } from '../../app/clock';
import { copyText } from '../../app/copy';
import { ProgressBar } from '../../components/ProgressBar';
import { regionOffered } from '../Compose/region';
import { LEGAL_FOOTER_HEIGHT } from '../../components/LegalFooter';

const Body = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  gap: ${({ theme }) => theme.space[12]};
  padding: 24px 28px;
`;

const Player = styled.div`
  /* The clip is sized to the space on screen; full size is the player's own
     control, not what opening a take does to you. */
  --player-fit: calc(100vh - ${({ theme }) => theme.layout.topbar} - ${LEGAL_FOOTER_HEIGHT} - 190px);
  border-radius: ${({ theme }) => theme.radius.card};
  overflow: hidden;
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  box-shadow: ${({ theme }) => theme.shadow.card};
`;

const Strip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[6]};
  padding: 14px 18px;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
`;

const Facts = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[8]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
  & > span > b {
    font-weight: ${({ theme }) => theme.font.weight.regular};
    color: ${({ theme }) => theme.color.text.heading};
  }
`;

const Actions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[3]};
  flex-wrap: wrap;
`;

const DownloadLink = styled.a`
  display: inline-flex;
  align-items: center;
  padding: 9px 14px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.body};
  text-decoration: none;
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

// Only a failed take's note is red; a cancelled one, or one that may not
// have started, reads in the quiet colour.
const Note = styled.div<{ $quiet?: boolean }>`
  padding: 14px 18px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ $quiet, theme }) => ($quiet === true ? theme.color.text.label : theme.color.danger)};
`;

// A take in flight: its stage, its progress and how long it has left, where
// the clip will play.
const Live = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[3]};
  padding: 14px 18px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.foxlight};
`;

const KeepHint = styled.p`
  margin: 0;
  padding: 0 18px 14px;
  font-size: ${({ theme }) => theme.font.size.caption};
  color: ${({ theme }) => theme.color.text.label};
`;

const LiveFacts = styled.span`
  color: ${({ theme }) => theme.color.text.label};
`;

/**
 * The take's own request in the page's words: its card first, then what that
 * card's family took. An LTX take names its workflow, decoder and editing
 * inputs; an H3 take its steps and adapter.
 */
const requestFacts = (input: RenderRequest, submittedAt: number, readiness: ReadinessReport | null): { label: string; value: string; meta?: string }[] => {
  const card = input.model ?? null;
  const family = recordedFamily(input, submittedAt, readiness);
  const facts: { label: string; value: string; meta?: string }[] = [
    { label: 'MODEL', value: card === null ? 'fleet default' : modelWord(card, readiness), ...(card === null ? { meta: 'the card was not recorded' } : {}) },
    { label: 'MODE', value: modeWord(input.mode ?? 'auto', null) },
    { label: 'CLIP', value: input.seconds === undefined || input.seconds === null ? 'card default' : `${String(input.seconds)} s` },
    { label: 'FRAME', value: input.size ?? input.aspect_ratio ?? 'card default' },
  ];
  if (family === 'ltx') {
    facts.push({ label: 'WORKFLOW', value: workflowWord(input.pipeline ?? (input.editing?.operation ?? null)), meta: decoderWord(input.decoder) });
    if (input.editing != null) facts.push({ label: 'EDIT', value: workflowWord(input.editing.operation), ...(input.editing.operation === 'retake' ? { meta: `${String(input.editing.start_seconds ?? 0)}–${String(input.editing.end_seconds ?? 1)} s` } : {}) });
    if (input.inpainting != null) facts.push({ label: 'SOURCE', value: 'placed in the frame', meta: `${String(input.inpainting.left ?? 0)}, ${String(input.inpainting.top ?? 0)} px` });
    if (input.audio_conditioning != null) facts.push({ label: 'SOURCE AUDIO', value: `from ${String(input.audio_conditioning.start_seconds ?? 0)} s` });
    if (input.union_control != null) facts.push({ label: 'GUIDE', value: `${input.union_control.guide ?? 'pose'} guide` });
    if (input.motion_tracks != null) facts.push({ label: 'MOTION', value: 'motion paths' });
    if (input.prompt_relay != null) facts.push({ label: 'SCENES', value: String(input.prompt_relay.segments.length) });
  } else if (family === 'h3') {
    facts.push({ label: 'STEPS', value: input.steps === undefined || input.steps === null ? 'card default' : String(input.steps) });
    facts.push({ label: 'ADAPTER', value: input.lora ?? 'fastest' });
  }
  facts.push(
    { label: 'SEED', value: input.seed === undefined || input.seed === null ? 'auto' : String(input.seed) },
    { label: 'AUDIO', value: input.audio === false ? 'silent' : 'generated' },
    { label: 'REFERENCES', value: String((input.references ?? []).length) },
  );
  return facts;
};

type Row = Status<RenderRequest, RenderResult>;

const media = (row: Row, render: (path: string) => URL): { src?: string; poster?: string } => {
  const result = row.result;
  if (result === undefined || result === null) {
    return {};
  }
  return {
    src: render(result.video_path).toString(),
    ...(result.thumbnail_path === undefined || result.thumbnail_path === null ? {} : { poster: render(result.thumbnail_path).toString() }),
  };
};

/** One take: the player owns the page; the takes beside it and the request live in the rail. */
export const RenderDetail = () => {
  const id = useSessionStore((state) => state.selectedRenderId);
  const openRender = useSessionStore((state) => state.openRender);
  const showView = useSessionStore((state) => state.showView);
  const rows = useRenderStore((state) => state.rows);
  const hydrate = useRenderStore((state) => state.hydrate);
  const cancel = useRenderStore((state) => state.cancel);
  const estimates = useEstimatesStore((state) => state.estimates);
  const now = useNow();
  const [cancelling, setCancelling] = useState(false);
  const remove = useRenderStore((state) => state.remove);
  const keep = useRenderStore((state) => state.keep);
  const kept = useRenderStore((state) => state.kept);
  const pruned = useRenderStore((state) => state.pruned);
  const assets = useAssetsStore((state) => state.assets);
  const adoptTake = useAssetsStore((state) => state.adoptTake);
  const addReference = useComposerStore((state) => state.addReference);
  const [following, setFollowing] = useState(false);
  const upload = useAssetsStore((state) => state.upload);
  const labelAsset = useAssetsStore((state) => state.label);
  const setRegion = useComposerStore((state) => state.setRegion);
  const readiness = useReadinessStore((state) => state.report);
  // Following a clip is an H3 input; an LTX draft cannot take it.
  const draftLtx = isLtxCard(useComposerStore((state) => state.model), readiness);
  // Painting a region replaces the player; adding it waits on the library.
  const [painting, setPainting] = useState(false);
  // A painting belongs to the take it was started on: choosing another take
  // closes it rather than carrying strokes onto a different clip.
  const [paintedTake, setPaintedTake] = useState(id);
  if (paintedTake !== id) {
    setPaintedTake(id);
    setPainting(false);
  }
  const [adding, setAdding] = useState(false);
  const load = useComposerStore((state) => state.load);
  const [loop, setLoop] = useState(true);
  const [missing, setMissing] = useState(false);
  // A rerun in flight: both rerun actions wait for it, so a double activation
  // cannot queue two takes.
  const [launching, setLaunching] = useState(false);
  // The child is asked once per take: an input it omits (beyond the echo
  // bound) settles rather than being asked for again on every render.
  const asked = useRef<string | null>(null);
  const client = getClient();
  const row = rows.find((candidate) => candidate.operation_id === id);

  useEffect(() => {
    if (id === null) {
      return;
    }
    if ((row === undefined || row.input === undefined || row.input === null) && asked.current !== id) {
      // A take opened from a link or beyond the listing: ask the child for it.
      asked.current = id;
      void hydrate(id).then((answer) => {
        setMissing(answer === null);
      });
    }
  }, [id, row, hydrate]);

  if (id === null || row === undefined) {
    return (
      <Body>
        <EmptyState title={missing ? 'That take is gone' : 'Finding the take'} body={missing ? 'The child no longer lists it.' : undefined} action="Back to renders" onAction={() => { showView('renders'); }} />
      </Body>
    );
  }

  const result = row.result ?? null;
  const input = row.input ?? null;
  const removed = takeStatus(row, pruned) === 'removed';
  // A removed clip has nothing to play, download or follow.
  const { src, poster }: { src?: string; poster?: string } = removed ? {} : media(row, (path) => client.media.render(path));
  const batch = input?.batch ?? null;
  const beside = batch === null ? rows.slice(0, 8) : rows.filter((candidate) => candidate.input?.batch === batch).sort((a, b) => a.submitted_at - b.submitted_at);
  const active = isActive(row);
  const estimate = estimates[row.operation_id];

  /** Deletes a take, leaving the view when it was the one being watched. */
  const deleteTake = async (operationId: string, watched: boolean): Promise<void> => {
    try {
      await remove(operationId);
      tell('take deleted');
      if (watched) {
        showView('renders');
      }
    } catch (error: unknown) {
      warn(error instanceof Error ? error.message : 'the studio did not answer');
    }
  };

  /**
   * The next shot regenerates the painted region of this take: the take
   * joins the library as the source clip, the mask joins it as a picture,
   * and the take's own request comes back into compose around them.
   */
  const regenerate = async (mask: Blob): Promise<void> => {
    if (input === null) {
      return;
    }
    const draftVersion = useSessionStore.getState().draftVersion;
    const isCurrentDraft = (): boolean => useSessionStore.getState().draftVersion === draftVersion;
    setAdding(true);
    try {
      // The take first, so a refusal leaves no stray mask in the library.
      const clip = await adoptTake(row.operation_id);
      if (!isCurrentDraft()) {
        return;
      }
      if (clip === null) {
        warn(useAssetsStore.getState().error ?? 'the take could not be added to the library');
        return;
      }
      const [maskSha] = await upload([mask]);
      if (!isCurrentDraft()) {
        return;
      }
      if (maskSha === undefined) {
        warn(useAssetsStore.getState().error ?? 'the painted region could not be added to the library');
        return;
      }
      const name = `region · ${takeTitle(row)}`;
      await labelAsset(maskSha, name);
      // Library writes may finish after New render; only their original draft
      // may receive the source clip, mask, and restored request.
      if (!isCurrentDraft()) {
        return;
      }
      load(input, useAssetsStore.getState().assets);
      useSessionStore.getState().setDraftTakes([row.operation_id]);
      setRegion({
        mask: { role: 'mask', sha256: maskSha, label: name, kind: 'image' },
        source: { role: 'source', sha256: clip.sha256, label: clip.label ?? takeTitle(row), kind: clip.kind },
      });
      tell('the next shot regenerates the painted region');
      setPainting(false);
      showView('compose');
    } finally {
      setAdding(false);
    }
  };

  const report = (outcome: { started: string[]; error: string | null }, word: string): void => {
    if (outcome.error !== null) {
      warn(outcome.error);
    } else {
      tell(word);
    }
  };

  return (
    <Body>
      <Stack gap={6}>
        <Player>
          {removed ? (
            <Note $quiet>The clip of this take was removed to make room for newer takes. The Studio keeps the newest clips and every take you keep; run it again with the same seed to get it back.</Note>
          ) : painting && src !== undefined && result !== null ? (
            <RegionPainter
              key={row.operation_id}
              video={new URL(src)}
              width={result.width}
              height={result.height}
              busy={adding}
              onUse={(mask) => {
                void regenerate(mask);
              }}
              onCancel={() => {
                setPainting(false);
              }}
            />
          ) : (
            <VideoPlayer
              {...(src === undefined ? {} : { src })}
              {...(poster === undefined ? {} : { poster })}
              aspect={result === null ? '16:9' : { width: result.width, height: result.height }}
              resolution={result === null ? undefined : `${String(result.width)}×${String(result.height)} · ${String(result.fps)} FPS`}
              fps={result?.fps ?? 24}
              channels={result?.audio_channels}
              waveform={result !== null && result.audio_channels !== undefined && result.audio_channels !== null && result.audio_channels > 0}
              loop={loop}
              onLoopChange={setLoop}
              aria-label={takeTitle(row)}
            />
          )}
          {result === null && active && (
            <Live>
              <span>{row.stage ?? (row.state === 'queued' ? (row.queue_position != null ? `queued · position ${String(row.queue_position)}` : 'queued') : 'rendering')}</span>
              {row.state === 'running' && <ProgressBar {...(row.progress == null ? { indeterminate: true } : { value: row.progress * 100 })} aria-label={`${takeTitle(row)} progress`} />}
              <LiveFacts>{[elapsedWord(row.submitted_at, row.finished_at, now), remainingWord(row, estimate, now)].filter((part) => part !== undefined).join(' · ')}</LiveFacts>
            </Live>
          )}
          {result === null && !active && <Note $quiet={takeStatus(row) !== 'failed'}>{takeFailure(row)}</Note>}
          <Strip>
            <Facts>
              {result !== null && (
                <>
                  <span>
                    <b>{String(result.width)}×{String(result.height)}</b>
                  </span>
                  <span>
                    <b>{String(result.frame_count)}</b> fr
                  </span>
                  <span>
                    <b>{result.seconds.toFixed(2)}</b> s
                  </span>
                  {result.audio_channels !== undefined && result.audio_channels !== null && (
                    <span>
                      <b>{String(result.audio_channels)}</b> ch
                    </span>
                  )}
                  {result.total_generation_time !== undefined && result.total_generation_time !== null && (
                    <span>
                      rendered in <b>{elapsedWord(0, Math.round(result.total_generation_time), 0)}</b>
                    </span>
                  )}
                </>
              )}
              {input?.seed !== undefined && input.seed !== null && (
                <span>
                  seed <b>{String(input.seed)}</b>
                </span>
              )}
            </Facts>
            <Actions>
              {src !== undefined && (
                <DownloadLink href={src} download={`${takeTitle(row).replace(/[^a-z0-9]+/gi, '-')}.mp4`}>
                  Download
                </DownloadLink>
              )}
              {active && (
                <Button
                  variant="danger"
                  disabled={cancelling}
                  onClick={() => {
                    // A refused cancel is said, and the button waits for the answer.
                    setCancelling(true);
                    cancel(row.operation_id)
                      .catch((error: unknown) => {
                        warn('the take could not be cancelled', error instanceof Error ? error.message : undefined);
                      })
                      .finally(() => {
                        setCancelling(false);
                      });
                  }}
                >
                  {cancelling ? 'Cancelling' : 'Cancel'}
                </Button>
              )}
              {input !== null && !active && (
                <>
                  <Button
                    disabled={launching}
                    onClick={() => {
                      setLaunching(true);
                      void rerunSameSeed(row)
                        .then((outcome) => {
                          report(outcome, 'render queued with the same seed');
                        })
                        .finally(() => {
                          setLaunching(false);
                        });
                    }}
                  >
                    Same seed
                  </Button>
                  {row.state === 'succeeded' && !removed && !draftLtx && (
                    <Button
                      disabled={following}
                      onClick={() => {
                        const draftVersion = useSessionStore.getState().draftVersion;
                        setFollowing(true);
                        void adoptTake(row.operation_id)
                          .then((asset) => {
                            if (useSessionStore.getState().draftVersion !== draftVersion) {
                              return;
                            }
                            if (asset === null) {
                              warn(useAssetsStore.getState().error ?? 'the take could not be added to the library');
                              return;
                            }
                            // The take is a library clip now; the next shot follows it.
                            addReference({ role: 'control', sha256: asset.sha256, label: asset.label ?? takeTitle(row), kind: asset.kind });
                            tell('the next shot follows this take');
                            showView('compose');
                          })
                          .finally(() => {
                            setFollowing(false);
                          });
                      }}
                    >
                      Follow this take
                    </Button>
                  )}
                  {row.state === 'succeeded' && !removed && src !== undefined && result !== null && regionOffered(readiness, input) && (
                    <Button
                      disabled={painting}
                      onClick={() => {
                        setPainting(true);
                      }}
                    >
                      Regenerate a region
                    </Button>
                  )}
                  <Button
                    onClick={() => {
                      load(input, assets);
                      // The shot opened from this take compares against it.
                      useSessionStore.getState().setDraftTakes([row.operation_id]);
                      showView('compose');
                    }}
                  >
                    Edit in compose
                  </Button>
                  <Button
                    onClick={() => {
                      void keep(row.operation_id, !kept.has(row.operation_id)).catch((error: unknown) => {
                        warn(error instanceof Error ? error.message : 'the studio did not answer');
                      });
                    }}
                  >
                    {kept.has(row.operation_id) ? 'Kept' : 'Keep'}
                  </Button>
                  {/* Keyed by the take, so arming one cannot survive a trip to another and back. */}
                  <DeleteTake key={row.operation_id} title={takeTitle(row)} onDelete={() => deleteTake(row.operation_id, true)} />
                  <Button
                    variant="primary"
                    disabled={launching}
                    onClick={() => {
                      setLaunching(true);
                      void rerunNewSeed(row)
                        .then((outcome) => {
                          report(outcome, 'render queued with a new seed');
                        })
                        .finally(() => {
                          setLaunching(false);
                        });
                    }}
                  >
                    Render again
                  </Button>
                </>
              )}
            </Actions>
          </Strip>
          {/* What Keep does, said where it is pressed. */}
          {input !== null && !active && !removed && (
            <KeepHint>{kept.has(row.operation_id) ? 'Kept: this clip is never removed to make room for newer takes.' : 'The Studio keeps the newest clips; Keep this take so its clip is never removed to make room.'}</KeepHint>
          )}
        </Player>
        {input !== null && (
          <PromptReadout
            sections={promptSections(input.prompt).map((section) => ({ key: section.key ?? 'prompt', text: section.text }))}
            onCopy={() => {
              void copyText(input.prompt).then((copied) => {
                if (copied) tell('prompt copied');
                else warn('the prompt could not be copied', 'Select the text and copy it by hand.');
              });
            }}
          />
        )}
      </Stack>
      <Stack gap={6}>
        <SectionLabel right={batch === null ? 'latest' : 'sweep'}>Takes</SectionLabel>
        <Stack gap={3}>
          {beside.map((candidate) => (
            <TakeRow
              key={candidate.operation_id}
              label={takeTitle(candidate)}
              meta={takeMeta(candidate)}
              status={takeStatus(candidate, pruned)}
              kept={kept.has(candidate.operation_id)}
              selected={candidate.operation_id === row.operation_id}
              thumbnail={thumbOf(candidate, client.media, pruned)}
              onClick={() => {
                openRender(candidate.operation_id);
              }}
              {...(candidate.operation_id === row.operation_id || isActive(candidate) ? {} : { onDelete: () => deleteTake(candidate.operation_id, false) })}
            />
          ))}
        </Stack>
        {input !== null && (
          <Card radius="card" padding="18px 20px">
            <Stack gap={6}>
              <SectionLabel>Request</SectionLabel>
              <FactGrid
                items={requestFacts(input, row.submitted_at, readiness)}
              />
            </Stack>
          </Card>
        )}
      </Stack>
    </Body>
  );
};
