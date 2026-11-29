import styled from 'styled-components';
import type { ChangeEvent } from 'react';
import type { SearchFieldProps } from './SearchField.types';

const Root = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  width: 220px;
  padding: 8px 12px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: ${({ theme }) => theme.color.surface.raised};
  cursor: text;
  &:focus-within {
    border-color: ${({ theme }) => theme.color.line.strong};
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Input = styled.input`
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 0;
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.heading};
  &::placeholder {
    color: ${({ theme }) => theme.color.text.label};
  }
  &:focus {
    outline: none;
  }
`;

const Shortcut = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text5};
`;

/** The one search box of a list screen, with its shortcut hint. */
export const SearchField = ({ value, onChange, placeholder = 'Search', shortcut, inputRef, 'aria-label': ariaLabel, 'data-testid': testId }: SearchFieldProps) => (
  <Root data-testid={testId}>
    <Input
      ref={inputRef}
      type="search"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel ?? placeholder}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        onChange(event.target.value);
      }}
    />
    {shortcut !== undefined && <Shortcut aria-hidden>{shortcut}</Shortcut>}
  </Root>
);
