import type { Meta, StoryObj } from '@storybook/react-vite';
import styled from 'styled-components';
import { Group, Label, Mono, Sheet } from './specimens';
import { theme } from './theme';

const Sample = styled.div<{
  $size: string;
  $mono?: boolean;
  $weight?: string | undefined;
  $lh?: string | undefined;
  $maxWidth?: number | undefined;
}>`
  max-width: ${({ $maxWidth }) => ($maxWidth === undefined ? 'none' : `${String($maxWidth)}px`)};
  font-family: ${({ $mono, theme }) => ($mono ? theme.font.mono : theme.font.sans)};
  font-size: ${({ $size }) => $size};
  font-weight: ${({ $weight, theme }) => $weight ?? theme.font.weight.regular};
  line-height: ${({ $lh, theme }) => $lh ?? theme.font.lineHeight.tight};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Line = styled.div`
  display: grid;
  grid-template-columns: 140px 1fr;
  align-items: baseline;
  gap: ${({ theme }) => theme.space[7]};
  padding: ${({ theme }) => theme.space[3]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.hair};
`;

const Structured = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.prompt};
  color: ${({ theme }) => theme.color.text.body};
  padding: ${({ theme }) => theme.space[6]} ${({ theme }) => theme.space[7]};
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  max-width: 640px;
  & > b {
    font-weight: ${({ theme }) => theme.font.weight.regular};
    color: ${({ theme }) => theme.color.starlight};
  }
`;

const f = theme.font;

const meta = {
  title: 'Foundations/Type',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const Sans: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Instrument Sans · UI">
        {Object.entries(f.size).map(([name, size]) => (
          <Line key={name}>
            <Mono>
              {name} · {size}
            </Mono>
            <Sample $size={size} $weight={name === 'heading' || name === 'display' ? f.weight.semibold : undefined}>
              Compose a shot, plan it against the fleet, render on a host.
            </Sample>
          </Line>
        ))}
      </Group>
      <Group title="Weights 400 / 600 / 700">
        <Line>
          <Mono>regular</Mono>
          <Sample $size={f.size.bodyLg}>Every machine you own, thinking as one.</Sample>
        </Line>
        <Line>
          <Mono>semibold</Mono>
          <Sample $size={f.size.bodyLg} $weight={f.weight.semibold}>
            Every machine you own, thinking as one.
          </Sample>
        </Line>
        <Line>
          <Mono>bold</Mono>
          <Sample $size={f.size.bodyLg} $weight={f.weight.bold}>
            Every machine you own, thinking as one.
          </Sample>
        </Line>
      </Group>
    </Sheet>
  ),
};

export const MonoScale: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="JetBrains Mono · machine values">
        {Object.entries(f.monoSize).map(([name, size]) => (
          <Line key={name}>
            <Mono>
              {name} · {size}
            </Mono>
            <Sample $size={size} $mono>
              t2va · 4 s · 16:9 · 4 steps · seed 7
            </Sample>
          </Line>
        ))}
      </Group>
      <Group title="Section label · 10px, uppercase, .16em">
        <Label>SHOT 01 · UNTITLED</Label>
      </Group>
    </Sheet>
  ),
};

export const StructuredPrompt: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Model-structured text · mono 12.5 / 1.6">
        <Structured>
          <b>integrated_multimodal_description:</b> [Shot 1] Live-action, cinematic, a medium-wide
          shot captures a red fox trotting across a snow-covered meadow at dawn.
          <br />
          <b>overall_soundscape:</b> A gentle wind rustles through dry grass…
        </Structured>
      </Group>
      <Group title="Prompt surface · sans 15 / 1.6, reading size, never display">
        <Sample $size={f.size.prompt} $lh={f.lineHeight.prompt} $maxWidth={640}>
          A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.
        </Sample>
      </Group>
    </Sheet>
  ),
};
