import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import type { Reference } from '../api';
import { getClient } from '../api/instance';
import { AppShell } from '../components/AppShell';
import { NewRenderButton } from '../components/NewRenderButton';
import { Crumbs } from '../components/Crumbs';
import { MetaBadge } from '../components/MetaBadge';
import { FleetPopover } from '../components/FleetPopover';
import { FleetStatus } from '../components/FleetStatus';
import { SegmentedControl } from '../components/SegmentedControl';
import { LegalFooter } from '../components/LegalFooter';
import { ModelChip } from '../components/ModelChip';
import { Toast } from '../components/Toast';
import { TopBar } from '../components/TopBar';
import { Compose } from '../screens/Compose';
import { FirstRun } from '../screens/FirstRun';
import { Graph } from '../screens/Graph';
import { Library } from '../screens/Library';
import { Settings, type SettingsSection } from '../screens/Settings';
import { RenderDetail } from '../screens/RenderDetail';
import { Renders } from '../screens/Renders';
import { agoWord } from '../screens/Renders/facts';
import { takeTitle } from '../screens/Compose/facts';
import { fleetWord, isActive, isLtxCard, recordedFamily, useComposerStore, useNoticesStore, useReadinessStore, useRenderStore, useSessionStore, type View } from '../state';
import { useStudioBoot } from './boot';
import { draftHasWork, startNewRender } from '../state/new-render';
import { useNow } from './clock';
import { selectedHost, fleetHosts, fleetState, fleetSummary, isH3, MODEL_ABBR, MODEL_DISPLAY_NAME, modelWord, soleHost, unreadyWord } from './fleet';

const TABS = [
  { label: 'Compose', value: 'compose' },
  { label: 'Renders', value: 'renders' },
  { label: 'Library', value: 'library' },
  { label: 'Settings', value: 'settings' },
] as const;

type Tab = (typeof TABS)[number]['value'];

/** What a take's breadcrumb says it returns to. */
const RETURN_LABELS: Record<View, string> = {
  compose: 'Compose',
  graph: 'Graph',
  renders: 'Renders',
  library: 'Library',
  settings: 'Settings',
  detail: 'Renders',
};

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[6]};
  position: relative;
`;

// Under the top bar on the right, so a notice never covers the Plan and
// Render controls that sit at the foot of Simple and the Graph.
const Rail = styled.div`
  position: fixed;
  right: 28px;
  top: calc(${({ theme }) => theme.layout.topbar} + 12px);
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[3]};
  width: 360px;
