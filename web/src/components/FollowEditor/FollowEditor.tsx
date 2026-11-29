import { useState } from 'react';
import styled from 'styled-components';
import { ControlSettings } from '../ControlSettings';
import { EditorRow } from '../EditorRow';
import { Option, Select } from '../Select';
import { SegmentedControl } from '../SegmentedControl';
import type { FollowEditorProps, FollowKind } from './FollowEditor.types';

const Root = styled.div`
  display: flex;
  flex-direction: column;
`;

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
`;

const Hint = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  color: ${({ theme }) => theme.color.text.label};
`;

const Remove = styled.button`
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  padding: 5px 10px;
  background: transparent;
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: 12px;
  color: ${({ theme }) => theme.color.text.body};
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const KINDS: Record<FollowKind, { label: string; hint: string }> = {
  pose: { label: 'Pose', hint: 'The people in the clip, as whole-body skeletons: the render moves as they do.' },
  depth: { label: 'Depth', hint: 'The scene’s depth: the render keeps its layout and camera move.' },
  edges: { label: 'Edges', hint: 'The clip’s outlines: the render keeps its shapes closely.' },
};

/**
 * What a shot takes from a clip it follows. The clip is ordinary footage: the
 * render derives the pose, depth or edges from it, as the engine's own
 * ControlNet templates do, and steers by that. Every value starts blank at
 * the card's default and says so; a cleared field goes back to it.
 */
export const FollowEditor = ({
  clip,
  choices,
  onClip,
  onRemove,
  kinds,
  kind,
  defaultKind,
  onKind,
  strength,
  defaultStrength,
  strengthBounds,
  onStrength,
  start,
  end,
  defaultWindow,
  onWindow,
}: FollowEditorProps) => {
  const [picking, setPicking] = useState(false);
  if (kinds.length === 0) {
    return (
      <Root>
        <Hint>This card derives no guide on its host, so a shot cannot follow a clip here.</Hint>
      </Root>
    );
  }
  const shown: FollowKind = kind ?? defaultKind ?? kinds[0] ?? 'pose';
  return (
    <Root>
      <EditorRow label="Clip">
        <Line>
          <Select
            inline
            aria-label="Clip to follow"
            value={clip === null ? 'choose a clip or picture' : clip.label}
            meta={clip === null ? undefined : clip.kind === 'video' ? 'clip' : 'picture'}
            open={picking}
            onToggle={() => {
              setPicking(!picking);
            }}
          >
            {choices.map((choice) => (
              <Option
                key={choice.sha256}
                selected={choice.sha256 === clip?.sha256}
                meta={choice.kind === 'video' ? 'clip' : 'picture'}
                onSelect={() => {
                  onClip(choice.sha256);
                  setPicking(false);
                }}
              >
                {choice.label}
              </Option>
            ))}
          </Select>
          {clip !== null && (
            <Remove type="button" onClick={onRemove}>
              Stop following
            </Remove>
          )}
        </Line>
        {choices.length === 0 && clip === null && <Hint>Add a clip to the library, or open a take and choose Follow this take.</Hint>}
      </EditorRow>
      <EditorRow label="Follows">
        <SegmentedControl
          options={kinds.map((value) => ({ label: KINDS[value].label, value }))}
          value={shown}
          onChange={(next: FollowKind) => {
            onKind(next === defaultKind ? null : next);
          }}
          size="sm"
          aria-label="Follows"
        />
        <Hint>{KINDS[shown].hint}</Hint>
      </EditorRow>
      <ControlSettings
        noun="Follow"
        strength={strength}
        defaultStrength={defaultStrength}
        strengthBounds={strengthBounds}
        onStrength={onStrength}
        strengthHint="How hard the render holds to the clip; lower loosens it, 0 turns it off."
        start={start}
        end={end}
        defaultWindow={defaultWindow}
        onWindow={onWindow}
        windowHint="Which part of the render follows the clip, from 0 (the first step) to 1 (the last)."
      />
    </Root>
  );
};
