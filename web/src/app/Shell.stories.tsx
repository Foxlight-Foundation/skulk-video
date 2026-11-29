import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../api/instance';
import { useComposerStore, useSessionStore } from '../state';
import { fakeClient } from '../stories/fakeClient';
import { prepareMotionStory } from '../stories/motion';
import { Shell } from './Shell';

const meta = {
  title: 'Screens/Shell',
  component: Shell,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Shell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstRun: Story = {
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'compose' });
      useComposerStore.getState().reset();
      return Story();
    },
  ],
};

export const FleetNotReady: Story = {
  decorators: [
    (Story) => {
      setClient(fakeClient({ ready: false, lanes: [], default_model: null, reasons: ['no node advertises a video engine'] }));
      useSessionStore.setState({ view: 'compose' });
      useComposerStore.getState().reset();
      return Story();
    },
  ],
};

export const Library: Story = {
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'library' });
      return Story();
    },
  ],
};

/** A retained shot with a visible fresh-render action in each workspace. */
export const ExistingDraft: Story = {
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'compose', workspace: 'compose' });
      useComposerStore.getState().load({ prompt: 'A fox crosses fresh snow at dawn', model: 'minimax/h3-int8', seed: 7, seconds: 4 }, []);
      return Story();
    },
  ],
};

/** The landed Motion editor and guarded reset in the complete Simple workspace. */
export const MotionCompose: Story = {
  decorators: [(Story) => {
    prepareMotionStory();
    useComposerStore.getState().setPrompt('');
    useSessionStore.setState({ view: 'compose', workspace: 'compose' });
    return Story();
  }],
};

/** The same Motion document and guarded reset through the complete Graph workspace. */
export const MotionGraph: Story = {
  decorators: [(Story) => {
    prepareMotionStory();
    useComposerStore.getState().setPrompt('');
    useSessionStore.setState({ view: 'graph', workspace: 'graph' });
    return Story();
  }],
};
