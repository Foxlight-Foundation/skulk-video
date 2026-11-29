import { useState } from 'react';
import styled from 'styled-components';
import { getClient } from '../../api/instance';
import { useNow } from '../../app/clock';
import type { RenderRequest, RenderResult, Status } from '../../api';
import { AddTile } from '../../components/AddTile';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { MetaBadge } from '../../components/MetaBadge';
import { PageHeader } from '../../components/PageHeader';
import { RenderCard } from '../../components/RenderCard';
import { SectionLabel } from '../../components/SectionLabel';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Stack } from '../../components/Stack';
import { cancelRemaining, grouped, isActive, rerunSweep, tell, useEstimatesStore, useRenderStore, useSessionStore, warn, type BatchGroup, type SingleRow } from '../../state';
import { remainingWord, takeFailure, takeStatus, takeTitle, thumbOf } from '../Compose/facts';
import { dayLabel, filtered, fleetMinutes, memberCounts, seedRange, type Filter } from './facts';
import { draftHasWork, startNewRender } from '../../state/new-render';
import { useNewRenderConfirm } from '../../components/NewRenderButton';

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Succeeded', value: 'succeeded' },
  { label: 'Failed', value: 'failed' },
  { label: 'Running', value: 'running' },
] as const;

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[10]};
  /* Room at the foot for the fixed licence line, which sat over the last row. */
  padding: 24px 28px 64px;
`;

/*
 * As many cells as fit, all the same shape, none stretched to its row: a
 * fixed column count left a square take in a tall card with dead space under
 * it and the add cell ballooning to fill a row, and a stretched card grows
 * past its own caption.
 */
/* The tile stays a grid cell; the wrapper only takes its key and focus events. */
const TileConfirm = styled.span`
  display: contents;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
  gap: ${({ theme }) => theme.space[5]};
  align-items: start;
`;

const Right = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
`;

type Row = Status<RenderRequest, RenderResult>;



