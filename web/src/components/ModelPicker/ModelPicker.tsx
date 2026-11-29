import { useEffect, useRef } from 'react';
import styled from 'styled-components';
import type { ModelPickerProps } from './ModelPicker.types';

const Root = styled.div`
  width: 280px;
  max-width: 100%;
  border-radius: ${({ theme }) => theme.radius['2xl']};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Head = styled.div`
  padding: 10px 14px;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.hair};
  display: flex;
  justify-content: space-between;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  & > :first-child {
    letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
    text-transform: uppercase;
    color: ${({ theme }) => theme.color.text.muted};
  }
  & > :last-child {
    color: ${({ theme }) => theme.color.text.label};
  }
`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const Item = styled.button<{ $on: boolean }>`
  &:disabled {
    cursor: default;
    opacity: 0.55;
  }
  width: 100%;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  cursor: pointer;
  border: 0;
  border-left: 2px solid ${({ $on, theme }) => ($on ? theme.color.foxlight : 'transparent')};
  background: ${({ $on, theme }) => ($on ? theme.color.fill.live : 'transparent')};
  text-align: left;
  font-family: ${({ theme }) => theme.font.sans};
  color: inherit;
  &:hover {
    background: ${({ $on, theme }) => ($on ? theme.color.fill.live : theme.color.fill.hover)};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Facts = styled.div`
  flex: 1;
  min-width: 0;
`;

const Name = styled.div<{ $on: boolean }>`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ $on, theme }) => ($on ? theme.color.text.heading : theme.color.text.body)};
`;

const Variant = styled.span<{ $on: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  font-weight: ${({ theme }) => theme.font.weight.regular};
  text-transform: uppercase;
  color: ${({ $on, theme }) => ($on ? theme.color.foxlight : theme.color.text.muted)};
  margin-left: ${({ theme }) => theme.space[2]};
`;

const Desc = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
  margin-top: 2px;
`;

const Right = styled.span<{ $tone: 'place' | 'on' | 'quiet' }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  text-transform: uppercase;
  color: ${({ $tone, theme }) =>
    $tone === 'place' ? theme.color.foxlight : $tone === 'on' ? theme.color.starlight : theme.color.text.label};
`;

/**
 * Model list with placement state per host: resident, place (amber), fetch,
 * or no host fits. Plain buttons in a list: Tab moves between models and
 * Enter picks, which is what the markup promises.
 */
export const ModelPicker = ({ models, value, onPick, shortcut = '⌘K', autoFocus = false, 'data-testid': testId }: ModelPickerProps) => {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) {
      root.current?.focus();
    }
  }, [autoFocus]);
  return (
  <Root role="dialog" aria-label="Choose model" tabIndex={-1} ref={root} data-testid={testId}>
    <Head>
      <span>Choose model</span>
      <span>{shortcut}</span>
    </Head>
    <List aria-label="Models">
      {models.map((model) => {
        const on = model.id === value;
        // No host fits: shown for the record, never pickable.
        const unrunnable = model.action === 'none';
        return (
          <li key={model.id}>
            <Item
              type="button"
              aria-pressed={on}
              disabled={unrunnable}
              $on={on}
              onClick={() => {
                if (!unrunnable) {
                  onPick(model.id);
                }
              }}
            >
              <Facts>
                <Name $on={on}>
                  {model.name}
                  {model.variant !== undefined && <Variant $on={on}>{model.variant}</Variant>}
                </Name>
                <Desc>{model.desc}</Desc>
              </Facts>
              <Right $tone={model.action === 'place' ? 'place' : on ? 'on' : 'quiet'}>{model.right}</Right>
            </Item>
          </li>
        );
      })}
    </List>
  </Root>
);
};
