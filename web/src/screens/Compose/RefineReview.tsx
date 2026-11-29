import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DiffSection, Ins } from '../../components/DiffSection';
import { ProgressBar } from '../../components/ProgressBar';
import { SectionLabel } from '../../components/SectionLabel';
import { Stack } from '../../components/Stack';
import { type PromptSection, promptSections, useRefinerStore, wordDiff } from '../../state';
import type { RefineReviewProps } from './RefineReview.types';

const Line = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Del = styled.s`
  color: ${({ theme }) => theme.color.text5};
`;

const Body = styled.div`
  white-space: pre-wrap;
`;

const Actions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[3]};
  flex-wrap: wrap;
`;

const Warning = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.foxlight};
`;

type Decision = 'pending' | 'accepted' | 'kept';

const marked = (mine: string, theirs: string) => {
  const runs = wordDiff(mine, theirs);
  if (runs === null) {
    return theirs;
  }
  return runs.map((run, index) =>
    run.kind === 'same' ? <span key={index}>{run.text}</span> : run.kind === 'ins' ? <Ins key={index}>{run.text}</Ins> : <Del key={index}>{run.text}</Del>,
  );
};

/**
 * The guide's rewrite beside mine, section by section: accept a section,
 * keep mine, then use what was chosen; or take the whole rewrite at once.
 */
/** A keyed section of mine the guide's reply lacks. */
type DroppedSection = { key: string; text: string; dropped: true };

export const RefineReview = ({ onUse, onDismiss, 'data-testid': testId }: RefineReviewProps) => {
  const status = useRefinerStore((state) => state.status);
  const refined = useRefinerStore((state) => state.refined);
  const mine = useRefinerStore((state) => state.mine);
  const error = useRefinerStore((state) => state.error);
  const cancel = useRefinerStore((state) => state.cancel);
  const dismiss = useRefinerStore((state) => state.dismiss);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [showChanges, setShowChanges] = useState(true);

  const guide = useMemo(() => (refined === null ? [] : promptSections(refined)), [refined]);
  const ours = useMemo(() => new Map(promptSections(mine).map((section) => [section.key ?? '', section.text])), [mine]);
  // A keyed section mine has and the guide's reply lacks is a decision too:
  // kept unless the guide's omission is accepted. An unstructured original
  // is not one: the guide rewrote it into sections.
  const theirs = useMemo(() => {
    // A section the guide left out keeps its place: right after the last of
    // my sections the guide did keep, so the required order survives Keep it.
    const merged: (PromptSection | DroppedSection)[] = [...guide];
    let anchor = -1;
    for (const [key, text] of ours) {
      if (key === '') {
        continue;
      }
      const at = merged.findIndex((section) => (section.key ?? '') === key);
      if (at >= 0) {
        anchor = at;
        continue;
      }
      anchor += 1;
      merged.splice(anchor, 0, { key, text, dropped: true });
    }
    return merged;
  }, [guide, ours]);

  if (status === null && error === null) {
    return null;
  }
  const running = status !== null && (status.state === 'queued' || status.state === 'running');
  const result = status?.result ?? null;
  const decided = theirs.every((section) => (decisions[section.key ?? ''] ?? 'pending') !== 'pending');

  // A kept section is mine where mine has it; a section the guide added
  // and I kept mine on is dropped. Nothing left means the original prompt.
  const compose = (): string => {
    const lines = theirs.flatMap((section) => {
      const key = section.key ?? '';
      const line = (text: string) => (section.key === null ? text : `${section.key}: ${text}`);
      if ('dropped' in section) {
        // The guide left this section out: accepted means it goes, else it stays.
        return decisions[key] === 'accepted' ? [] : [line(section.text)];
      }
      if (decisions[key] === 'kept') {
        const original = ours.get(key);
        return original === undefined ? [] : [line(original)];
      }
      return [line(section.text)];
    });
    return lines.length === 0 ? mine : lines.join('\n');
  };

  return (
    <Card radius="card" padding="18px 22px" live={running} {...(testId === undefined ? {} : { 'data-testid': testId })}>
      <Stack gap={6}>
        <SectionLabel right={running ? 'rewriting' : undefined}>Refine with guides</SectionLabel>
        {running && <ProgressBar indeterminate height={3} aria-label="Refining" />}
        {error !== null && <Warning>{error}</Warning>}
        {result !== null && !running && (
          <Line>
            {result.model} · {result.guide} guide · {result.mode}
            {(result.labels ?? []).length > 0 ? ` · ${(result.labels ?? []).map((label) => label.label).join(', ')}` : ''}
          </Line>
        )}
        {status !== null && !running && status.state !== 'succeeded' && <Warning>{status.error ?? status.state}</Warning>}
        {refined !== null && (
          <Stack gap={4}>
            {theirs.map((section) => {
              const key = section.key ?? '';
              const decision = decisions[key] ?? 'pending';
              const before = ours.get(key) ?? '';
              const dropped = 'dropped' in section;
              return (
                <DiffSection
                  key={key}
                  name={section.key ?? 'prompt'}
                  state={decision === 'accepted' ? 'accepted' : dropped ? 'flagged' : 'pending'}
                  note={dropped ? 'the guide left this section out' : undefined}
                  onAccept={
                    decision === 'pending'
                      ? () => {
                          setDecisions({ ...decisions, [key]: 'accepted' });
                        }
                      : undefined
                  }
                  onKeep={
                    decision === 'pending'
                      ? () => {
                          setDecisions({ ...decisions, [key]: 'kept' });
                        }
                      : undefined
                  }
                  onDrop={
                    dropped && decision === 'pending'
                      ? () => {
                          setDecisions({ ...decisions, [key]: 'accepted' });
                        }
                      : undefined
                  }
                >
                  <Body>{dropped ? section.text : decision === 'kept' ? (ours.has(key) ? before : <Del>{section.text}</Del>) : showChanges ? marked(before, section.text) : section.text}</Body>
                </DiffSection>
              );
            })}
            {(result?.warnings ?? []).map((warning) => (
              <Warning key={warning}>{warning}</Warning>
            ))}
          </Stack>
        )}
        <Actions>
          {running && (
            <Button variant="ghost" onClick={() => void cancel()}>
              Cancel
            </Button>
          )}
          {refined !== null && (
            <>
              <Button
                variant="primary"
                onClick={() => {
                  onUse(refined);
                  dismiss();
                }}
              >
                Use refined prompt
              </Button>
              <Button
                variant="secondary"
                disabled={!decided}
                onClick={() => {
                  onUse(compose());
                  dismiss();
                }}
              >
                Use my choices
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowChanges((shown) => !shown);
                }}
              >
                {showChanges ? 'Hide changes' : 'Show changes'}
              </Button>
            </>
          )}
          {!running && (
            <Button
              variant="ghost"
              onClick={() => {
                dismiss();
                onDismiss?.();
              }}
            >
              Keep mine
            </Button>
          )}
        </Actions>
      </Stack>
    </Card>
  );
};