`;

const Pop = styled.div`
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  z-index: 4;
`;

const words: Record<ReturnType<typeof fleetWord>, string> = {
  rendering: 'Rendering',
  ready: 'Fleet ready',
  'not-ready': 'Fleet not ready',
  unreachable: 'Skulk API unreachable',
  checking: 'Checking the fleet',
};

/** The page: the bar, the fleet in it, and the screen the session names. */
export const Shell = () => {
  useStudioBoot();
  const view = useSessionStore((state) => state.view);
  const draftVersion = useSessionStore((state) => state.draftVersion);
  const showView = useSessionStore((state) => state.showView);
  const chooseWorkspace = useSessionStore((state) => state.chooseWorkspace);
  const returnView = useSessionStore((state) => state.returnView);
  const draft = useComposerStore((state) => state.prompt);
  const setDraft = useComposerStore((state) => state.setPrompt);
  // Writing on the welcome hands the text to the compose screen mid-sentence,
  // so that screen takes the focus with it, once.
  const [handedOver, setHandedOver] = useState(false);
  // A welcome chip leaves the welcome for compose with the picker open on
  // its role, though nothing is written yet; the welcome stays left for that
  // draft, and a new render may show it again.
  const [attachRole, setAttachRole] = useState<Reference['role'] | undefined>(undefined);
  const [welcomeLeftOn, setWelcomeLeftOn] = useState<number | null>(null);
  const report = useReadinessStore((state) => state.report);
  const selectedModel = useComposerStore((state) => state.model);
  const reviewedPlan = useComposerStore((state) => state.plan);
  const controlsModel = reviewedPlan?.model ?? selectedModel;
  const refreshReadiness = useReadinessStore((state) => state.refresh);
  useEffect(() => {
    void refreshReadiness(controlsModel);
  }, [controlsModel, refreshReadiness]);
  const selectedEngine = report?.engines?.find((engine) => engine.model === (selectedModel ?? report.default_model));
  const selectedIdForModel = selectedModel ?? report?.default_model;
  const modelName = selectedEngine?.display_name ?? (selectedIdForModel == null || isH3(selectedIdForModel) ? MODEL_DISPLAY_NAME : selectedIdForModel);
  const unreachable = useReadinessStore((state) => state.unreachable);
  const activeRenders = useRenderStore((state) => state.rows.filter(isActive).length);
  const queuedRenders = useRenderStore((state) => state.rows.filter((row) => row.state === 'queued').length);
  const renderCount = useRenderStore((state) => state.rows.length);
  const listed = useRenderStore((state) => state.listedAt !== null);
  const selectedId = useSessionStore((state) => state.selectedRenderId);
  const selected = useRenderStore((state) => state.rows.find((row) => row.operation_id === selectedId));
  // The foot names the license of what is on screen: the take's own card on
  // its page, the draft's elsewhere. A license belongs to the model family
  // rather than to one card of it: every LTX-2.5 card carries the same one.
  // A take recorded before cards were (null) ran on the default of its day,
  // which today's default does not name.
  const takeCard = view === 'detail' && selected !== undefined ? (selected.input?.model ?? null) : undefined;
  const footerModel = takeCard === undefined ? selectedIdForModel : takeCard;
  // Its family still comes from what it recorded, as the model chip reads it;
  // a take that could have run on either names LTX's license beside H3's,
  // which the footer always shows, and every LTX-2.5 card links the same one.
  const unrecordedFamily = takeCard === null && selected !== undefined ? recordedFamily(selected.input, selected.submitted_at, report ?? null) : undefined;
  const unrecordedLtx = takeCard === null && unrecordedFamily !== 'h3';
  const footerEngine = report?.engines?.find((engine) => (unrecordedLtx ? engine.family === 'ltx-2.5' : engine.model === footerModel));
  const licenseName = unrecordedLtx ? 'LTX-2.5' : footerModel == null || isH3(footerModel) ? MODEL_DISPLAY_NAME : isLtxCard(footerModel, report ?? null) ? 'LTX-2.5' : (footerEngine?.display_name ?? footerModel);
  const [fleetOpen, setFleetOpen] = useState(false);
  const now = useNow();
  const notices = useNoticesStore((state) => state.notices);
  const dismissNotice = useNoticesStore((state) => state.dismiss);
  const popRef = useRef<HTMLDivElement>(null);
  // The popover can be opened from the first run's fleet card as well as the
  // top bar, so Escape is heard wherever focus is, and focus moves into the
  // popover so keyboard users are where the dialog is.
  useEffect(() => {
    if (!fleetOpen) {
      return;
    }
    popRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setFleetOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [fleetOpen]);

  // Where Settings opens: Models from the model chip, License from the footer.
  // Each request counts, so asking again reopens the section even when the
  // person moved elsewhere inside Settings since.
  const [settingsRequest, setSettingsRequest] = useState<{ section: SettingsSection; count: number }>({ section: 'models', count: 0 });
  const setSettingsSection = (section: SettingsSection): void => {
    setSettingsRequest((previous) => ({ section, count: previous.count + 1 }));
  };
  // The pill answers for the card the shot renders on: the reviewed plan's,
  // which a reference can change, else the selection.
  // A reviewed plan with no host means its card is not ready, whatever the
  // lane lists show for a placement still loading.
  const planUnready = reviewedPlan !== null && reviewedPlan.model === controlsModel && reviewedPlan.render_host == null;
  const word = planUnready && !unreachable && report !== null ? 'not-ready' : fleetWord(report, unreachable, activeRenders, controlsModel);
  const host = selectedHost(report, selectedModel, reviewedPlan);
  const hosts = fleetHosts(report, unreachable);
  // The graph is a workspace of the Compose tab, not a page under it: the
  // tabs stay in reach while the shot is written as nodes.
  const detail = view === 'detail';
  const tab = view === 'graph' ? 'compose' : TABS.find((candidate) => candidate.value === view)?.value;
  const firstRun = view === 'compose' && listed && renderCount === 0 && draft === '' && welcomeLeftOn !== draftVersion;

  const bar = (
    <TopBar
      action={<NewRenderButton hasWork={draftHasWork} onStart={startNewRender} />}
      {...(detail
        ? {
            crumbs: (
              <Crumbs
                items={[
                  {
                    label: RETURN_LABELS[returnView],
                    onClick: () => {
                      showView(returnView);
                    },
                  },
                  { label: selected === undefined ? 'Take' : takeTitle(selected) },
                ]}
                badge={selected === undefined ? undefined : <MetaBadge>{`${selected.state} · ${agoWord(selected.submitted_at, now)}`}</MetaBadge>}
              />
            ),
          }
        : {
            tabs: TABS,
            ...(tab === undefined ? {} : { active: tab }),
            onTab: (value: Tab) => {
              // Compose opens on the workspace the operator last chose;
              // Settings from its tab opens on Models, as it always has.
              if (value === 'settings') setSettingsSection('models');
              showView(value);
            },
          })}
      right={
        <Right>
          {(view === 'compose' || view === 'graph') && (
            <SegmentedControl
              shape="pill"
              size="sm"
              options={[
                { label: 'Simple', value: 'compose' },
                { label: 'Graph', value: 'graph' },
              ]}
              value={view}
              onChange={(value: 'compose' | 'graph') => {
                chooseWorkspace(value);
              }}
              aria-label="View"
            />
          )}
          <ModelChip
            data-testid="model"
            // On a take's page the chip names that take's card, not the draft's.
            name={takeCard === null ? 'card not recorded' : footerModel == null ? modelName : modelWord(footerModel, report)}
            abbr={takeCard === null ? (unrecordedFamily === 'ltx' ? 'LTX' : unrecordedFamily === 'h3' ? MODEL_ABBR : undefined) : isLtxCard(footerModel ?? null, report) ? 'LTX' : MODEL_ABBR}
            meta={takeCard === null ? 'the fleet default then' : ((view === 'detail' ? selectedHost(report, footerModel ?? null, null) : host) ?? unreadyWord(footerModel ?? null, report))}
            onClick={() => {
              setSettingsSection('models');
              showView('settings');
            }}
          />
          <FleetStatus
            state={fleetState(word)}
            queued={queuedRenders}
            hosts={hosts.length}
            host={soleHost(report)}
            onClick={() => {
              setFleetOpen((open) => !open);
            }}
          />
          {fleetOpen && (
            <Pop ref={popRef} tabIndex={-1}>
              <FleetPopover hosts={hosts} />
            </Pop>
          )}
        </Right>
      }
    />
  );

  const footer = (
    <LegalFooter
      modelName={licenseName}
      onNotice={() => {
        window.open(getClient().media.notice().toString(), '_blank', 'noopener');
      }}
      onLicense={() => {
        if (footerEngine?.license_url != null) window.open(footerEngine.license_url, '_blank', 'noopener');
        else {
          // A card without a license page carries its notice in Settings.
          setSettingsSection('license');
          showView('settings');
        }
      }}
    />
  );

  const screen = (current: View) => {
    if (firstRun) {
      return (
        <FirstRun
          onPick={(text) => {
            setHandedOver(true);
            setDraft(text);
          }}
          onWrite={(text) => {
            setHandedOver(true);
            setDraft(text);
          }}
          fleetTitle={words[word]}
          fleetSummary={fleetSummary(report)}
          fleetState={word === 'rendering' ? 'rendering' : word === 'ready' ? 'ready' : 'offline'}
          onFleetDetails={() => {
            setFleetOpen(true);
          }}
          onAttach={(role) => {
            setWelcomeLeftOn(draftVersion);
            setAttachRole(role);
          }}
          renderHost={host ?? undefined}
          modelName={modelName}
          engine={selectedEngine}
        />
      );
    }
    switch (current) {
      case 'compose':
        return (
          <Compose
            key={draftVersion}
            focusPrompt={handedOver}
            pickRole={attachRole}
            onPickRoleTaken={() => {
              setAttachRole(undefined);
            }}
            onPromptFocused={() => {
              setHandedOver(false);
            }}
          />
        );
      case 'renders':
        return <Renders />;
      case 'library':
        return <Library />;
      case 'settings':
        return <Settings key={settingsRequest.count} initialSection={settingsRequest.section} />;
      case 'detail':
        return <RenderDetail />;
      case 'graph':
        return <Graph key={draftVersion} />;
    }
  };

  return (
    <AppShell glow={view !== 'graph'} bar={bar} footer={footer}>
      {screen(view)}
      {notices.length > 0 && (
        <Rail>
          {notices.map((notice) => (
            <Toast key={notice.id} tone={notice.tone} title={notice.title} body={notice.body} action={notice.action} onAction={notice.onAction} onDismiss={() => { dismissNotice(notice.id); }} />
          ))}
        </Rail>
      )}
    </AppShell>
  );
};
