import styled from 'styled-components';
import type { OptionProps, SelectProps } from './Select.types';

const Root = styled.div`
  position: relative;
  display: inline-block;
  font-family: ${({ theme }) => theme.font.sans};
`;

const Trigger = styled.button<{ $open: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 8px 12px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ $open, theme }) => ($open ? theme.color.line.strong : theme.color.line.control)};
  background: ${({ theme }) => theme.color.surface.raised};
  color: ${({ theme }) => theme.color.text.heading};
  font-size: ${({ theme }) => theme.font.size.body};
  font-family: ${({ theme }) => theme.font.sans};
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
  white-space: nowrap;
  flex-shrink: 0;
`;

const Caret = styled.span`
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid ${({ theme }) => theme.color.text.label};
`;

const Menu = styled.div<{ $inline: boolean }>`
  position: ${({ $inline }) => ($inline ? 'static' : 'absolute')};
  left: 0;
  top: calc(100% + 6px);
  margin-top: ${({ $inline }) => ($inline ? '6px' : '0')};
  /* Wide enough that a name and its status sit on one line each, however
     narrow the trigger. */
  min-width: max(100%, 340px);
  max-width: min(520px, calc(100vw - 32px));
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  padding: 4px;
  z-index: 10;
  /* A long list (an engine's full sampler list) scrolls rather than running
     off the page; a short one never reaches the bound. */
  max-height: 320px;
  overflow-y: auto;
`;

const Item = styled.button<{ $selected: boolean }>`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: ${({ theme }) => theme.space[7]};
  width: 100%;
  padding: 8px 10px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 0;
  border-left: 2px solid ${({ $selected, theme }) => ($selected ? theme.color.foxlight : 'transparent')};
  background: ${({ $selected, theme }) => ($selected ? theme.color.fill.live : 'transparent')};
  color: ${({ $selected, theme }) => ($selected ? theme.color.text.heading : theme.color.text.body)};
  font-size: ${({ theme }) => theme.font.size.body};
  font-family: ${({ theme }) => theme.font.sans};
  text-align: left;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/**
 * Dropdown trigger and menu; the selected option carries an amber left rail.
 * The menu is a group of plain buttons: Tab moves, Enter chooses, which is
 * the keyboard behaviour the markup promises.
 */
export const Select = ({ label, value, meta, open, onToggle, inline = false, children, 'aria-label': ariaLabel, 'data-testid': testId }: SelectProps) => (
  <Root
    data-testid={testId}
    onKeyDown={(event) => {
      // Escape closes an open menu, as every menu should.
      if (event.key === 'Escape' && open) {
        event.stopPropagation();
        onToggle();
      }
    }}
  >
    <Trigger type="button" $open={open} onClick={onToggle} aria-expanded={open} aria-label={ariaLabel}>
      {/* The spaces are for the accessible name: a flex container never
          renders them, and readers get "audio generated" whatever the layout. */}
      {label !== undefined && <Label>{label}</Label>}
      {label !== undefined && ' '}
      <span>{value}</span>
      {meta !== undefined && ' '}
      {meta !== undefined && <Meta>{meta}</Meta>}
      <Caret aria-hidden />
    </Trigger>
    {open && (
      <Menu role="group" aria-label="Choices" $inline={inline}>
        {children}
      </Menu>
    )}
  </Root>
);

/** One choice in a `Select` menu. */
export const Option = ({ selected = false, meta, onSelect, children }: OptionProps) => (
  <Item type="button" aria-pressed={selected} $selected={selected} onClick={onSelect}>
    <span>{children}</span>
    {meta !== undefined && <Meta>{meta}</Meta>}
  </Item>
);
