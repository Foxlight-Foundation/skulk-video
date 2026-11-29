import styled from 'styled-components';
import { ControlSettings } from '../ControlSettings';
import { EditorRow } from '../EditorRow';
import type { RegionEditorProps } from './RegionEditor.types';

const Root = styled.div`
  display: flex;
  flex-direction: column;
`;

const Line = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
`;

const Mask = styled.img`
  width: 96px;
  flex-shrink: 0;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.void};
  box-shadow: inset 0 0 0 1px ${({ theme }) => theme.color.line.card};
`;

const Words = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[1]};
  min-width: 0;
`;

const Source = styled.span`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: ${({ theme }) => theme.color.text.heading};
`;

const Hint = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  color: ${({ theme }) => theme.color.text.label};
`;

const Stop = styled.button`
  align-self: flex-start;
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

/**
 * A painted region of a take, rendered again. The mask's white is what the
 * engine regenerates from the prompt; the take itself stands behind it, so
 * everything outside the region keeps to the take. The ControlNet's
 * strength and window start at the card's defaults.
 */
export const RegionEditor = ({ mask, source, onStop, shared, ...settings }: RegionEditorProps) => (
  <Root>
    <EditorRow label="Region">
      <Line>
        {mask !== null && <Mask src={mask.toString()} alt="The painted region, white on black" />}
        <Words>
          <Source>{source}</Source>
          <Hint>The white area is rendered again from the prompt; the rest keeps to the take.</Hint>
        </Words>
      </Line>
      <Stop type="button" onClick={onStop}>
        Stop regenerating
      </Stop>
    </EditorRow>
    <ControlSettings
      noun="Region"
      {...settings}
      strengthHint={
        shared
          ? 'How hard the ControlNet steers, by the region and the followed clip alike; lower loosens it.'
          : 'How hard the render holds to the take around the region; lower loosens it.'
      }
      windowHint="Which part of the render keeps to the take, from 0 (the first step) to 1 (the last)."
    />
  </Root>
);
