import 'styled-components';
import type { StudioTheme } from './theme';

declare module 'styled-components' {
  // Module augmentation has to be an interface; it carries the theme's shape
  // to every styled component and to `useTheme`.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  export interface DefaultTheme extends StudioTheme {}
}
