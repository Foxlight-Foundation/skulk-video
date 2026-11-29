import styled from 'styled-components';
import { Button } from '../Button';
import type { NewRenderButtonProps } from './NewRenderButton.types';
import { useNewRenderConfirm } from './useNewRenderConfirm';

/*
 * The wrapper takes the key and focus events, as the delete control's does,
 * so Escape and leaving the control both disarm it.
 */
const Wrap = styled.span`
  display: inline-flex;
  align-items: stretch;
`;

/** Start a new render from the top bar, asking once before discarding a draft. */
export const NewRenderButton = ({ hasWork, onStart, 'data-testid': testId }: NewRenderButtonProps) => {
  const { armed, press, onKeyDown, onBlur } = useNewRenderConfirm(hasWork, onStart);

  return (
    <Wrap onKeyDown={onKeyDown} onBlur={onBlur}>
      <Button
        variant={armed ? 'danger' : 'secondary'}
        size="sm"
        aria-label={armed ? 'Discard this draft and start a new render' : 'New render'}
        onClick={press}
        {...(testId === undefined ? {} : { 'data-testid': testId })}
      >
        {armed ? 'Discard draft?' : 'New render'}
      </Button>
    </Wrap>
  );
};
