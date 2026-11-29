import type { Meta, StoryObj } from '@storybook/react-vite';
import styled, { css } from 'styled-components';
import { flow, liveDot, motionTiming, sweep } from './motion';
import { Group, Mono, Row, Sheet } from './specimens';
import { theme } from './theme';

const Card = styled.div<{ $shadow: string }>`
  width: 150px;
  height: 84px;
  border-radius: ${({ theme }) => theme.radius.card};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  box-shadow: ${({ $shadow }) => $shadow};
  display: grid;
  place-items: center;
`;

const control = css`
  padding: ${({ theme }) => theme.space[4]} ${({ theme }) => theme.space[7]};
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.body};
  background: transparent;
`;

const State = styled.div<{ $state: 'default' | 'hover' | 'press' | 'focus' | 'disabled' }>`
  ${control}
  ${({ $state, theme }) => {
    switch ($state) {
      case 'hover':
        return css`
          border-color: ${theme.color.line.strong};
          background: ${theme.color.fill.hover};
        `;
      case 'press':
        return css`
          border-color: ${theme.color.line.strong};
          background: ${theme.color.fill.press};
          transform: scale(0.98);
        `;
      case 'focus':
        return css`
          border-color: ${theme.color.line.strong};
          box-shadow: ${theme.ring.focus};
        `;
      case 'disabled':
        return css`
          border-color: transparent;
          background: ${theme.color.fill.hover};
          color: ${theme.color.text5};
        `;
      default:
        return null;
    }
  }}
`;

const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ theme }) => theme.color.foxlight};
  animation: ${liveDot} ${motionTiming.liveDot} ${({ theme }) => theme.motion.ease} infinite;
`;

const Track = styled.div`
  position: relative;
  width: 240px;
  height: 6px;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.fill.hover};
  overflow: hidden;
  &::after {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 30%;
    background: ${({ theme }) => theme.color.gradient.progress};
    animation: ${sweep} ${motionTiming.sweep} linear infinite;
  }
`;

const Wire = styled.svg`
  width: 240px;
  height: 40px;
  & path {
    fill: none;
    stroke: ${({ theme }) => theme.color.port.prompt};
    stroke-width: 2;
    stroke-dasharray: 8 6;
    animation: ${flow} ${motionTiming.flow} linear infinite;
  }
`;

const meta = {
  title: 'Foundations/Effects',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const Shadows: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Soft black drop only; amber glow on the primary button and running ring">
        <Row $gap={28}>
          {Object.entries(theme.shadow).map(([name, value]) => (
            <Card key={name} $shadow={value}>
              <Mono>{name}</Mono>
            </Card>
          ))}
          {Object.entries(theme.ring).map(([name, value]) => (
            <Card key={name} $shadow={value}>
              <Mono>ring · {name}</Mono>
            </Card>
          ))}
        </Row>
      </Group>
    </Sheet>
  ),
};

export const States: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="hover: line +1 step · press: fill, scale .98 · focus: ring">
        <Row>
          {(['default', 'hover', 'press', 'focus', 'disabled'] as const).map((state) => (
            <State key={state} $state={state}>
              {state}
            </State>
          ))}
        </Row>
      </Group>
    </Sheet>
  ),
};

export const Motion: StoryObj = {
  render: () => (
    <Sheet>
      <Group title={`live dot ${motionTiming.liveDot} · sweep ${motionTiming.sweep} · flow ${motionTiming.flow} · no bounces`}>
        <Row $gap={32}>
          <Row>
            <Dot />
            <Mono>running</Mono>
          </Row>
          <Track />
          <Wire viewBox="0 0 240 40">
            <path d="M4 20 C 80 20, 160 20, 236 20" />
          </Wire>
        </Row>
        <Row $top={12}>
          <Mono>ease {theme.motion.ease}</Mono>
          <Mono>fast {theme.motion.fast}</Mono>
          <Mono>base {theme.motion.base}</Mono>
          <Mono>slow {theme.motion.slow}</Mono>
        </Row>
      </Group>
    </Sheet>
  ),
};
