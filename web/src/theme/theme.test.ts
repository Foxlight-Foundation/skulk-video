import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { theme } from './theme';

/**
 * The theme is the design system's tokens, nothing more and nothing less:
 * every custom property in `design/tokens/*.css` maps to one theme value
 * and the values are equal (with `var()` references resolved). A token the
 * design adds fails here until it has a home in the theme.
 */
const tokensDir = join(__dirname, '..', '..', 'design', 'tokens');

const readTokens = (): Map<string, string> => {
  const tokens = new Map<string, string>();
  for (const file of ['colors.css', 'typography.css', 'spacing.css', 'effects.css']) {
    const text = readFileSync(join(tokensDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const root = /:root\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? '';
    for (const declaration of root.split(';')) {
      const match = /^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(declaration);
      if (match?.[1] !== undefined && match[2] !== undefined) {
        tokens.set(match[1], match[2]);
      }
    }
  }
  const resolve = (value: string): string =>
    value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => resolve(tokens.get(name) ?? name));
  return new Map([...tokens].map(([name, value]) => [name, resolve(value)]));
};

/** A dotted path into the theme, read at test time. */
const at = (path: string): string => {
  let node: unknown = theme;
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null || !(key in node)) {
      throw new Error(`theme has no ${path}`);
    }
    node = (node as Record<string, unknown>)[key];
  }
  if (typeof node !== 'string') {
    throw new Error(`theme.${path} is not a value`);
  }
  return node;
};

/** Every leaf path of the theme, except the metadata `name`. */
const leaves = (node: unknown, prefix = ''): string[] => {
  if (typeof node !== 'object' || node === null) {
    return [prefix];
  }
  return Object.entries(node).flatMap(([key, value]) => leaves(value, prefix === '' ? key : `${prefix}.${key}`));
};

