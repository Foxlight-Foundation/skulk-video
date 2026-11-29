import { useRef, useState, type ChangeEvent } from 'react';
import styled from 'styled-components';
import type { Reference } from '../../api';
import { getClient } from '../../api/instance';
import { AddAsset, AssetTile } from '../../components/AssetTile';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { SectionLabel } from '../../components/SectionLabel';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Stack } from '../../components/Stack';
import { tell, useAssetsStore, warn } from '../../state';
import type { ReferencePickerProps } from './ReferencePicker.types';

const ROLES = [
  { label: 'start frame', value: 'first_frame' },
  { label: 'end frame', value: 'last_frame' },
  { label: 'keyframe', value: 'keyframe' },
  { label: 'reference', value: 'reference' },
  { label: 'follow', value: 'control' },
] as const;

/**
 * What an LTX shot takes from the library: pictures at the start, the end or
 * a moment, and sound as source audio when the card can listen to it.
 * Style references and followed clips are H3 inputs that LTX refuses.
 */
const LTX_ROLES = [
  { label: 'start frame', value: 'first_frame' },
  { label: 'end frame', value: 'last_frame' },
  { label: 'keyframe', value: 'keyframe' },
] as const;
const LTX_AUDIO = { label: 'source audio', value: 'reference' } as const;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[5]};
  flex-wrap: wrap;
`;

const At = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
  text-transform: uppercase;
`;

const Seconds = styled.input`
  width: 64px;
  padding: 6px 8px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: ${({ theme }) => theme.color.surface.raised};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  color: ${({ theme }) => theme.color.text.heading};
  &:focus {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: ${({ theme }) => theme.space[4]};
`;

const Hidden = styled.input`
  display: none;
`;

/** Attach a library asset to the shot in a role; upload one first if need be. */
export const ReferencePicker = ({ onAttach, onClose, ltx = false, sourceAudio = false, initialRole, 'data-testid': testId }: ReferencePickerProps) => {
  const assets = useAssetsStore((state) => state.assets);
  const upload = useAssetsStore((state) => state.upload);
  const uploading = useAssetsStore((state) => state.uploading);
  const roles = ltx ? (sourceAudio ? [...LTX_ROLES, LTX_AUDIO] : LTX_ROLES) : ROLES;
  const offered = (candidate: Reference['role'] | undefined): candidate is Reference['role'] => candidate !== undefined && roles.some((option) => option.value === candidate);
  const fallback: Reference['role'] = ltx ? 'first_frame' : 'reference';
  const [chosen, setRole] = useState<Reference['role']>(offered(initialRole) ? initialRole : fallback);
  // A model change while the picker is open can withdraw the chosen role; the
  // picker then falls back to the family's first role rather than attaching
  // in one the card cannot take.
  const role = offered(chosen) ? chosen : fallback;
  const [at, setAt] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const client = getClient();
  const seconds = at.trim() === '' ? undefined : Number(at);
  const keyframeReady = role !== 'keyframe' || (seconds !== undefined && Number.isFinite(seconds) && seconds >= 0);
  // The child takes only an image as a first frame, last frame or keyframe.
  const imageRole = role !== 'reference' && role !== 'control';
  return (
    <Card raised radius="card" padding="18px 20px" {...(testId === undefined ? {} : { 'data-testid': testId })}>
      <Stack gap={6}>
        <SectionLabel right={uploading > 0 ? `uploading ${String(uploading)}` : undefined}>Attach a reference</SectionLabel>
        <Row>
          <SegmentedControl options={roles} value={role} onChange={setRole} size="sm" aria-label="Role" />
          {role === 'keyframe' && (
            <At>
              at
              <Seconds
                type="number"
                min={0}
                max={120}
                step={0.5}
                value={at}
                aria-label="Keyframe seconds"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  setAt(event.target.value);
                }}
              />
              s
            </At>
          )}
        </Row>
        {assets.length === 0 ? (
          <EmptyState
            dashed
            title="The library is empty"
            body="Add an image, a clip or a sound to attach it."
            action="Add files"
            onAction={() => {
              file.current?.click();
            }}
          />
        ) : (
          <Grid>
            {assets.map((asset) => (
              <AssetTile
                key={asset.sha256}
                name={asset.label ?? asset.sha256.slice(0, 10)}
                kind={asset.kind === 'video' ? 'clip' : asset.kind}
                label={asset.kind}
                thumbnail={asset.kind === 'image' ? client.media.asset(asset.sha256).toString() : undefined}
                onClick={
                  asset.kind !== 'data' && keyframeReady && (!imageRole || asset.kind === 'image') && !(role === 'control' && asset.kind === 'audio') && !(ltx && role === 'reference' && asset.kind !== 'audio')
                    ? () => {
                        onAttach(role, asset.sha256, role === 'keyframe' ? seconds : undefined);
                      }
                    : undefined
                }
              />
            ))}
            <AddAsset
              onClick={() => {
                file.current?.click();
              }}
            />
          </Grid>
        )}
        <Hidden
          ref={file}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,audio/wav,audio/mpeg,audio/flac,audio/ogg"
          aria-label="Add files"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length > 0) {
              void upload(files).then((landed) => {
                const refusal = useAssetsStore.getState().error;
                if (refusal !== null) {
                  warn(refusal);
                }
                if (landed.length > 0) {
                  tell(landed.length === 1 ? 'added 1 file' : `added ${String(landed.length)} files`);
                }
              });
            }
          }}
        />
        <Row>
          {!keyframeReady && <At>give the second the picture should appear at</At>}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </Row>
      </Stack>
    </Card>
  );
};
