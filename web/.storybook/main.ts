import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  // Only story modules for now; the mdx pattern goes back in with the first
  // docs page, so Storybook does not warn about an empty pattern at startup.
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-docs', '@storybook/addon-vitest'],
  framework: '@storybook/react-vite',
};

export default config;
