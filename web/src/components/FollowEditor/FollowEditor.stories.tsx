import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { FollowEditor } from './FollowEditor';
import type { FollowKind } from './FollowEditor.types';
import { Stage } from '../../stories/helpers';

const CHOICES = [
  { sha256: 'a'.repeat(64), label: 'dancer in a field.mp4', kind: 'video' as const },
  { sha256: 'b'.repeat(64), label: 'take 7f3a · a fox trots', kind: 'video' as const },
  { sha256: 'c'.repeat(64), label: 'standing pose.png', kind: 'image' as const },
];

const meta = {
  title: 'Compose/FollowEditor',
  component: FollowEditor,
  args: {
    clip: CHOICES[0] ?? null,
    choices: CHOICES,
    onClip: () => undefined,
    onRemove: () => undefined,
    kinds: ['pose', 'depth', 'edges'],
    kind: null,
    defaultKind: 'pose',
    onKind: () => undefined,
    strength: null,
    defaultStrength: 1,
    strengthBounds: [0, 10],
    onStrength: () => undefined,
    start: null,
    end: null,
    defaultWindow: [0, 1],
    onWindow: () => undefined,
  },
  decorators: [(Story) => <Stage $width="440px">{Story()}</Stage>],
} satisfies Meta<typeof FollowEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every value live, starting at the card's defaults. */
export const Live: Story = {
  render: (args) => {
    const [clip, setClip] = useState(args.clip);
    const [kind, setKind] = useState<FollowKind | null>(null);
    const [strength, setStrength] = useState<number | null>(null);
    const [window, setWindow] = useState<[number | null, number | null]>([null, null]);
    return (
      <FollowEditor
        {...args}
        clip={clip}
        onClip={(sha) => {
          setClip(CHOICES.find((choice) => choice.sha256 === sha) ?? null);
        }}
        onRemove={() => {
          setClip(null);
        }}
        kind={kind}
        onKind={setKind}
        strength={strength}
        onStrength={setStrength}
        start={window[0]}
        end={window[1]}
        onWindow={(start, end) => {
          setWindow([start, end]);
        }}
      />
    );
  },
};

/** A host whose core derives no guide. */
export const NoGuides: Story = { args: { kinds: [], clip: null } };
