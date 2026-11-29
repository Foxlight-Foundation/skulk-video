import { useEffect, useState, type KeyboardEvent } from 'react';
import type { ComposeProps } from './Compose.types';
import styled from 'styled-components';
import { PROMPT_MAX_CHARS, promptLength } from '../../api';
import { getClient } from '../../api/instance';
import { useNow } from '../../app/clock';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { FactGrid } from '../../components/FactGrid';
import { FramePicker } from '../../components/FramePicker';
import { JobCard } from '../../components/JobCard';
import { LengthSlider } from '../../components/LengthSlider';
import { LtxControls } from '../../components/LtxControls';
import { Option, Select } from '../../components/Select';
import { cardHost, cardVariant, modelWord, unreadyWord } from '../../app/fleet';
import { MODIFIER } from '../../app/keys';
import { PromptSurface } from '../../components/PromptSurface';
import { QualityEditor } from '../../components/QualityEditor';
import { FollowEditor } from '../../components/FollowEditor';
import { RegionEditor } from '../../components/RegionEditor';
import { AddReference, ReferenceChip } from '../../components/ReferenceChip';
import { RenderCard } from '../../components/RenderCard';
import { SectionLabel } from '../../components/SectionLabel';
import { SeedControl } from '../../components/SeedControl';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Slate, SlateField } from '../../components/Slate';
import { Stack } from '../../components/Stack';
import { StepsControl } from '../../components/StepsControl';
import { TakesControl } from '../../components/TakesControl';
import { Toggle } from '../../components/Toggle';
import { isActive, isLtxCard, referenceLabel, rerunSameSeed, tell, useAssetsStore, useEstimatesStore, useComposerStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore, warn, type Mode } from '../../state';
import { useComposeActions } from './actions';
import { MODES, canvasFromWord, chipKind, clipOf, decoderWord, elapsedWord, frameWord, guidanceWord, laneWord, lengthWord, modeWord, referenceRole, seedWord, remainingWord, stepsWord, takeFailure, takeMeta, takeStatus, takeTitle, thumbOf, workflowWord } from './facts';
import { qualityModel } from './quality';
import { followMeta, followModel } from './follow';
import { regionModel } from './region';
import { ReferencePicker } from './ReferencePicker';
import { attachSourceAudio } from '../../state/source-audio';
import { RefineReview } from './RefineReview';

type Editor = 'mode' | 'length' | 'frame' | 'steps' | 'follow' | 'region' | 'seed' | 'audio' | 'takes';

const Body = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) ${({ theme }) => theme.layout.rail};
  gap: ${({ theme }) => theme.space[12]};
  padding: ${({ theme }) => theme.space[12]};
  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
    padding: ${({ theme }) => theme.space[6]};
  }
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[3]};
  padding: 10px 28px 0;
`;

const SlateFrame = styled.div`
  margin: 22px 28px 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  padding-top: 16px;
`;

const EditorFrame = styled.div`
  margin: 14px 28px 0;
  padding: 14px 16px;
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.card};
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[6]};
  padding: 20px 28px 24px;
  flex-wrap: wrap;
`;

const Left = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[3]};
`;

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[6]};
  flex-wrap: wrap;
`;

// A refusal stays under the actions until the next edit, so it can be read
// and acted on rather than chased as a passing notice.
const Refusal = styled.p`
  margin: 0;
  padding: 0 28px 20px;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.body};
  color: ${({ theme }) => theme.color.danger};
`;

const Hint = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Note = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.label};
`;

const Warning = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.foxlight};
`;

const Tiles = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: ${({ theme }) => theme.space[4]};
  align-items: start;
`;

