import styled from 'styled-components';
import { SectionLabel } from '../SectionLabel';
import type { PromptReadoutProps } from './PromptReadout.types';

const Root = styled.section`
  border-radius: ${({ theme }) => theme.radius.card};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  padding: 18px 22px;
`;

const Body = styled.dl`
  margin: 12px 0 0;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.prompt};
  color: ${({ theme }) => theme.color.text.body};
`;

const Section = styled.div`
  & + & {
    margin-top: 8px;
  }
`;

const Key = styled.dt`
  display: inline;
  color: ${({ theme }) => theme.color.starlight};
  &::after {
    content: ': ';
  }
`;

const Text = styled.dd`
  display: inline;
  margin: 0;
  font-family: ${({ theme }) => theme.font.mono};
  overflow-wrap: anywhere;
`;

const Copy = styled.button`
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  text-transform: uppercase;
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

/** The prompt exactly as rendered, keys in starlight, one action: copy. */
export const PromptReadout = ({ sections, onCopy, title = 'Prompt as rendered', 'data-testid': testId }: PromptReadoutProps) => (
  <Root data-testid={testId} aria-label={title}>
    <SectionLabel
      right={
        onCopy !== undefined ? (
          <Copy type="button" onClick={onCopy}>
            Copy
          </Copy>
        ) : undefined
      }
    >
      {title}
    </SectionLabel>
    <Body>
      {sections.map((section) => (
        <Section key={section.key}>
          <Key>{section.key}</Key>
          <Text>{section.text}</Text>
        </Section>
      ))}
    </Body>
  </Root>
);
