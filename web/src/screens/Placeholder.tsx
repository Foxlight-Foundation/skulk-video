import styled from 'styled-components';
import { EmptyState } from '../components/EmptyState';

const Body = styled.div`
  padding: ${({ theme }) => theme.space[12]};
`;

/** A screen that is not built yet: says so, quietly. */
export const Placeholder = ({ title }: { title: string }) => (
  <Body>
    <EmptyState title={title} body="Nothing here yet." />
  </Body>
);
