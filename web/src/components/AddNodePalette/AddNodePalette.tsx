import { useRef, useState, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import { menuIndex, moveMenuFocus } from '../Menu/keys';
import type { PortType } from '../Port';
import type { AddNodePaletteProps } from './AddNodePalette.types';

const Root = styled.div`
  width: 220px;
  border-radius: ${({ theme }) => theme.radius['2xl']};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.sans};
`;

const Head = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 10px 12px 6px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const List = styled.div`
  padding: 0 4px 4px;
`;

const Item = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  text-align: left;
  color: ${({ theme }) => theme.color.text.heading};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Swatch = styled.span<{ $port: PortType | 'none' }>`
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: ${({ $port }) => ($port === 'none' ? '1px' : '50%')};
  background: ${({ $port, theme }) => ($port === 'none' ? 'transparent' : theme.color.port[$port])};
  border: 1px solid ${({ $port, theme }) => ($port === 'none' ? theme.color.text.label : 'transparent')};
`;

const Meta = styled.span`
  margin-left: auto;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/** The list of node kinds to add, each with the type of port it emits; one Tab stop, arrows between the kinds. */
export const AddNodePalette = ({ items, shortcut, onPick, 'data-testid': testId }: AddNodePaletteProps) => {
  const root = useRef<HTMLDivElement>(null);
  // The one tab stop travels with focus, whether the arrows or the pointer moved it.
  const [active, setActive] = useState(0);
  // A shorter list than the remembered index: the first kind takes the stop.
  const stop = active < items.length ? active : 0;
  return (
  <Root
    ref={root}
    role="menu"
    aria-label="Add node"
    data-testid={testId}
    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
      if (root.current !== null) {
        const index = menuIndex(moveMenuFocus(root.current, event));
        if (index !== null) {
          setActive(index);
        }
      }
    }}
  >
    <Head>
      <span>Add node</span>
      {shortcut !== undefined && <span aria-hidden>{shortcut}</span>}
    </Head>
    <List>
      {items.map((item, index) => (
        <Item
          key={item.id}
          type="button"
          role="menuitem"
          data-index={index}
          tabIndex={index === stop ? 0 : -1}
          onClick={() => {
            onPick(item.id);
          }}
          onFocus={() => {
            setActive(index);
          }}
        >
          <Swatch aria-hidden $port={item.port ?? 'none'} />
          <span>{item.label}</span>
          {item.meta !== undefined && ' '}
          {item.meta !== undefined && <Meta>{item.meta}</Meta>}
        </Item>
      ))}
    </List>
  </Root>
  );
};