/** Every token, by name, to the theme path that carries it. */
const homes: Record<string, string> = {
  '--void': 'color.void',
  '--ridge-1': 'color.ridge1',
  '--ridge-2': 'color.ridge2',
  '--ridge-3': 'color.ridge3',
  '--ridge-4': 'color.ridge4',
  '--starlight': 'color.starlight',
  '--starlight-deep': 'color.starlightDeep',
  '--foxlight': 'color.foxlight',
  '--foxlight-hot': 'color.foxlightHot',
  '--foxlight-deep': 'color.foxlightDeep',
  '--ember': 'color.ember',
  '--on-foxlight': 'color.onFoxlight',
  '--danger': 'color.danger',
  '--snow': 'color.snow',
  '--text-1': 'color.text1',
  '--text-2': 'color.text2',
  '--text-3': 'color.text3',
  '--text-4': 'color.text4',
  '--text-5': 'color.text5',
  '--line-hair': 'color.line.hair',
  '--line-card': 'color.line.card',
  '--line-control': 'color.line.control',
  '--line-strong': 'color.line.strong',
  '--line-live': 'color.line.live',
  '--line-danger': 'color.line.danger',
  '--fill-hover': 'color.fill.hover',
  '--fill-press': 'color.fill.press',
  '--fill-live': 'color.fill.live',
  '--fill-live-strong': 'color.fill.liveStrong',
  '--fill-danger': 'color.fill.danger',
  '--surface-page': 'color.surface.page',
  '--surface-card': 'color.surface.card',
  '--surface-raised': 'color.surface.raised',
  '--surface-selected': 'color.surface.selected',
  '--text-body': 'color.text.body',
  '--text-heading': 'color.text.heading',
  '--text-label': 'color.text.label',
  '--text-muted': 'color.text.muted',
  '--status-running': 'color.status.running',
  '--status-succeeded': 'color.status.succeeded',
  '--status-queued': 'color.status.queued',
  '--status-failed': 'color.status.failed',
  '--status-idle': 'color.status.idle',
  '--port-media': 'color.port.media',
  '--port-prompt': 'color.port.prompt',
  '--port-control': 'color.port.control',
  '--foxlight-gradient': 'color.gradient.foxlight',
  '--progress-gradient': 'color.gradient.progress',
  '--page-glow': 'color.gradient.pageGlow',
  '--mark': 'color.gradient.mark',
  '--font-sans': 'font.sans',
  '--font-mono': 'font.mono',
  '--fs-caption': 'font.size.caption',
  '--fs-body-sm': 'font.size.bodySm',
  '--fs-body': 'font.size.body',
  '--fs-body-lg': 'font.size.bodyLg',
  '--fs-prompt': 'font.size.prompt',
  '--fs-title': 'font.size.title',
  '--fs-heading': 'font.size.heading',
  '--fs-display': 'font.size.display',
  '--fm-micro': 'font.monoSize.micro',
  '--fm-label': 'font.monoSize.label',
  '--fm-meta': 'font.monoSize.meta',
  '--fm-value': 'font.monoSize.value',
  '--fm-slate': 'font.monoSize.slate',
  '--fm-number': 'font.monoSize.number',
  '--lh-tight': 'font.lineHeight.tight',
  '--lh-body': 'font.lineHeight.body',
  '--lh-prompt': 'font.lineHeight.prompt',
  '--ls-label': 'font.letterSpacing.label',
  '--ls-tag': 'font.letterSpacing.tag',
  '--fw-regular': 'font.weight.regular',
  '--fw-medium': 'font.weight.medium',
  '--fw-semibold': 'font.weight.semibold',
  '--fw-bold': 'font.weight.bold',
  '--sp-1': 'space.1',
  '--sp-2': 'space.2',
  '--sp-3': 'space.3',
  '--sp-4': 'space.4',
  '--sp-5': 'space.5',
  '--sp-6': 'space.6',
  '--sp-7': 'space.7',
  '--sp-8': 'space.8',
  '--sp-9': 'space.9',
  '--sp-10': 'space.10',
  '--sp-11': 'space.11',
  '--sp-12': 'space.12',
  '--r-xs': 'radius.xs',
  '--r-sm': 'radius.sm',
  '--r-md': 'radius.md',
  '--r-lg': 'radius.lg',
  '--r-xl': 'radius.xl',
  '--r-2xl': 'radius.2xl',
  '--r-card': 'radius.card',
  '--r-hero': 'radius.hero',
  '--r-pill': 'radius.pill',
  '--topbar-h': 'layout.topbar',
  '--composebar-h': 'layout.composeBar',
  '--rail-w': 'layout.rail',
  '--node-w': 'layout.node',
  '--node-w-lg': 'layout.nodeLg',
  '--port': 'layout.port',
  '--grid-dot': 'layout.gridDot',
  '--shadow-card': 'shadow.card',
  '--shadow-node': 'shadow.node',
  '--shadow-pop': 'shadow.pop',
  '--shadow-glow': 'shadow.glow',
  '--ring-live': 'ring.live',
  '--ring-focus': 'ring.focus',
  '--ease': 'motion.ease',
  '--dur-fast': 'motion.fast',
  '--dur-base': 'motion.base',
  '--dur-slow': 'motion.slow',
  '--blur-bar': 'blur.bar',
};

describe('theme tokens', () => {
  const tokens = readTokens();

  it('reads the design tokens', () => {
    expect(tokens.size).toBeGreaterThan(100);
  });

  it('gives every design token a home in the theme', () => {
    const unmapped = [...tokens.keys()].filter((name) => !(name in homes));
    expect(unmapped).toEqual([]);
  });

  it('maps no token the design does not define', () => {
    const extra = Object.keys(homes).filter((name) => !tokens.has(name));
    expect(extra).toEqual([]);
  });

  it('carries no value the design does not define', () => {
    // Every leaf of the theme is the home of some token; `name` is metadata.
    const homed = new Set(Object.values(homes));
    const orphans = leaves(theme).filter((path) => path !== 'name' && !homed.has(path));
    expect(orphans).toEqual([]);
  });

  for (const [name, path] of Object.entries(homes)) {
    it(`${name} matches the design at ${path}`, () => {
      expect(at(path)).toBe(tokens.get(name));
    });
  }
});
