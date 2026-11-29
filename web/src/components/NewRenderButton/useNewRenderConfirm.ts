import { useEffect, useState, type KeyboardEvent } from 'react';
import { ARMED_MS } from '../DeleteTake';

/**
 * The ask-once behaviour every New render entry point shares. With nothing
 * written or attached `press` starts at once; a draft with a prompt or
 * attachments is asked about once, because it cannot be brought back: the
 * first press arms, the second starts over. Arming ends by itself after a
 * moment, on Escape and when focus leaves (`onKeyDown` and `onBlur`, for the
 * control's wrapper).
 */
export const useNewRenderConfirm = (hasWork: () => boolean, onStart: () => void) => {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) {
      return;
    }
    const timer = setTimeout(() => {
      setArmed(false);
    }, ARMED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [armed]);

  const press = () => {
    if (!armed && hasWork()) {
      setArmed(true);
      return;
    }
    setArmed(false);
    onStart();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && armed) {
      event.stopPropagation();
      setArmed(false);
    }
  };

  const onBlur = () => {
    setArmed(false);
  };

  return { armed, press, onKeyDown, onBlur };
};
