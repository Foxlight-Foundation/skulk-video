import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import type { NumberFieldProps } from './NumberField.types';

const Root = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
`;

const Unit = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;

const Refused = styled.span`
  flex-basis: 100%;
  font-size: ${({ theme }) => theme.font.size.caption};
  color: ${({ theme }) => theme.color.foxlight};
`;

const Field = styled.input<{ $wide: boolean }>`
  width: ${({ $wide }) => ($wide ? '128px' : '72px')};
  padding: 6px 8px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: ${({ theme }) => theme.color.surface.raised};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  color: ${({ theme }) => theme.color.text.heading};
  &::placeholder {
    color: ${({ theme }) => theme.color.text.label};
  }
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.color.line.strong};
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/**
 * A number held as the operator types it. A controlled number input that
 * snaps to the last valid value on every keystroke cannot be cleared to type
 * a new one; the text is kept until it parses, and the field returns to the
 * committed value when it loses focus with something that does not, saying
 * what it accepts rather than reverting in silence.
 */
export const NumberField = ({ value, parse, onCommit, placeholder, label, unit, range, wide = false }: NumberFieldProps) => {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [refused, setRefused] = useState(false);
  // A value changed from outside (a reset, an undo) replaces what is typed;
  // adjusted while rendering rather than in an effect, so there is no frame
  // showing the old text.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value === null ? '' : String(value));
  }
  const commit = (raw: string): void => {
    const parsed = parse(raw);
    if (parsed === undefined) {
      setText(value === null ? '' : String(value));
      setRefused(true);
    } else if (parsed !== value) {
      onCommit(parsed);
    }
  };
  return (
    <Root>
    <Field
      $wide={wide}
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      aria-label={label}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        setText(event.target.value);
        setRefused(false);
        // A value lands as it is typed, so a cost moves with it, but only
        // when the text reads back the same: committing `0.` as 0 would
        // rewrite the field under the caret and `0.8` could never be typed.
        const parsed = parse(event.target.value);
        if (parsed !== undefined && parsed !== null && parsed !== value && String(parsed) === event.target.value.trim()) {
          onCommit(parsed);
        }
      }}
      onBlur={(event) => {
        commit(event.target.value);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
          commit(event.currentTarget.value);
        }
      }}
      {...(range === undefined ? {} : { title: range })}
    />
    {unit !== undefined && <Unit aria-hidden>{unit}</Unit>}
    {refused && <Refused role="status">{range === undefined ? 'That value is not accepted; the field kept its last one.' : `Use ${range}; the field kept its last value.`}</Refused>}
    </Root>
  );
};
