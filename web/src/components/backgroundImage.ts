import type { CSSProperties } from 'react';

/**
 * An image URL as an attrs style. A URL interpolated into a styled template
 * mints a class per image and grows the stylesheet with every thumbnail;
 * the inline background-image sits over the static class, which keeps the
 * themed fallback and the sizing.
 */
export const backgroundImage = (url: string | undefined): { style?: CSSProperties } =>
  url === undefined ? {} : { style: { backgroundImage: `url(${url})` } };
