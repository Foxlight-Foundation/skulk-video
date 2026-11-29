import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import { getClient } from '../../api/instance';
import type { AssetRecord } from '../../api';
import { useNow } from '../../app/clock';

/** The child's label bound (`AssetsCall.label`). */
const LABEL_MAX = 64;
import { AddAsset, AssetTile } from '../../components/AssetTile';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DropTarget } from '../../components/DropTarget';
import { EmptyState } from '../../components/EmptyState';
import { FactGrid } from '../../components/FactGrid';
import { NavList } from '../../components/NavList';
import { PageHeader } from '../../components/PageHeader';
import { SearchField } from '../../components/SearchField';
import { Stack } from '../../components/Stack';
import { isLtxCard, tell, useAssetsStore, useComposerStore, useReadinessStore, useRenderStore, useSessionStore, warn } from '../../state';
import { draftEngine } from '../../app/fleet';
import { attachSourceAudio } from '../../state/source-audio';
import { dayLabel } from '../Renders/facts';
import { assetMeta, assetName, shown, tileLabel, type LibraryFilter } from './facts';
import { DeleteTake } from '../../components/DeleteTake';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,audio/wav,audio/mpeg,audio/flac,audio/ogg,application/json';

const Body = styled.div`
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr) 320px;
  gap: ${({ theme }) => theme.space[12]};
  padding: 24px 28px;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: ${({ theme }) => theme.space[4]};
`;

const Preview = styled.div<{ $kind: AssetRecord['kind'] }>`
  aspect-ratio: 4 / 3;
  background: ${({ $kind, theme }) => ($kind === 'audio' ? `repeating-linear-gradient(90deg, ${theme.color.starlightDeep} 0 2px, ${theme.color.ridge3} 2px 6px)` : theme.color.surface.raised)};
  background-size: cover;
  background-position: center;
`;

const Img = styled.img`
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const Name = styled.div`
  font-size: ${({ theme }) => theme.font.size.bodyLg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.heading};
  overflow-wrap: anywhere;
`;

const Meta = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[3]};
`;

const Note = styled.p`
  margin: 0;
  padding: 0 4px;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.label};
`;

const Rename = styled.input`
  width: 100%;
  padding: 8px 10px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: ${({ theme }) => theme.color.surface.raised};
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.heading};
  &:focus {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Inspector = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[5]};
  padding: 16px 18px;
`;

const Hidden = styled.input`
  display: none;
`;

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Images', value: 'image' },
  { label: 'Clips', value: 'video' },
  { label: 'Audio', value: 'audio' },
] as const;

