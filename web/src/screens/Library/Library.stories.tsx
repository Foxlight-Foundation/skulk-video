import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import { useAssetsStore, useSessionStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { Library } from './Library';

const now = Math.floor(Date.now() / 1000);

const meta = {
  title: 'Screens/Library',
  component: Library,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'library' });
      useAssetsStore.setState({
        count: 6,
        truncated: false,
        uploading: 0,
        assets: [
          { sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 2202009, added_at: now, label: 'keyframe_dawn.png', width: 1536, height: 1024 },
          { sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 9000000, added_at: now - 86400, label: 'harbour_6s.mp4' },
          { sha256: 'c'.repeat(64), kind: 'audio', media_type: 'audio/wav', size_bytes: 300000, added_at: now - 86400, label: 'wind_meadow.wav' },
          { sha256: 'd'.repeat(64), kind: 'image', media_type: 'image/jpeg', size_bytes: 800000, added_at: now - 86400 * 3, label: 'desert_dusk.jpg', width: 2048, height: 1152 },
          { sha256: 'e'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1200000, added_at: now - 86400 * 4, width: 1024, height: 1024 },
          { sha256: 'f'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 14000000, added_at: now - 86400 * 9, label: 'rain_street_15s.mp4' },
        ],
      });
      return (
        <Stage $width="1280px">
          <Story />
        </Stage>
      );
    },
  ],
} satisfies Meta<typeof Library>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Assets: Story = {};
