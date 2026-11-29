import styled from 'styled-components';
import type { SettingRowProps } from './SettingRow.types';

const Root = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[8]};
  padding: 14px 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
`;

const Text = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`;

const Label = styled.div`
  font-size: 13.5px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Description = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Control = styled.div`
  flex-shrink: 0;
`;

/** One behaviour setting: label over its description, the control at the right. */
export const SettingRow = ({ label, description, control, 'data-testid': testId }: SettingRowProps) => (
  <Root data-testid={testId}>
    <Text>
      <Label>{label}</Label>
      {description !== undefined && <Description>{description}</Description>}
    </Text>
    <Control>{control}</Control>
  </Root>
);
