import type { Meta, StoryObj } from '@storybook/react-vite';
import styled from 'styled-components';
import { Corner as CornerLabel } from '../stories/helpers';
import { Group, Mono, Row, Sheet } from './specimens';
import { theme } from './theme';

const Bar = styled.div<{ $w: string }>`
  height: 10px;
  width: ${({ $w }) => $w};
  background: ${({ theme }) => theme.color.starlight};
  border-radius: 2px;
`;

const Step = styled.div`
  display: grid;
  grid-template-columns: 90px 1fr;
  align-items: center;
  gap: ${({ theme }) => theme.space[7]};
  padding: ${({ theme }) => theme.space[2]} 0;
`;

const Corner = styled.div<{ $r: string }>`
  width: 72px;
  height: 56px;
  border-radius: ${({ $r }) => $r};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  display: grid;
  place-items: center;
`;

const Frame = styled.div`
  position: relative;
  height: 160px;
  max-width: 720px;
  border: 1px solid ${({ theme }) => theme.color.line.card};
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;
  & > .top {
    height: 22px;
    border-bottom: 1px solid ${({ theme }) => theme.color.line.card};
  }
  & > .main,
  & > .rail {
    position: absolute;
    top: 34px;
    bottom: 12px;
    border: 1px dashed ${({ theme }) => theme.color.line.strong};
    border-radius: ${({ theme }) => theme.radius.sm};
  }
  & > .main {
    left: 12px;
    right: 176px;
  }
  & > .rail {
    right: 12px;
    width: 150px;
  }
`;

const meta = {
  title: 'Foundations/Spacing',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const Scale: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="4px base">
        {Object.entries(theme.space).map(([step, value]) => (
          <Step key={step}>
            <Mono>
              sp-{step} · {value}
            </Mono>
            <Bar $w={value} />
          </Step>
        ))}
      </Group>
    </Sheet>
  ),
};

export const Radii: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="hero 20 · card 16 · control 12 · chip 10 · tag 6 · pill 999">
        <Row>
          {Object.entries(theme.radius).map(([name, value]) => (
            <Corner key={name} $r={value}>
              <Mono>
                {name} · {value}
              </Mono>
            </Corner>
          ))}
        </Row>
      </Group>
    </Sheet>
  ),
};

export const Layout: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="56 topbar · 28 gutters · 400 rail · 118 compose bar">
        <Frame>
          <div className="top" />
          <div className="main">
            <CornerLabel $left={8} $top={6}>compose · minmax(0,1fr)</CornerLabel>
          </div>
          <div className="rail">
            <CornerLabel $left={8} $top={6}>rail {theme.layout.rail}</CornerLabel>
          </div>
        </Frame>
        <Row $top={12}>
          {Object.entries(theme.layout).map(([name, value]) => (
            <Mono key={name}>
              {name} · {value}
            </Mono>
          ))}
        </Row>
      </Group>
    </Sheet>
  ),
};
