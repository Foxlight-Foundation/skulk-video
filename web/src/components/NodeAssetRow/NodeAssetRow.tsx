import styled from 'styled-components';
import { backgroundImage } from '../backgroundImage';
import { Tag } from '../Tag';
import type { NodeAssetRowProps } from './NodeAssetRow.types';

const Root = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 6px 12px;
  font-family: ${({ theme }) => theme.font.sans};
`;

const Thumb = styled.span.attrs<{ $url: string | undefined }>(({ $url }) => backgroundImage($url))`
  width: 34px;
  height: 22px;
  flex-shrink: 0;
  border-radius: ${({ theme }) => theme.radius.xs};
  background: ${({ theme }) => theme.color.ridge4};
  background-size: cover;
  background-position: center;
`;

const Name = styled.span`
  flex: 1;
  min-width: 0;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.body};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Role = styled.span`
  flex-shrink: 0;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.text.label};
`;

/** One source inside a Sources node: thumb, name, what it is to the shot, kind. */
export const NodeAssetRow = ({ name, tag, role, thumbnail, 'data-testid': testId }: NodeAssetRowProps) => (
  <Root data-testid={testId}>
    <Thumb aria-hidden $url={thumbnail} />
    <Name title={name}>{name}</Name>
    {role !== undefined && <Role>{role}</Role>}
    <Tag>{tag}</Tag>
  </Root>
);
