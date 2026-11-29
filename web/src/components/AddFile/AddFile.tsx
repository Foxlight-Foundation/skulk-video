import { useRef, type ChangeEvent } from 'react';
import styled from 'styled-components';
import { Button } from '../Button';
import type { AddFileProps } from './AddFile.types';

const Hidden = styled.input`
  display: none;
`;

/**
 * A button that adds a file from disk, for a picker whose library holds
 * nothing it could offer: an empty list becomes a way forward.
 */
export const AddFile = ({ label, accept, onFiles, busy = false, 'data-testid': testId }: AddFileProps) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span data-testid={testId}>
      <Button size="sm" disabled={busy} onClick={() => { input.current?.click(); }}>
        {busy ? 'Adding…' : label}
      </Button>
      <Hidden
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </span>
  );
};
