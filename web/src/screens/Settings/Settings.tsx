import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { isH3, MODEL_ABBR, MODEL_DISPLAY_NAME, modelWord } from '../../app/fleet';
import { fleetHosts } from '../../app/fleet';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { FactGrid } from '../../components/FactGrid';
import { FleetPopover } from '../../components/FleetPopover';
import { NavList } from '../../components/NavList';
import { PageHeader } from '../../components/PageHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { Stack } from '../../components/Stack';
import { StatusPill } from '../../components/StatusPill';
import { useNoticeStore, useReadinessStore } from '../../state';

type Section = 'models' | 'fleet' | 'license';

const SECTIONS = [
  { label: 'Models', value: 'models' },
  { label: 'Fleet', value: 'fleet' },
  { label: 'License', value: 'license' },
] as const;

const Body = styled.div`
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 40px;
  padding: 24px 28px;
  max-width: 1040px;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[6]};
  padding: 14px 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  &:first-child {
    border-top: 0;
  }
`;

const Model = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[5]};
  min-width: 0;
`;

const Abbr = styled.span`
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.selected};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.starlight};
`;

const Name = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodyLg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.heading};
  & > span {
    margin-left: 8px;
    font-family: ${({ theme }) => theme.font.mono};
    font-size: ${({ theme }) => theme.font.monoSize.micro};
    font-weight: ${({ theme }) => theme.font.weight.regular};
    color: ${({ theme }) => theme.color.foxlight};
    text-transform: uppercase;
  }
`;

const Sub = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
  overflow-wrap: anywhere;
`;

const Notice = styled.pre`
  margin: 0;
  white-space: pre-wrap;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.prompt};
  color: ${({ theme }) => theme.color.text.body};
`;

const Reason = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.foxlight};
`;

const subtitles: Record<Section, string> = {
  models: 'Which cards the fleet holds and which one renders by default. Skulk fetches only what you place.',
  fleet: 'The hosts that can render, as the studio last observed them.',
  license: 'The notice the model carries; it ships with every copy of the studio.',
};

/** The sections Settings can open on. */
export type SettingsSection = Section;

/** Where Settings opens. */
export interface SettingsProps {
  /** The section to open on; Models when not given. */
  initialSection?: SettingsSection;
}

/**
 * Models, fleet and license: what the child observes, nothing it cannot
 * change. `initialSection` opens it where the caller sent the person, such
 * as License from the footer's license link.
 */
/** Names the catalog cards this release could not read, and what would. */
const unreadableWord = (cards: readonly string[]): string =>
  cards.length === 1
    ? `This Studio cannot read one video card in the catalog, so it offers it nowhere: ${cards[0] ?? ''}. A newer Studio may; update it from Plugins.`
    : `This Studio cannot read ${String(cards.length)} video cards in the catalog, so it offers them nowhere: ${cards.join(', ')}. A newer Studio may; update it from Plugins.`;

export const Settings = ({ initialSection = 'models' }: SettingsProps) => {
  const report = useReadinessStore((state) => state.report);
  const unreachable = useReadinessStore((state) => state.unreachable);
  const [section, setSection] = useState<Section>(initialSection);
  const notice = useNoticeStore((state) => state.text);
  const noticeError = useNoticeStore((state) => state.error);
  const loadNotice = useNoticeStore((state) => state.load);

  useEffect(() => {
    if (section === 'license') {
      void loadNotice();
    }
  }, [section, loadNotice]);

  const models = report?.video_models ?? [];
  const unreadable = report?.unreadable_models ?? [];
  const lanes = report?.lanes ?? [];
  const placedOn = (model: string): string[] => lanes.filter((lane) => lane.placed_models?.includes(model)).map((lane) => lane.node);

  return (
    <Body>
      <NavList items={SECTIONS} value={section} onChange={setSection} aria-label="Settings" />
      <Stack gap={8}>
        <PageHeader title={SECTIONS.find((item) => item.value === section)?.label ?? 'Settings'} subtitle={subtitles[section]} />
        {section === 'models' &&
          (models.length === 0 ? (
            report === null ? (
              // No answer yet, or none at all: the catalog is unknown, not empty.
              <EmptyState title={unreachable ? 'The Studio cannot reach Skulk' : 'Checking the fleet'} body={unreachable ? 'It will try again on its own; the page keeps what it last saw.' : undefined} />
            ) : (
              <EmptyState title="No video card in the catalog" body={report.reasons?.[0] ?? 'The fleet lists no card the studio can render on.'} />
            )
          ) : (
            <Card radius="card" padding="4px 22px">
              {models.map((model) => {
                const hosts = placedOn(model);
                const isDefault = model === report?.default_model;
                return (
                  <Row key={model}>
                    <Model>
                      {isH3(model) && <Abbr aria-hidden>{MODEL_ABBR}</Abbr>}
                      <div>
                        <Name>
                          {modelWord(model, report)}
                          {isDefault && <span>default</span>}
                        </Name>
                        <Sub>{model}</Sub>
                      </div>
                    </Model>
                    <StatusPill status={hosts.length > 0 ? 'resident' : 'idle'} label={hosts.length > 0 ? `resident on ${hosts.join(', ')}` : 'not placed'} />
                  </Row>
                );
              })}
            </Card>
          ))}
        {section === 'models' && unreadable.length > 0 && <Reason>{unreadableWord(unreadable)}</Reason>}
        {section === 'fleet' && (
          <Stack gap={6}>
            {unreachable && report !== null && <Reason>The Studio cannot reach Skulk right now; this is what it last saw.</Reason>}
            {report === null ? (
              <EmptyState title={unreachable ? 'The Studio cannot reach Skulk' : 'Checking the fleet'} />
            ) : lanes.length === 0 ? (
              <EmptyState title="No host advertises a video engine" body={report.reasons?.[0]} />
            ) : (
              <FleetPopover hosts={fleetHosts(report, unreachable)} />
            )}
            {(report?.reasons ?? []).map((reason) => (
              <Reason key={reason}>{reason}</Reason>
            ))}
            {report !== null && (
              <Card radius="card" padding="18px 20px">
                <Stack gap={6}>
                  <SectionLabel>Readiness</SectionLabel>
                  <FactGrid
                    size="sm"
                    items={[
                      { label: 'READY', value: report.ready ? 'yes' : 'no' },
                      { label: 'SKULK API', value: report.api_reachable ? 'reachable' : 'unreachable' },
                      { label: 'BUSY', value: report.busy === true ? 'rendering' : 'idle' },
                      { label: 'CLIP', value: report.clip_seconds ? `${String(report.clip_seconds[0])} to ${String(report.clip_seconds[1])} s` : 'card default' },
                    ]}
                  />
                </Stack>
              </Card>
            )}
          </Stack>
        )}
        {section === 'license' && (
          <Card radius="card" padding="18px 22px">
            <Stack gap={6}>
              {(report?.engines ?? []).filter((engine) => engine.family === 'ltx-2.5').map((engine) => <Stack key={engine.model} gap={3}><SectionLabel>{engine.display_name ?? engine.model} license</SectionLabel><p>{engine.license_name}</p><p>{engine.license_notice ?? 'Read the license supplied with the selected model.'}</p></Stack>)}
              <SectionLabel>{MODEL_DISPLAY_NAME} license</SectionLabel>
              {notice !== null ? <Notice>{notice}</Notice> : noticeError !== null ? <Reason>{noticeError}</Reason> : <Sub>reading the notice</Sub>}
            </Stack>
          </Card>
        )}
      </Stack>
    </Body>
  );
};
