import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs without globals, so Testing Library's automatic cleanup has
// to be wired explicitly: every test starts from an empty document.
afterEach(() => {
  cleanup();
});

// media-chrome's controller measures itself for its breakpoints, and jsdom
// has no ResizeObserver. A quiet one lets the chrome mount; nothing in the
// tests reads a breakpoint.
if (typeof globalThis.ResizeObserver === 'undefined') {
  class QuietResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = QuietResizeObserver;
}

// The controller also asks matchMedia about hover and pointer, which jsdom
// does not model; every query answers "no", which is a keyboard-and-mouse
// page as far as the chrome is concerned.
if (typeof globalThis.matchMedia === 'undefined') {
  globalThis.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

// jsdom's media element answers its track lists with objects that cannot be
// listened to, and the controller's store listens to every one of them. A
// quiet, empty, listenable list stands in for each; the Studio has no
// captions or alternate tracks to lose.
const lists = new WeakMap<HTMLMediaElement, Map<string, EventTarget>>();
for (const name of ['textTracks', 'audioTracks', 'videoTracks']) {
  Object.defineProperty(HTMLMediaElement.prototype, name, {
    configurable: true,
    get(this: HTMLMediaElement): EventTarget {
      let mine = lists.get(this);
      if (mine === undefined) {
        mine = new Map();
        lists.set(this, mine);
      }
      let list = mine.get(name);
      if (list === undefined) {
        list = Object.assign(new EventTarget(), { length: 0, [Symbol.iterator]: function* () {} });
        mine.set(name, list);
      }
      return list;
    },
  });
}
