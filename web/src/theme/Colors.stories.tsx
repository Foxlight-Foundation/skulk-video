import type { Meta, StoryObj } from '@storybook/react-vite';
import styled from 'styled-components';
import { Group, Mono, Row, Sheet } from './specimens';
import { theme } from './theme';

const Swatch = styled.div<{ $fill: string; $border?: string }>`
  width: 132px;
  padding: ${({ theme }) => theme.space[3]};
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  background: ${({ theme }) => theme.color.surface.card};
  display: grid;
  gap: ${({ theme }) => theme.space[2]};
  & > i {
    display: block;
    height: 44px;
    border-radius: ${({ theme }) => theme.radius.md};
    background: ${({ $fill }) => $fill};
    border: 1px solid ${({ $border, theme }) => $border ?? theme.color.line.hair};
  }
  & > b {
    font-weight: ${({ theme }) => theme.font.weight.semibold};
    font-size: ${({ theme }) => theme.font.size.bodySm};
    color: ${({ theme }) => theme.color.text.heading};
  }
`;

const swatches = (entries: Record<string, string>) =>
  Object.entries(entries).map(([name, value]) => (
    <Swatch key={name} $fill={value}>
      <i />
      <b>{name}</b>
      <Mono>{value}</Mono>
    </Swatch>
  ));

const c = theme.color;

const meta = {
  title: 'Foundations/Colors',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const Surfaces: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Night base">
        <Row>
          {swatches({
            void: c.void,
            'ridge 1 · card': c.ridge1,
            'ridge 2 · raised': c.ridge2,
            'ridge 3 · selected': c.ridge3,
            'ridge 4 · deep': c.ridge4,
          })}
        </Row>
      </Group>
      <Group title="Semantic surfaces">
        <Row>{swatches(c.surface)}</Row>
      </Group>
    </Sheet>
  ),
};

export const Accents: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Foxlight · the one live colour">
        <Row>
          {swatches({
            foxlight: c.foxlight,
            'foxlight hot': c.foxlightHot,
            'foxlight deep': c.foxlightDeep,
            ember: c.ember,
            'on foxlight': c.onFoxlight,
          })}
        </Row>
      </Group>
      <Group title="Starlight · media, info, success">
        <Row>
          {swatches({ starlight: c.starlight, 'starlight deep': c.starlightDeep, snow: c.snow })}
        </Row>
      </Group>
      <Group title="Danger · cancel and failure only">
        <Row>{swatches({ danger: c.danger })}</Row>
      </Group>
      <Group title="Gradients">
        <Row>{swatches(c.gradient)}</Row>
      </Group>
    </Sheet>
  ),
};

export const Text: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Text scale">
        <Row>
          {swatches({ 'text 1': c.text1, 'text 2': c.text2, 'text 3': c.text3, 'text 4': c.text4, 'text 5': c.text5 })}
        </Row>
      </Group>
      <Group title="Roles">
        <Row>{swatches(c.text)}</Row>
      </Group>
    </Sheet>
  ),
};

export const LinesAndFills: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Lines · starlight alpha, never grey">
        <Row>{swatches(c.line)}</Row>
      </Group>
      <Group title="Fills">
        <Row>{swatches(c.fill)}</Row>
      </Group>
    </Sheet>
  ),
};

export const Status: StoryObj = {
  render: () => (
    <Sheet>
      <Group title="Operation status">
        <Row>{swatches(c.status)}</Row>
      </Group>
      <Group title="Node port types">
        <Row>{swatches(c.port)}</Row>
      </Group>
    </Sheet>
  ),
};