/** Every take, grouped: a sweep as one group, single takes by day. */
export const Renders = () => {
  const confirm = useNewRenderConfirm(draftHasWork, startNewRender);
  const rows = useRenderStore((state) => state.rows);
  const listedAt = useRenderStore((state) => state.listedAt);
  const pruned = useRenderStore((state) => state.pruned);
  const kept = useRenderStore((state) => state.kept);
  const listError = useRenderStore((state) => state.error);
  const refreshRenders = useRenderStore((state) => state.refresh);
  const estimates = useEstimatesStore((state) => state.estimates);
  const remove = useRenderStore((state) => state.remove);
  // A finished take can go; one still running is cancelled, not deleted.
  const deletion = (row: Row) =>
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
  const partialBatch = useRenderStore((state) => state.partialBatch);
  const settled = useRenderStore((state) => state.settled);
  const openRender = useSessionStore((state) => state.openRender);
  const [filter, setFilter] = useState<Filter>('all');
  // A sweep whose cancel or rerun is in flight: its actions wait for it.
  const [busy, setBusy] = useState<string | null>(null);
  const client = getClient();
  const now = useNow();

  // Groups come from every row, so a sweep stays a sweep whatever the filter
  // leaves of it; the filter then decides which members are shown.
  const shown = new Set(filtered(rows, filter).map((row) => row.operation_id));
  const groups = grouped(rows).flatMap((group): (BatchGroup | SingleRow)[] => {
    if (group.kind === 'single') {
      return shown.has(group.row.operation_id) ? [group] : [];
    }
    const members = group.members.filter((member) => shown.has(member.operation_id));
    return members.length === 0 ? [] : [{ ...group, members }];
  });
  // A rerun takes the whole sweep, whatever the filter shows of it.
  const wholeSweep = (batch: string) => rows.filter((row) => row.input?.batch === batch);
  const batches = groups.filter((group): group is BatchGroup => group.kind === 'batch').length;

  const tile = (row: Row) => (
    <RenderCard
      key={row.operation_id}
      size="sm"
      title={`${takeTitle(row)}${row.result === undefined || row.result === null ? '' : ` · ${row.result.seconds.toFixed(1)} s`}`}
      status={takeStatus(row, pruned)}
      kept={kept.has(row.operation_id)}
      stage={row.stage ?? undefined}
      pct={row.progress === undefined || row.progress === null ? undefined : row.progress * 100}
      eta={remainingWord(row, estimates[row.operation_id], now)}
      failure={takeFailure(row, pruned)}
      thumbnail={thumbOf(row, client.media, pruned)}
      aspect={row.result === undefined || row.result === null ? '16:9' : { width: row.result.width, height: row.result.height }}
      onOpen={() => {
        openRender(row.operation_id);
      }}
      onDelete={deletion(row)}
    />
  );

  // Single takes gather by the day they were started; sweeps stay whole.
  const sections: { key: string; label: string; rows: Row[]; batch: BatchGroup | null }[] = [];
  for (const group of groups) {
    if (group.kind === 'batch') {
      sections.push({ key: `batch:${group.batch}`, label: `Sweep · ${String(group.members.length)} takes`, rows: group.members, batch: group });
      continue;
    }
    const label = dayLabel(group.row.submitted_at, now);
    const last = sections[sections.length - 1];
    if (last !== undefined && last.batch === null && last.label === label) {
      last.rows.push(group.row);
    } else {
      sections.push({ key: `day:${label}:${String(sections.length)}`, label, rows: [group.row], batch: null });
    }
  }

  return (
    <Body>
      <PageHeader
        title="Renders"
        meta={`${String(rows.length)} takes · ${String(batches)} sweeps · ${String(fleetMinutes(rows))} min on fleet`}
        actions={<SegmentedControl options={FILTERS} value={filter} onChange={setFilter} shape="rounded" aria-label="Show" />}
      />
      {sections.length === 0 &&
        (listedAt === null ? (
          // Before the first listing the renders are unknown, not absent.
          listError === null ? (
            <EmptyState dashed title="Reading the renders" />
          ) : (
            <EmptyState title="The renders could not be read" body={listError} action="Try again" onAction={() => { void refreshRenders(); }} />
          )
        ) : (
          <EmptyState dashed title={rows.length === 0 ? 'Nothing rendered yet' : 'Nothing matches'} body={rows.length === 0 ? 'Your first take lands here.' : 'Try another filter.'} />
        ))}
      {sections.map((section, index) => (
        <Stack key={section.key} gap={5}>
          <SectionLabel
            right={
              section.batch === null ? (
                `${String(section.rows.length)} takes`
              ) : (
                <Right>
                  {section.batch.batch === partialBatch && <MetaBadge>partial</MetaBadge>}
                  <span>
                    {seedRange(section.batch.members)} · {memberCounts(section.batch.members)}
                  </span>
                  {wholeSweep(section.batch.batch).some(isActive) && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={section.batch.batch === partialBatch || !settled || busy !== null}
                      onClick={() => {
                        if (section.batch === null) {
                          return;
                        }
                        setBusy(section.batch.batch);
                        cancelRemaining(wholeSweep(section.batch.batch))
                          .then((outcome) => {
                            tell(`cancelled ${String(outcome.cancelled)}${outcome.unresolved > 0 ? ` · ${String(outcome.unresolved)} unresolved` : ''}`);
                          })
                          .catch((error: unknown) => {
                            warn(error instanceof Error ? error.message : 'a cancel was refused');
                          })
                          .finally(() => {
                            setBusy(null);
                          });
                      }}
                    >
                      Cancel remaining
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={section.batch.batch === partialBatch || !settled || busy !== null}
                    onClick={() => {
                      if (section.batch === null) {
                        return;
                      }
                      setBusy(section.batch.batch);
                      void rerunSweep(wholeSweep(section.batch.batch))
                        .then((outcome) => {
                          if (outcome.error !== null) {
                            warn(outcome.error);
                          } else {
                            tell(`queued ${String(outcome.started.length)} takes`);
                          }
                        })
                        .finally(() => {
                          setBusy(null);
                        });
                    }}
                  >
                    Render sweep again
                  </Button>
                </Right>
              )
            }
          >
            {section.label}
          </SectionLabel>
          <Grid>
            {section.rows.map(tile)}
            {index === 0 && (
              <TileConfirm onKeyDown={confirm.onKeyDown} onBlur={confirm.onBlur}>
                <AddTile
                  aspect="4:3"
                  captioned
                  label={confirm.armed ? 'Discard draft? Press again' : '+ New render'}
                  onClick={confirm.press}
                />
              </TileConfirm>
            )}
          </Grid>
        </Stack>
      ))}
    </Body>
  );
};
