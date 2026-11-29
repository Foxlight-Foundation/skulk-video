import type { ReactNode } from 'react';
import styled from 'styled-components';

/** Shared scaffolding for the token specimen stories; not a component. */
export const Sheet = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.space[11]};
  padding: ${({ theme }) => theme.space[10]};
  color: ${({ theme }) => theme.color.text.body};
`;

export const Label = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.label};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

export const Row = styled.div<{ $gap?: number | undefined; $top?: number | undefined }>`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ $gap, theme }) => ($gap === undefined ? theme.space[4] : `${String($gap)}px`)};
  align-items: center;
  margin-top: ${({ $top }) => ($top === undefined ? 0 : `${String($top)}px`)};
`;

const GroupTitle = styled(Label)`
  margin-bottom: ${({ theme }) => theme.space[4]};
`;

export const Mono = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.muted};
`;

export const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <GroupTitle>{title}</GroupTitle>
    {children}
  </div>
);
