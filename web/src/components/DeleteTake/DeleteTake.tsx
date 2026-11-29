import { useEffect, useState, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import { FiTrash2 } from 'react-icons/fi';
import { Button } from '../Button';
import type { DeleteTakeProps } from './DeleteTake.types';

/** How long an armed control stays armed with nothing pressed. */
export const ARMED_MS = 4000;

const Corner = styled.button<{ $armed: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: ${({ $armed }) => ($armed ? '0 10px' : '0')};
  width: ${({ $armed }) => ($armed ? 'auto' : '28px')};
  flex-shrink: 0;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ $armed, theme }) => ($armed ? theme.color.danger : 'rgba(255, 255, 255, 0.18)')};
  background: ${({ $armed }) => ($armed ? 'rgba(255, 92, 92, 0.16)' : 'rgba(7, 10, 20, 0.62)')};
  color: ${({ $armed, theme }) => ($armed ? theme.color.danger : 'rgba(255, 255, 255, 0.85)')};
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.caption};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  white-space: nowrap;
  cursor: pointer;
  backdrop-filter: blur(6px);
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.color.danger};
    color: ${({ theme }) => theme.color.danger};
  }
  &:disabled {
    cursor: default;
    opacity: 0.5;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
  & > svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }
`;

/*
 * The labelled form's wrapper takes the key and focus events. It is a flex
 * box so that a row which equalises its buttons by stretching them reaches
 * the button inside; a plain span would take the stretch and keep it.
 */
const Wrap = styled.span`
  display: inline-flex;
  align-items: stretch;
`;

/**
 * Delete a take, asked once: the first press arms the control and the second
 * is the confirmation. It disarms by itself after a moment, on Escape, and
 * when focus leaves, so an armed control is never found later by surprise.
 */
export const DeleteTake = ({ title, onDelete, compact = false, size = 'md', disabled = false, 'data-testid': testId }: DeleteTakeProps) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) {
      return;
    }
    const timer = setTimeout(() => {
      setArmed(false);
    }, ARMED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [armed]);

  const press = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    // The outcome is the caller's to show; the control only needs to know
    // when it is over.
    void onDelete().finally(() => {
      setBusy(false);
      setArmed(false);
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && armed) {
      event.stopPropagation();
      setArmed(false);
    }
  };

  const label = armed ? `Delete ${title} for good` : `Delete ${title}`;
  if (compact) {
    return (
      <Corner
        type="button"
        $armed={armed}
        aria-label={label}
        aria-pressed={armed}
        disabled={disabled || busy}
        onClick={press}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setArmed(false);
        }}
        data-testid={testId}
      >
        <FiTrash2 aria-hidden />
        {armed && 'Delete for good'}
      </Corner>
    );
  }
  return (
    <Wrap
      onKeyDown={onKeyDown}
      onBlur={() => {
        setArmed(false);
      }}
    >
      <Button variant="danger" size={size} aria-label={label} disabled={disabled || busy} onClick={press} {...(testId === undefined ? {} : { 'data-testid': testId })}>
        {armed ? 'Delete for good' : 'Delete'}
      </Button>
    </Wrap>
  );
};