/** The asset library: filters, the grid, the inspector with its use-as actions. */
export const Library = () => {
  const renderRows = useRenderStore((state) => state.rows);
  const listed = useAssetsStore((state) => state.listed);
  const listError = useAssetsStore((state) => state.listError);
  const refreshAssets = useAssetsStore((state) => state.refresh);
  const assets = useAssetsStore((state) => state.assets);
  const count = useAssetsStore((state) => state.count);
  const truncated = useAssetsStore((state) => state.truncated);
  const uploading = useAssetsStore((state) => state.uploading);
  const upload = useAssetsStore((state) => state.upload);
  const label = useAssetsStore((state) => state.label);
  const remove = useAssetsStore((state) => state.remove);
  const addReference = useComposerStore((state) => state.addReference);
  const dropAsset = useComposerStore((state) => state.dropAsset);
  // What a library file can become depends on the draft's card: LTX takes
  // pictures as frames and sound as source audio, never a style reference or
  // a followed clip.
  const draftModel = useComposerStore((state) => state.model);
  const report = useReadinessStore((state) => state.report);
  const draft = draftEngine(draftModel, report);
  const ltx = isLtxCard(draftModel, report);
  const showView = useSessionStore((state) => state.showView);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  // The search field advertises the shortcut; it is heard wherever focus is
  // while the library is shown, including the top bar it was opened from.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.metaKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  const client = getClient();
  const now = useNow();

  const kept = shown(assets, filter, search);
  const counts = (kind: LibraryFilter): number => (kind === 'all' ? assets.length : assets.filter((asset) => asset.kind === kind).length);
  const current = assets.find((asset) => asset.sha256 === selected) ?? null;

  const add = async (files: readonly File[]): Promise<void> => {
    const landed = await upload(files);
    const refusal = useAssetsStore.getState().error;
    if (refusal !== null) {
      warn(refusal);
    }
    if (landed.length > 0) {
      tell(landed.length === 1 ? 'added 1 file' : `added ${String(landed.length)} files`);
      setSelected(landed[landed.length - 1] ?? null);
    }
  };

  const attach = (asset: AssetRecord, role: 'first_frame' | 'reference' | 'control'): void => {
    addReference({ role, sha256: asset.sha256, label: assetName(asset), kind: asset.kind });
    tell(
      role === 'first_frame'
        ? `${assetName(asset)} is the start frame`
        : role === 'control'
          ? `the shot follows ${assetName(asset)}`
          : `${assetName(asset)} attached as a reference`,
    );
    showView('compose');
  };

  return (
    <Body>
      <Stack gap={6}>
        <NavList kind="filters" items={FILTERS.map((item) => ({ ...item, count: counts(item.value) }))} value={filter} onChange={setFilter} aria-label="Library filters" />
        <DropTarget
          title="Drop files here"
          hint="png · jpg · mp4 · wav"
          onDrop={(files) => {
            void add(files);
          }}
          onPick={() => {
            file.current?.click();
          }}
        />
        <Hidden
          ref={file}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Add files"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length > 0) {
              void add(files);
            }
          }}
        />
      </Stack>
      <Stack gap={7}>
        <PageHeader
          title="Library"
          meta={`${String(count)} assets${truncated ? ' · more than shown' : ''}${uploading > 0 ? ` · uploading ${String(uploading)}` : ''}`}
          actions={
            <>
              <SearchField value={search} onChange={setSearch} placeholder="Search assets" shortcut="⌘F" inputRef={searchInput} />
              <Button
                onClick={() => {
                  file.current?.click();
                }}
              >
                + Add
              </Button>
            </>
          }
        />
        {!listed ? (
          // Before the first answer the library is unknown, not empty.
          listError === null ? (
            <EmptyState dashed title="Reading the library" />
          ) : (
            <EmptyState title="The library could not be read" body={listError} action="Try again" onAction={() => { void refreshAssets(); }} />
          )
        ) : kept.length === 0 ? (
          <EmptyState dashed title={assets.length === 0 ? 'The library is empty' : 'Nothing matches'} body={assets.length === 0 ? 'Drop images, clips or sounds here, or add them.' : 'Try another filter or search.'} />
        ) : (
          <Grid>
            {kept.map((asset) => (
              <AssetTile
                key={asset.sha256}
                name={assetName(asset)}
                kind={asset.kind === 'video' ? 'clip' : asset.kind}
                label={tileLabel(asset)}
                selected={asset.sha256 === selected}
                thumbnail={asset.kind === 'image' ? client.media.asset(asset.sha256).toString() : undefined}
                onClick={() => {
                  setSelected(asset.sha256);
                  setRenaming(null);
                }}
              />
            ))}
            <AddAsset
              onClick={() => {
                file.current?.click();
              }}
            />
          </Grid>
        )}
      </Stack>
      <Stack gap={6}>
        {current === null ? (
          <EmptyState title="Pick an asset" body="Its facts and uses show here." />
        ) : (
          <Card radius="card" padding="0">
            <Preview $kind={current.kind} aria-hidden data-testid="preview">
              {current.kind === 'image' && <Img src={client.media.asset(current.sha256).toString()} alt="" />}
            </Preview>
            <Inspector>
              {renaming === null ? (
                <Name>{assetName(current)}</Name>
              ) : (
                <Rename
                  autoFocus
                  aria-label="Label"
                  maxLength={LABEL_MAX}
                  defaultValue={current.label ?? ''}
                  onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                    if (event.key === 'Enter') {
                      void label(current.sha256, event.currentTarget.value.trim()).then((taken) => {
                        if (taken) {
                          setRenaming(null);
                        } else {
                          // The editor stays open with what was typed, so the
                          // operator can shorten or change it.
                          warn(useAssetsStore.getState().error ?? 'the label was refused');
                        }
                      });
                    }
                    if (event.key === 'Escape') {
                      setRenaming(null);
                    }
                  }}
                />
              )}
              <Meta>{assetMeta(current, (stamp) => dayLabel(stamp, now))}</Meta>
              <FactGrid
                size="sm"
                items={[
                  { label: 'KIND', value: current.kind },
                  { label: 'TYPE', value: current.media_type },
                  { label: 'DIGEST', value: current.sha256.slice(0, 12) },
                  { label: 'SOURCE', value: 'upload' },
                ]}
              />
              <Actions>
                {current.kind === 'image' && (
                  <Button
                    variant="primary"
                    onClick={() => {
                      attach(current, 'first_frame');
                    }}
                  >
                    Use as start frame
                  </Button>
                )}
                {current.kind === 'data' && <Note>Select these paths in the Motion paths editor.</Note>}
                {current.kind === 'audio' && ltx && draft?.audio_conditioning === true && <Button
                  onClick={() => {
                    attachSourceAudio(current);
                    tell(`${assetName(current)} is the source audio`);
                    showView('compose');
                  }}
                >
                  Use as source audio
                </Button>}
                {current.kind !== 'data' && !ltx && <Button
                  onClick={() => {
                    attach(current, 'reference');
                  }}
                >
                  {current.kind === 'audio' ? 'Use as audio ref' : 'Use as style ref'}
                </Button>}
                {current.kind !== 'audio' && current.kind !== 'data' && !ltx && (
                  <Button
                    onClick={() => {
                      attach(current, 'control');
                    }}
                  >
                    Follow this {current.kind === 'video' ? 'clip' : 'picture'}
                  </Button>
                )}
              </Actions>
              <Actions>
                <Button
                  onClick={() => {
                    setRenaming(current.sha256);
                  }}
                >
                  Rename
                </Button>
                {/* Asked once, as a take's delete is: a file can be what other takes need to run again. */}
                <DeleteTake
                  key={current.sha256}
                  title={assetName(current)}
                  onDelete={() =>
                    remove(current.sha256).then(() => {
                      if (useAssetsStore.getState().error !== null) {
                        warn(useAssetsStore.getState().error ?? 'the asset could not be removed');
                      } else {
                        // The shot cannot keep a reference to an asset that is gone.
                        dropAsset(current.sha256);
                        tell(`${assetName(current)} removed`);
                        setSelected(null);
                      }
                    })
                  }
                />
              </Actions>
              {(() => {
                const users = renderRows.filter((row) => (row.input?.references ?? []).some((reference) => reference.asset_sha256 === current.sha256)).length;
                return users === 0 ? null : <Note>{`${String(users)} ${users === 1 ? 'take uses' : 'takes use'} this file; once it is deleted ${users === 1 ? 'it' : 'they'} cannot run again.`}</Note>;
              })()}
            </Inspector>
          </Card>
        )}
        <Note>Assets stay on this machine; hosts receive them only for the render they are attached to.</Note>
      </Stack>
    </Body>
  );
};