const All = styled.button`
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-transform: uppercase;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;



/** The default view: the writing surface, the slate, the plan, the live jobs, the renders rail. */
export const Compose = ({ focusPrompt = false, onPromptFocused, pickRole, onPickRoleTaken }: ComposeProps) => {
  const composer = useComposerStore();
  // The surface focuses itself before this runs, so the hand-over is
  // acknowledged after the caret has landed.
  useEffect(() => {
    if (focusPrompt) {
      onPromptFocused?.();
    }
  }, [focusPrompt, onPromptFocused]);
  const report = useReadinessStore((state) => state.report);
  const rows = useRenderStore((state) => state.rows);
  const estimates = useEstimatesStore((state) => state.estimates);
  const pruned = useRenderStore((state) => state.pruned);
  const cancelRender = useRenderStore((state) => state.cancel);
  const remove = useRenderStore((state) => state.remove);
  // A finished take can go from here as well as from the gallery.
  const deletion = (row: (typeof rows)[number]) =>
    isActive(row)
      ? undefined
      : async () => {
          try {
            await remove(row.operation_id);
            tell('take deleted');
          } catch (error: unknown) {
            warn(error instanceof Error ? error.message : 'the studio did not answer');
          }
        };
  const refinerActive = useRefinerStore((state) => state.operationId !== null || state.error !== null);
  const refinementId = useRefinerStore((state) => state.operationId);
  const assets = useAssetsStore((state) => state.assets);
  const openRender = useSessionStore((state) => state.openRender);
  const showView = useSessionStore((state) => state.showView);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [picking, setPicking] = useState(pickRole !== undefined);
  // The role asked for on the way in; the shot's own + chip opens on the default.
  const [pickerRole, setPickerRole] = useState(pickRole);
  useEffect(() => {
    if (pickRole !== undefined) {
      onPickRoleTaken?.();
    }
  }, [pickRole, onPickRoleTaken]);
  const [modelsOpen, setModelsOpen] = useState(false);
  const actions = useComposeActions();
  // A same-seed rerun in flight: the hero's action waits for it.
  const [rerunning, setRerunning] = useState(false);
  const now = useNow();
  const client = getClient();

  const plan = composer.plan;
  // The plan readout's words, worked out once.
  const planCanvasFrom = canvasFromWord(plan?.canvas_from);
  const planLane = laneWord(plan?.lane);
  const planGuidance = guidanceWord(plan?.guidance);
  const modelId = composer.model ?? report?.default_model ?? null;
  const engine = report?.engines?.find((candidate) => candidate.model === modelId);
  const ltx = isLtxCard(modelId, report);
  const shownModel = modelId;
  // A source workflow fixes the mode (it renders from its source), and an
  // edit renders at the canvas the LTX panel sets, so the slate's own Mode
  // and Frame step aside rather than contradict them.
  const sourceWorkflow = ltx && (composer.workflow.editing != null || composer.workflow.inpainting != null || composer.workflow.audio_conditioning != null);
  const editedCanvas = ltx && (composer.workflow.editing != null || composer.workflow.inpainting != null);
  // An editor open when its field steps aside closes with it, so it cannot
  // set a mode or a frame the workflow then contradicts.
  const shownEditor = (editor === 'mode' && sourceWorkflow) || (editor === 'frame' && editedCanvas) ? null : editor;
  // Ready cards first, then placed ones; the catalog's own order otherwise.
  const standing = (id: string): number => { const host = cardHost(id, report); return host === null ? 0 : host.ready ? 2 : 1; };
  const cardChoices = [...(report?.video_models ?? [])].sort((first, second) => standing(second) - standing(first));
  // Each advanced LTX workflow lives on its own card, so the panel says
  // which other cards exist rather than leaving a person to guess.
  const familyName = 'LTX-2.5';
  const ownVariant = modelId === null ? null : cardVariant(modelId, report);
  const otherFeatures = !ltx ? [] : [...new Set(cardChoices
    .filter((id) => id !== modelId && (report?.engines?.find((candidate) => candidate.model === id)?.family ?? (/ltx-?2\.5/i.test(id) ? 'ltx-2.5' : null)) === 'ltx-2.5')
    .map((id) => cardVariant(id, report))
    .filter((variant): variant is string => variant !== null && variant !== ownVariant && variant !== 'Distilled' && variant !== 'Apple'))];
  const canRender = actions.canRender;
  const empty = actions.empty;
  const active = rows.filter(isActive);
  const finished = rows.filter((row) => !isActive(row));
  const hero = finished[0];
  const tiles = finished.slice(1, 5);
  const bounds = engine?.min_seconds != null && engine.max_seconds != null ? [engine.min_seconds, engine.max_seconds] as const : report?.clip_seconds ?? null;
  // The presets of the card the shot renders on, the one it is at, and the
  // engine tier unfolded from it.
  const quality = qualityModel(composer, report, plan, stepsWord(composer.steps, plan));
  // What the shot follows, offered only when the card derives a guide on
  // its host (or the shot already follows a clip, so it can be let go).
  const follow = followModel(composer, report, assets, plan);
  const followClip = composer.references.some((reference) => reference.role === 'control');
  // The painted region of a take the shot renders again, when it has one.
  const region = regionModel(composer, report, plan, (sha256) => client.media.asset(sha256));

  const render = actions.render;

  const refine = (): void => {
    const missing = actions.refine();
    if (missing !== null) {
      setEditor(missing);
    }
  };

  const toggle = (which: Editor): void => {
    setEditor((current) => (current === which ? null : which));
  };

  return (
    <Body
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        // Command on a Mac, Control elsewhere.
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canRender) {
          event.preventDefault();
          void render();
        }
      }}
    >
      <Stack gap={8}>
        <PromptSurface
          value={composer.prompt}
          onChange={composer.setPrompt}
          autoFocus={focusPrompt}
          label="Shot 01 · untitled"
          meta={plan !== null ? 'planned' : empty ? 'new' : 'draft'}
          maxChars={PROMPT_MAX_CHARS}
          countChars={promptLength}
          aria-label="Prompt"
        >
          <Chips>
            {composer.references.map((reference, index) => (
              <ReferenceChip
                key={`${reference.sha256}-${reference.role}-${String(reference.at ?? '')}`}
                name={reference.missing === true ? `${reference.label} (missing)` : reference.label}
                role={referenceRole(reference)}
                kind={chipKind(reference.kind)}
                thumbnail={reference.kind === 'image' && reference.missing !== true ? client.media.asset(reference.sha256).toString() : undefined}
                onRemove={() => {
                  composer.removeReference(index);
                }}
              />
            ))}
            <AddReference
              onClick={() => {
                setPickerRole(undefined);
                setPicking((open) => !open);
              }}
            />
          </Chips>
          {picking && (
            <EditorFrame>
              <ReferencePicker
                ltx={ltx}
                sourceAudio={engine?.audio_conditioning === true}
                initialRole={pickerRole}
                onAttach={(role, sha256, at) => {
                  const named = referenceLabel(sha256, useAssetsStore.getState().assets);
                  const asset = useAssetsStore.getState().assets.find((candidate) => candidate.sha256 === sha256);
                  if (ltx && role === 'reference' && asset !== undefined) {
                    // Sound on an LTX shot is source audio: the same choice
                    // the panel's Source audio list makes.
                    attachSourceAudio(asset);
                  } else {
                    composer.addReference({ role, sha256, label: named.label, kind: named.kind, ...(at === undefined ? {} : { at }) });
                  }
                  setPicking(false);
                }}
                onClose={() => {
                  setPicking(false);
                }}
              />
            </EditorFrame>
          )}
          <EditorFrame>
            <Select label="model" value={shownModel === null ? 'Choose a video model' : modelWord(shownModel, report)} open={modelsOpen} onToggle={() => { setModelsOpen((open) => !open); }} aria-label={shownModel === null ? 'Video model' : `Video model: ${modelWord(shownModel, report)}`}>
              {cardChoices.map((id) => {
                const host = cardHost(id, report);
                return <Option key={id} selected={id === shownModel} meta={host === null ? 'not placed' : host.ready ? `ready on ${host.node}` : `placed on ${host.node}`} onSelect={() => { composer.setModel(id); setModelsOpen(false); }}>{modelWord(id, report)}</Option>;
              })}
            </Select>
            {otherFeatures.length > 0 && <Note>{`Other ${familyName} cards add ${otherFeatures.join(', ').toLowerCase()}. A card that is not placed must first be placed from Skulk's Model Store.`}</Note>}
          </EditorFrame>
          {ltx && engine !== undefined && <EditorFrame>
            <LtxControls aspect={composer.aspect} seconds={composer.seconds} assetUrl={(digest) => client.media.asset(digest).toString()} engine={engine} mode={composer.workflow.audio_conditioning != null || composer.workflow.editing != null || composer.workflow.inpainting != null ? 'ref2va' : composer.mode === 'auto' ? composer.references.some((reference) => reference.role === 'first_frame' || reference.role === 'last_frame' || reference.role === 'keyframe') ? 'fl2va' : 't2va' : composer.mode}
              value={composer.workflow} onChange={composer.setWorkflow} steps={composer.steps} onSteps={composer.setSteps} size={composer.size} onSize={composer.setSize} assets={assets} references={composer.references}
              onSource={composer.setWorkflowSource} />
          </EditorFrame>}
          <SlateFrame>
            <Slate>
              {!sourceWorkflow && <SlateField label="mode" value={modeWord(composer.mode, plan)} onClick={() => { toggle('mode'); }} />}
              <SlateField label="length" value={lengthWord(composer.seconds, plan, report, composer.model)} onClick={() => { toggle('length'); }} />
              {!editedCanvas && <SlateField label="frame" value={frameWord(composer.aspect, composer.size, plan, composer.canvas)} onClick={() => { toggle('frame'); }} />}
              {!ltx && <SlateField label="quality" value={quality.word} onClick={() => { toggle('steps'); }} />}
              {!ltx && (follow.offered || followClip) && <SlateField label="follows" value={follow.word} onClick={() => { toggle('follow'); }} />}
              {region.active && <SlateField label="region" value={region.word} onClick={() => { toggle('region'); }} />}
              <SlateField label="seed" value={seedWord(composer.seed, composer.seedLocked)} accent={composer.seed !== null && !composer.seedLocked ? '⟳' : undefined} onClick={() => { toggle('seed'); }} />
              <SlateField label="audio" value={composer.audio ? 'generated' : 'silent'} onClick={() => { toggle('audio'); }} />
              <SlateField label="takes" value={`×${String(composer.takes)}`} onClick={() => { toggle('takes'); }} />
            </Slate>
          </SlateFrame>
          {shownEditor !== null && (
            <EditorFrame>
              {shownEditor === 'mode' && <SegmentedControl options={MODES} value={composer.mode} onChange={(mode: Mode) => { composer.setMode(mode); }} aria-label="Mode" />}
              {editor === 'length' && (
                <LengthSlider value={composer.seconds ?? engine?.default_seconds ?? bounds?.[0] ?? 4} min={bounds?.[0] ?? 1} max={bounds?.[1] ?? 60} fps={engine?.fps ?? 24} grid={{ multiple: engine?.frame_grid_multiple ?? 17, offset: engine?.frame_grid_offset ?? 5 }} onChange={composer.setSeconds} />
              )}
              {shownEditor === 'frame' && <FramePicker value={composer.presetAspect()} onChange={composer.setAspect} />}
              {editor === 'steps' &&
                (quality.editor !== null ? <QualityEditor {...quality.editor} /> : <StepsControl value={composer.steps ?? 4} onChange={composer.setSteps} />)}
              {editor === 'follow' && follow.editor !== null && <FollowEditor {...follow.editor} />}
              {editor === 'region' && region.editor !== null && (
                <RegionEditor
                  {...region.editor}
                  onStop={() => {
                    // The field leaves the slate with the region, so its editor closes too.
                    region.editor?.onStop();
                    setEditor(null);
                  }}
                />
              )}
              {editor === 'seed' && <SeedControl value={composer.seed ?? 'auto'} locked={composer.seedLocked} onNew={composer.newSeed} onLock={composer.toggleSeedLock} onSet={composer.setSeed} />}
              {editor === 'audio' && <Toggle on={composer.audio} onChange={composer.setAudio} label="Generate audio" />}
              {editor === 'takes' && <TakesControl value={composer.takes} onChange={composer.setTakes} />}
            </EditorFrame>
          )}
          <Actions>
            <Left>
              {!ltx && <Button variant="secondary" disabled={!actions.canRefine} onClick={refine}>
                Refine with guides
              </Button>}
              <Button variant="secondary" disabled={!actions.canPlan} onClick={actions.review}>
                Plan
              </Button>
            </Left>
            <Right>
              <Hint>{actions.hint}</Hint>
              <Button variant="primary" disabled={!canRender} shortcut={canRender ? `${MODIFIER}↵` : undefined} onClick={() => void render()}>
                Render
              </Button>
            </Right>
          </Actions>
          {actions.refusal !== null && <Refusal role="alert">{actions.refusal}</Refusal>}
        </PromptSurface>

        {refinerActive && <RefineReview key={refinementId ?? 'none'} onUse={composer.setPrompt} />}

        {plan !== null && (
          <Card radius="card" padding="18px 20px" data-testid="plan">
            <Stack gap={6}>
              <SectionLabel right={actions.hint.toUpperCase()}>Plan</SectionLabel>
              <FactGrid
                items={[
                  // Every row is in the page's words: names, not identifiers.
                  { label: 'MODEL', value: plan.family === 'ltx-2.5' ? modelWord(plan.model, report) : plan.display_name, ...(plan.adapter === null ? {} : { meta: plan.adapter }) },
                  ...(plan.family === 'ltx-2.5' ? [{ label: 'WORKFLOW', value: workflowWord(plan.pipeline), meta: decoderWord(plan.decoder) }] : []),
                  { label: 'MODE', value: modeWord('auto', plan) },
                  { label: 'CLIP', value: `${plan.duration === 'auto' ? 'up to ' : ''}${String(plan.seconds)} s · ${String(plan.frames)} fr · ${String(plan.fps)} fps` },
                  { label: 'CANVAS', value: `${String(plan.width)}×${String(plan.height)}`, ...(planCanvasFrom === undefined ? {} : { meta: planCanvasFrom }) },
                  ...(plan.inpainting == null ? [] : [{ label: 'SOURCE', value: 'placed in the canvas', meta: `${String(plan.inpainting.left ?? 0)} px from the left · ${String(plan.inpainting.top ?? 0)} px from the top` }]),
                  ...(plan.union_control == null ? [] : [{ label: 'GUIDE', value: `${plan.union_control.guide ?? 'pose'} guide${plan.union_control.preprocessed === true ? ' · prepared' : ''}`, meta: `guide ${String(plan.union_control.guide_strength ?? 1)} · adapter ${String(plan.union_control.adapter_strength ?? 1)}` }]),
                  ...(plan.motion_tracks == null ? [] : [{ label: 'MOTION', value: 'motion paths', meta: `paths ${String(plan.motion_tracks.guide_strength ?? 1)} · adapter ${String(plan.motion_tracks.adapter_strength ?? 1)}` }]),
                  ...(planGuidance === null ? [] : [{ label: 'GUIDANCE', ...planGuidance }]),
                  { label: 'STEPS', value: (plan.sampling_stage_steps ?? []).length > 0 ? `${(plan.sampling_stage_steps ?? []).join(' + ')} steps` : stepsWord(plan.steps, null) },
                  ...(plan.audio_conditioning == null ? [] : [{ label: 'SOURCE AUDIO', value: `from ${String(plan.audio_conditioning.start_seconds ?? 0)} s` }]),
                  ...(plan.editing == null ? [] : [{ label: 'EDIT', value: workflowWord(plan.editing.operation), meta: plan.editing.operation === 'retake' ? `${String(plan.editing.start_seconds)}–${String(plan.editing.end_seconds)} s` : 'total output length' }]),
                  ...(plan.prompt_relay == null ? [] : [{ label: 'SCENES', value: String(plan.prompt_relay.segments.length), meta: plan.prompt_relay.segments.map((segment) => String(segment.length)).join(':') }]),
                  ...(plan.duration !== 'auto' ? [] : [{ label: 'DURATION', value: `${String(plan.duration_min_seconds)}–${String(plan.seconds)} s` }]),
                  ...(plan.control_kind === undefined || plan.control_kind === null
                    ? []
                    : [{ label: 'FOLLOWS', value: plan.control_kind, meta: followMeta(plan) }]),
                  // The plan names no attachments; a region planned beside the
                  // mask reads its ControlNet settings like a followed clip.
                  ...(region.active && plan.control_start !== undefined && plan.control_start !== null ? [{ label: 'REGION', value: 'painted', meta: followMeta(plan) }] : []),
                  { label: 'SEED', value: plan.seed === null ? 'auto' : String(plan.seed) },
                  { label: 'HOST', value: plan.render_host ?? unreadyWord(plan.model, report), ...(planLane === undefined ? {} : { meta: planLane }) },
                  { label: 'AUDIO', value: plan.audio ? plan.editing?.regenerate_audio === false ? 'source preserved' : plan.audio_conditioning != null ? 'source conditioned' : 'generated' : 'silent' },
                ]}
              />
              {(plan.warnings ?? []).map((warning) => (
                <Warning key={warning}>{warning}</Warning>
              ))}
              {plan.license_notice !== undefined && plan.license_notice !== null && <Note>{plan.license_notice}</Note>}
            </Stack>
          </Card>
        )}

        {active.map((row, index) => (
          <JobCard
            key={row.operation_id}
            title={takeTitle(row)}
            status={row.state === 'queued' ? 'queued' : 'running'}
            stage={row.stage ?? (row.state === 'queued' && row.queue_position !== undefined && row.queue_position !== null ? `queued · position ${String(row.queue_position)}` : undefined)}
            pct={row.progress === undefined || row.progress === null ? undefined : row.progress * 100}
            elapsed={elapsedWord(row.submitted_at, row.finished_at, now)}
            eta={remainingWord(row, estimates[row.operation_id], now)}
            next={index === 0 && active[1] !== undefined ? `queued next: ${takeTitle(active[1])}` : undefined}
            onCancel={() => {
              cancelRender(row.operation_id).catch((error: unknown) => {
                warn(error instanceof Error ? error.message : 'the cancel was refused');
              });
            }}
          />
        ))}
      </Stack>

      <Stack gap={6}>
        <SectionLabel
          right={
            rows.length > 0 ? (
              <All
                type="button"
                onClick={() => {
                  showView('renders');
                }}
              >
                all {rows.length}
              </All>
            ) : undefined
          }
        >
          Renders
        </SectionLabel>
        {hero === undefined ? (
          <EmptyState dashed title="Nothing rendered yet" body="Your first take lands here." />
        ) : (
          <RenderCard
            // A new hero is a new card: nothing armed on the last take, its
            // delete included, may carry over to the take that replaced it.
            key={hero.operation_id}
            size="lg"
            title={hero.input?.prompt ?? takeTitle(hero)}
            meta={takeMeta(hero)}
            tag={hero.result === undefined || hero.result === null ? undefined : `take · ${hero.result.seconds.toFixed(2)} s`}
            status={takeStatus(hero, pruned)}
            failure={takeFailure(hero, pruned)}
            thumbnail={thumbOf(hero, client.media, pruned)}
            {...(hero.state === 'succeeded' ? { src: clipOf(hero, client.media, pruned), channels: hero.result?.audio_channels, fps: hero.result?.fps } : {})}
            aspect={hero.result === undefined || hero.result === null ? '16:9' : { width: hero.result.width, height: hero.result.height }}
            onOpen={() => {
              openRender(hero.operation_id);
            }}
            onDelete={deletion(hero)}
            onSameSeed={
              rerunning
                ? undefined
                : () => {
                    setRerunning(true);
                    void rerunSameSeed(hero)
                      .then((outcome) => {
                        if (outcome.error !== null) {
                          warn(outcome.error);
                        } else {
                          tell('render queued with the same seed');
                        }
                      })
                      .finally(() => {
                        setRerunning(false);
                      });
                  }
            }
          />
        )}
        {tiles.length > 0 && (
          <Tiles>
            {tiles.map((row) => (
              <RenderCard
                key={row.operation_id}
                size="sm"
                title={takeTitle(row)}
                status={takeStatus(row, pruned)}
                failure={takeFailure(row, pruned)}
                thumbnail={thumbOf(row, client.media, pruned)}
                aspect={row.result === undefined || row.result === null ? '16:9' : { width: row.result.width, height: row.result.height }}
                onOpen={() => {
                  openRender(row.operation_id);
                }}
                onDelete={deletion(row)}
              />
            ))}
          </Tiles>
        )}
      </Stack>
    </Body>
  );
};
