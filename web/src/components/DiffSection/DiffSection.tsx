import styled from 'styled-components';
import type { DiffSectionProps, DiffState, InsProps } from './DiffSection.types';

const Root = styled.section<{ $flag: boolean }>`
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid ${({ $flag, theme }) => ($flag ? theme.color.line.live : theme.color.line.card)};
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Head = styled.div<{ $flag: boolean }>`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 9px 12px;
  background: ${({ $flag, theme }) => ($flag ? theme.color.fill.live : theme.color.surface.raised)};
`;

const Name = styled.span<{ $flag: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: 0.1em;
  color: ${({ $flag, theme }) => ($flag ? theme.color.foxlight : theme.color.starlight)};
`;

const Note = styled.span<{ $flag: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ $flag, theme }) => ($flag ? theme.color.foxlight : theme.color.starlight)};
`;

const Actions = styled.span`
  display: flex;
  gap: ${({ theme }) => theme.space[1]};
`;

const Small = styled.button<{ $filled?: boolean }>`
  padding: 3px 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ $filled, theme }) => ($filled ? 'transparent' : theme.color.line.control)};
  background: ${({ $filled, theme }) => ($filled ? theme.color.surface.selected : 'transparent')};
  color: ${({ $filled, theme }) => ($filled ? theme.color.text.heading : theme.color.text.body)};
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  font-weight: ${({ $filled, theme }) => ($filled ? theme.font.weight.semibold : theme.font.weight.regular)};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Body = styled.div<{ $flag: boolean }>`
  padding: 12px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: ${({ theme }) => theme.font.lineHeight.prompt};
  color: ${({ theme }) => theme.color.text.body};
  text-decoration: ${({ $flag }) => ($flag ? 'line-through' : 'none')};
  text-decoration-color: rgba(242, 160, 61, 0.6);
`;

const Foot = styled.div`
  padding: 0 12px 12px;
  display: flex;
  gap: ${({ theme }) => theme.space[2]};
`;

const Choice = styled(Small)`
  padding: 5px 10px;
  border-radius: 7px;
  font-size: ${({ theme }) => theme.font.monoSize.value};
`;

const Inserted = styled.span`
  background: rgba(147, 174, 223, 0.16);
  border-radius: 3px;
`;

const heading = (state: DiffState, note: string | undefined, onAccept?: () => void, onKeep?: () => void) => {
  if (state === 'accepted') {
    return <Note $flag={false}>✓ accepted</Note>;
  }
  if (state === 'flagged') {
    return <Note $flag>{note}</Note>;
  }
  return (
    <Actions>
      {onAccept !== undefined && (
        <Small type="button" $filled onClick={onAccept}>
          Accept
        </Small>
      )}
      {onKeep !== undefined && (
        <Small type="button" onClick={onKeep}>
          Keep mine
        </Small>
      )}
    </Actions>
  );
};

/**
 * One section of a guide's rewrite, accepted per section; a flagged section
 * is one the guide added against the user's word, struck through with the
 * choice to drop or keep it.
 */
export const DiffSection = ({ name, state = 'pending', note, children, onAccept, onKeep, onDrop, 'data-testid': testId }: DiffSectionProps) => {
  const flag = state === 'flagged';
  return (
    <Root $flag={flag} data-testid={testId} data-state={state} aria-label={name}>
      <Head $flag={flag}>
        <Name $flag={flag}>{name}</Name>
        {heading(state, note, onAccept, onKeep)}
      </Head>
      <Body $flag={flag}>{children}</Body>
      {flag && (
        <Foot>
          {onDrop !== undefined && (
            <Choice type="button" $filled onClick={onDrop}>
              Drop section
            </Choice>
          )}
          {onKeep !== undefined && (
            <Choice type="button" onClick={onKeep}>
              Keep it
            </Choice>
          )}
        </Foot>
      )}
    </Root>
  );
};

/** An inserted phrase inside a section's text. */
export const Ins = ({ children }: InsProps) => <Inserted data-ins>{children}</Inserted>;
