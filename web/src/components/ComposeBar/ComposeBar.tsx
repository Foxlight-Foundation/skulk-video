import styled from 'styled-components';
import type { ComposeBarProps } from './ComposeBar.types';

const Root = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[9]};
  /* The bar's height is a floor: a diff line that wraps grows it. */
  min-height: ${({ theme }) => theme.layout.composeBar};
  padding: 18px 28px;
  box-sizing: border-box;
  background: rgba(13, 18, 38, 0.96);
  border-top: 1px solid ${({ theme }) => theme.color.line.card};
  backdrop-filter: ${({ theme }) => theme.blur.bar};
  font-family: ${({ theme }) => theme.font.sans};
`;

const Text = styled.div`
  flex: 1;
  min-width: 0;
`;

const Prompt = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodyLg};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.heading};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Facts = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[8]};
  margin-top: 8px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Live = styled.span`
  color: ${({ theme }) => theme.color.foxlight};
`;

/** The second line: what moved since the last take. */
const Diff = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 4px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text5};
  & > span:first-child {
    color: ${({ theme }) => theme.color.text.label};
  }
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  flex-shrink: 0;
`;

const Refusal = styled.div`
  margin-top: ${({ theme }) => theme.space[2]};
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: ${({ theme }) => theme.font.lineHeight.body};
  color: ${({ theme }) => theme.color.danger};
`;

/** The bar under the graph: the shot in one line, its facts, Plan and Render, and the last refusal. */
export const ComposeBar = ({ prompt, facts, liveFact, diff, refusal, actions, 'data-testid': testId }: ComposeBarProps) => (
  <Root data-testid={testId}>
    <Text>
      <Prompt title={prompt}>{prompt}</Prompt>
      <Facts>
        {facts.map((fact, index) => (
          <span key={`${String(index)}-${fact}`}>{fact}</span>
        ))}
        {liveFact !== undefined && <Live>{liveFact}</Live>}
      </Facts>
      {diff !== undefined && diff.length > 0 && (
        <Diff aria-label="Changes since the last take">
          <span>since the last take</span>
          {diff.map((change) => (
            <span key={change}>{change}</span>
          ))}
        </Diff>
      )}
      {refusal != null && <Refusal role="alert">{refusal}</Refusal>}
    </Text>
    {actions !== undefined && <Actions>{actions}</Actions>}
  </Root>
);
